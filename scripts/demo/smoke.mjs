import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { postBankerRequest } from './banker.mjs'
import { openDemoSession } from './session.mjs'

const USAGE = 'Usage: node scripts/demo/smoke.mjs <base> (--check | --full)'
const SALES = 'sales-nurul-aina'
const LEGAL = 'legal-admin'
const MANAGER = 'manager'
const SALES_BOOKING = 'BK-9001'
const LEGAL_BOOKING = 'BK-9006'
const LEGAL_UNIT = 'A-23A-02'
const APPLICATION = 'APP-9001-1'
const APPOINTMENT_ON = '2026-09-25'

function requireThat(condition, reason) {
  if (!condition) throw new Error(reason)
}

const noWrites = () => {}

async function checkChase({ snapshot }) {
  const { bookings } = await snapshot()
  requireThat(
    bookings.some(({ id, unit }) => id === SALES_BOOKING && unit === 'A-12-03'),
    'expected booking BK-9001 for unit A-12-03'
  )
}

function isPayslip(event, kind, status) {
  return (
    event.kind === kind &&
    event.status === status &&
    event.applicationId === APPLICATION &&
    event.document === 'payslip'
  )
}

async function checkInventory({ request }) {
  const { held } = await request('/api/inventory')
  requireThat(
    held.some(({ unit }) => unit === LEGAL_UNIT),
    'inventory is missing unit A-23A-02'
  )
}

async function checkForecast({ snapshot }) {
  const { bookings } = await snapshot()
  const count = bookings.filter(({ id }) => id.startsWith('BK-')).length
  requireThat(count === 148, `expected 148 BK- bookings, found ${count}`)
}

export const BEATS = [
  {
    name: 'Chase',
    profile: SALES,
    check: checkChase,
    run: noWrites,
    verify: checkChase
  },
  {
    name: 'Payslip request and receipt',
    profile: SALES,
    async check({ eventsFor }) {
      const events = await eventsFor(SALES_BOOKING)
      requireThat(
        !events.some((event) => event.kind === 'documents_requested' && event.document === 'payslip'),
        'BK-9001 already has a payslip request'
      )
    },
    async run({ confirm, request, checkReading }) {
      const proposalId = await postBankerRequest(request)
      await checkReading()
      await confirm(proposalId, { reviewer: 'Nurul Aina' })
      const { event } = await request('/api/messages', {
        bookingId: SALES_BOOKING,
        senderRole: 'buyer',
        senderName: 'Raymond Tan Wei Hong',
        body: 'Hi Nurul, slip gaji 3 bulan dah saya hantar ke Mei Ling tadi. Dokumen semua lengkap ya.'
      })
      requireThat(event !== null, 'Mortar AI gave no proposal for the buyer reply (is the AI key set?)')
      requireThat(
        event && isPayslip(event, 'documents_received', 'provisional'),
        'expected a provisional payslip receipt for APP-9001-1 from the buyer reply'
      )
      await confirm(event.id, { reviewer: 'Nurul Aina' })
    },
    async verify({ eventsFor }) {
      const events = await eventsFor(SALES_BOOKING)
      for (const kind of ['documents_requested', 'documents_received']) {
        requireThat(
          events.some((event) => isPayslip(event, kind, 'confirmed')),
          `expected a confirmed BK-9001 ${kind} event for the APP-9001-1 payslip`
        )
      }
    }
  },
  {
    name: 'SPA appointment',
    profile: LEGAL,
    async check({ snapshot }) {
      const { bookings, events } = await snapshot()
      requireThat(
        bookings.some(({ id, unit }) => id === LEGAL_BOOKING && unit === LEGAL_UNIT),
        'expected booking BK-9006 for unit A-23A-02'
      )
      const legalEvents = events.filter(({ bookingId }) => bookingId === LEGAL_BOOKING)
      const proposals = legalEvents.filter(
        ({ kind, status, messageId }) =>
          kind === 'spa_appointment_set' && status === 'provisional' && messageId === 'MSG-9006-3'
      )
      requireThat(proposals.length === 1, 'expected one provisional BK-9006 SPA appointment from MSG-9006-3')
      requireThat(
        !legalEvents.some(
          ({ kind, status }) => status === 'confirmed' && (kind === 'spa_appointment_set' || kind === 'spa_signed')
        ),
        'BK-9006 already has a confirmed SPA appointment or signing'
      )
      return proposals[0].id
    },
    async run({ confirm, proposalId }) {
      await confirm(proposalId, { reviewer: 'Arvind Raj', appointmentOn: APPOINTMENT_ON })
    },
    async verify({ eventsFor, proposalId }) {
      const events = await eventsFor(LEGAL_BOOKING)
      const appointment = events.find(({ id }) => id === proposalId)
      requireThat(
        appointment?.kind === 'spa_appointment_set' &&
          appointment.status === 'confirmed' &&
          appointment.note?.includes(`Appointment On ${APPOINTMENT_ON}`),
        `expected the confirmed BK-9006 SPA appointment with note Appointment On ${APPOINTMENT_ON}`
      )
      requireThat(!events.some(({ kind }) => kind === 'spa_signed'), 'BK-9006 has an unexpected spa_signed event')
    }
  },
  {
    name: 'Sales chart',
    profile: MANAGER,
    check: checkInventory,
    run: noWrites,
    verify: checkInventory
  },
  {
    name: 'Forecast',
    profile: MANAGER,
    check: checkForecast,
    run: noWrites,
    verify: checkForecast
  }
]

const visible = (locator) => locator.waitFor({ state: 'visible' })
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const timeline = (page) => page.getByRole('list', { name: 'Timeline', exact: true })

async function checkChaseScreen(page, { base }) {
  await visible(page.getByRole('heading', { level: 1, name: 'Overview', exact: true }))
  await visible(page.getByRole('heading', { name: 'My Queue', exact: true }))
  await page.keyboard.press('/')

  const search = page.getByRole('dialog', { name: 'Find A Booking', exact: true })
  const name = /^(?:Search|Unit, booking ID or buyer)$/
  await search.getByRole('searchbox', { name }).or(search.getByRole('textbox', { name })).fill('A-12-03')
  await search.getByRole('button', { name: /\b(?:BK-9001|A-12-03)\b/ }).click()
  await page.waitForURL(`${base}/bookings/${SALES_BOOKING}`)
}

async function checkPayslipScreen(page, { mode }) {
  await button(page, 'Add Update').click()
  try {
    await visible(page.getByRole('menuitem', { name: 'Paste A Message', exact: true }))
  } finally {
    await page.keyboard.press('Escape')
  }

  const entries = timeline(page)
  await visible(entries)
  if (mode === 'check') {
    requireThat((await button(entries, 'Review Reading').count()) === 0, 'unexpected reading on BK-9001')
    return
  }
  if (mode === 'reading') {
    await button(entries, 'Review Reading').click()
    for (const action of ['Confirm', 'Dispute', 'Dismiss']) {
      await visible(button(entries, action))
    }
    requireThat((await entries.innerText()).includes('Updates Apex Bank'), 'expected Updates Apex Bank in Timeline')
    return
  }

  const expected = new Set(['Documents Requested', 'Documents Received'])
  for (const row of await entries.getByRole('listitem').all()) {
    const text = await row.innerText()
    for (const kind of expected) {
      if (!text.includes(`${kind} · Apex Bank · Payslip`)) continue
      requireThat((await button(row, 'Confirm').count()) === 0, `unexpected Confirm for confirmed ${kind}`)
      expected.delete(kind)
    }
  }
  requireThat(expected.size === 0, `missing confirmed payslip updates in Timeline: ${[...expected].join(', ')}`)
}

async function checkLegalQueueScreen(page, { mode }) {
  if (mode === 'check') {
    await visible(page.getByRole('row', { name: `Open Booking ${LEGAL_BOOKING}`, exact: true }))
  }
}

async function checkAppointmentScreen(page, { mode }) {
  const entries = timeline(page)
  await visible(entries)
  const solicitorMessage = 'We have scheduled the SPA execution appointment'
  const text = await entries.innerText()
  requireThat(text.includes(solicitorMessage), 'expected the solicitor’s message in Timeline')
  if (mode === 'check') {
    await button(entries, 'Review Reading').click()
    const quote = entries.getByRole('blockquote')
    await visible(quote)
    requireThat(
      (await quote.innerText()).includes(solicitorMessage),
      'expected the reading for the solicitor’s message'
    )
    await visible(button(entries, 'Confirm'))
  } else {
    requireThat(/25 Sep(tember)? 2026/.test(text), 'expected the appointment date 25 Sep 2026 in Timeline')
    requireThat(text.includes('SPA Appointment Set'), 'expected the confirmed SPA appointment update in Timeline')
  }
}

async function checkSalesChartScreen(page) {
  const view = page.getByRole('group', { name: 'Chart view', exact: true })
  await visible(button(view, 'Building'))
  await button(view, 'Grid').click()
  await visible(page.getByRole('button', { name: /^A-23A-02,/ }))
}

async function checkForecastScreen(page) {
  await visible(button(page, 'Copy Weekly Summary'))
}

const ROUTES = [
  [['/chase', checkChaseScreen]],
  [['/bookings/BK-9001', checkPayslipScreen]],
  [
    ['/legal', checkLegalQueueScreen],
    ['/bookings/BK-9006', checkAppointmentScreen]
  ],
  [['/sales-chart', checkSalesChartScreen]],
  [['/forecast', checkForecastScreen]]
]

export function parseArgs(args) {
  const [address, flag] = args
  if (args.length !== 2 || !['--check', '--full'].includes(flag)) return { error: USAGE }
  try {
    const url = new URL(address)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return { error: USAGE }
    return { base: url.origin, mode: flag.slice(2) }
  } catch {
    return { error: USAGE }
  }
}

async function api(sessionFetch, base, path, method, body) {
  const init = { method }
  if (body !== undefined) {
    init.headers = { 'content-type': 'application/json' }
    init.body = JSON.stringify(body)
  }
  let response
  try {
    response = await sessionFetch(`${base}${path}`, init)
  } catch {
    throw new Error(`${method} ${path} request failed`)
  }
  requireThat(response.ok, `${method} ${path} returned HTTP ${response.status}`)
  return response
}

async function prepareBrowser(page, base, mode) {
  if (mode === 'check') {
    await page.route('**/*', (route) => {
      const request = route.request()
      if (request.method() === 'GET' || (request.method() === 'POST' && request.url() === `${base}/api/session`)) {
        return route.continue()
      }
      return route.abort()
    })
  }

  const profiles = Object.fromEntries(ROUTES.flatMap((routes, i) => routes.map(([path]) => [path, BEATS[i].profile])))
  await page.addInitScript(
    ({ origin, profiles }) => {
      const { location, localStorage } = globalThis
      if (location.origin === origin && Object.hasOwn(profiles, location.pathname)) {
        localStorage.setItem('mortar.profile', profiles[location.pathname])
      }
    },
    { origin: base, profiles }
  )
}

async function checkRoutes(page, base, routes, cookie, mode) {
  const separator = cookie.indexOf('=')
  try {
    await page.context().addCookies([
      {
        name: cookie.slice(0, separator),
        value: cookie.slice(separator + 1),
        url: base,
        httpOnly: true,
        sameSite: 'Lax',
        secure: base.startsWith('https:')
      }
    ])
  } catch {
    throw new Error('could not set the browser demo session')
  }

  for (const [path, checkScreen] of routes) {
    const url = `${base}${path}`
    const response = await page.goto(url, { waitUntil: 'networkidle' })
    requireThat(response?.ok(), `${path} did not load successfully`)
    requireThat(page.url() === url, `${path} redirected away from the demo route`)
    try {
      await page.getByRole('main').first().waitFor({ state: 'visible' })
    } catch {
      throw new Error(`${path} has no visible main landmark`)
    }
    requireThat((await page.getByRole('alert', { includeHidden: true }).count()) === 0, `${path} has an alert`)
    await checkScreen(page, { base, mode })
  }
}

export async function runSmoke({ base, mode, fetchImpl = fetch, page, log = console.log }) {
  if (!['check', 'full'].includes(mode)) return { ok: false, failedBeat: null, reason: USAGE }
  base = new URL(base).origin

  const sessions = new Map()
  const sessionFor = async (profileId) => {
    if (!sessions.has(profileId)) {
      const session = await openDemoSession(base, {
        profileId,
        fetchImpl: (url, init) => fetchImpl(url, { ...init, redirect: 'manual' })
      })
      sessions.set(profileId, session)
    }
    return sessions.get(profileId)
  }

  const reset = async () => {
    const session = await sessionFor(MANAGER)
    for (const action of ['delete', 'add']) {
      await api(session, base, `/api/admin/demo/${action}`, 'POST')
    }
  }

  if (!page) log('browser checks skipped: Playwright not installed')
  if (mode === 'full') {
    try {
      await reset()
    } catch {
      return { ok: false, failedBeat: null, reason: 'reset is not available; use --check' }
    }
  }

  let failedBeat = null
  let reason = null
  try {
    for (const [i, beat] of BEATS.entries()) {
      failedBeat = `Beat ${i + 1} (${beat.name})`
      const session = await sessionFor(beat.profile)
      const request = async (path, body) => {
        const response = await api(session, base, path, body === undefined ? 'GET' : 'POST', body)
        try {
          return await response.json()
        } catch {
          throw new Error(`${path} did not return valid JSON`)
        }
      }
      const snapshot = () => request('/api/snapshot')
      const ctx = {
        request,
        snapshot,
        checkReading: () => page && checkRoutes(page, base, ROUTES[i], session.cookie, 'reading'),
        eventsFor: async (bookingId) => (await snapshot()).events.filter((event) => event.bookingId === bookingId),
        confirm: (id, details) =>
          request(`/api/events/${encodeURIComponent(id)}/review`, { decision: 'confirm', ...details })
      }
      ctx.proposalId = await beat.check(ctx)
      if (mode === 'full') {
        await beat.run(ctx)
        await beat.verify(ctx)
      }
      if (page) {
        if (i === 0) await prepareBrowser(page, base, mode)
        await checkRoutes(page, base, ROUTES[i], session.cookie, mode)
      }
    }
    failedBeat = null
  } catch (error) {
    reason = error.message
  } finally {
    if (mode === 'full') {
      try {
        await reset()
      } catch (error) {
        const resetFailure = `final reset failed: ${error.message}`
        reason = reason ? `${reason}. ${resetFailure}` : resetFailure
      }
    }
  }
  return { ok: reason === null, failedBeat, reason }
}

function loadChromium() {
  const dir = process.env.DEMO_DIR || join(tmpdir(), 'mortar-demo')
  try {
    return createRequire(join(dir, 'package.json'))('playwright').chromium
  } catch {
    try {
      return createRequire(import.meta.url)('playwright').chromium
    } catch {
      return undefined
    }
  }
}

async function main(args) {
  const parsed = parseArgs(args)
  if (parsed.error) {
    console.error(parsed.error)
    return 2
  }

  const chromium = loadChromium()
  const browser = await chromium?.launch({ channel: process.env.DEMO_CHANNEL || undefined })
  try {
    const page = await browser?.newPage({ serviceWorkers: 'block' })
    const { ok, failedBeat, reason } = await runSmoke({ ...parsed, page })
    if (ok) {
      console.log('Smoke path passed all five beats')
      return 0
    }
    console.error(failedBeat ? `${failedBeat} failed: ${reason}` : reason)
    return 1
  } finally {
    await browser?.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await main(process.argv.slice(2))
  } catch (error) {
    console.error(`Smoke path failed: ${error.message}`)
    process.exitCode = 1
  }
}
