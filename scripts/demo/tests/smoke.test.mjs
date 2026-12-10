import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { parseArgs, runSmoke } from '../smoke.mjs'

const base = 'https://mortar.example'
const sales = 'sales-nurul-aina'
const legal = 'legal-admin'
const deleteDemo = '/api/admin/demo/delete'
const addDemo = '/api/admin/demo/add'
const requestReview = '/api/events/EV-request/review'
const receiptReview = '/api/events/EV-receipt/review'
const appointmentReview = '/api/events/EV-appointment/review'

function seed() {
  return {
    bookings: [
      { id: 'BK-9001', unit: 'A-12-03' },
      { id: 'BK-9006', unit: 'A-23A-02' },
      ...Array.from({ length: 146 }, (_, i) => ({ id: `BK-${i + 1}` })),
      { id: 'other' }
    ],
    applications: [{ id: 'APP-9001-1', bookingId: 'BK-9001' }],
    events: [
      {
        id: 'EV-request',
        bookingId: 'BK-9001',
        applicationId: 'APP-9001-1',
        kind: 'documents_requested',
        status: 'provisional',
        document: 'payslip',
        messageId: 'MSG-9001-4'
      },
      {
        id: 'EV-appointment',
        bookingId: 'BK-9006',
        kind: 'spa_appointment_set',
        status: 'provisional',
        messageId: 'MSG-9006-3',
        note: null
      }
    ],
    messages: []
  }
}

function fakeServer({ snapshot = seed(), noProposal = false, refuseDelete = false } = {}) {
  const requests = []
  const fetchImpl = async (url, init) => {
    assert.equal(new URL(url).origin, base)
    const { pathname: path } = new URL(url)
    const { method } = init
    const body = init.body === undefined ? undefined : JSON.parse(init.body)
    const profile = init.headers?.get?.('x-mortar-profile')
    requests.push({ method, path, body, profile })

    if (method === 'POST' && path === '/api/session') {
      assert.ok([sales, legal, 'manager'].includes(body.profileId))
      return new Response('{}', { headers: { 'set-cookie': `mortar_session=signed-${body.profileId}; HttpOnly` } })
    }
    assert.ok(profile)
    assert.equal(init.headers.get('cookie'), `mortar_session=signed-${profile}`)

    if (method === 'GET' && path === '/api/snapshot') {
      const bookings = snapshot.bookings.filter(
        ({ id }) => profile === 'manager' || id === (profile === sales ? 'BK-9001' : 'BK-9006')
      )
      const visible = new Set(bookings.map(({ id }) => id))
      return Response.json({
        ...snapshot,
        bookings,
        events: snapshot.events.filter(({ bookingId }) => visible.has(bookingId))
      })
    }
    if (method === 'GET' && path === '/api/inventory') {
      assert.equal(profile, 'manager')
      return Response.json({ held: snapshot.bookings.map(({ unit }) => ({ unit })) })
    }
    if (method === 'POST' && path === deleteDemo) {
      assert.equal(profile, 'manager')
      if (refuseDelete) return new Response(null, { status: 403 })
      snapshot = { bookings: [], events: [], messages: [], applications: [] }
      return new Response(null, { status: 204 })
    }
    if (method === 'POST' && path === addDemo) {
      assert.equal(profile, 'manager')
      assert.equal(snapshot.bookings.length, 0)
      snapshot = seed()
      return Response.json({ ok: true })
    }
    if (method === 'POST' && path === '/api/messages') {
      assert.equal(profile, sales)
      assert.equal(snapshot.events[0].status, 'confirmed')
      const message = { ...body, id: 'MSG-receipt' }
      const event = noProposal
        ? null
        : {
            id: 'EV-receipt',
            bookingId: message.bookingId,
            kind: 'documents_received',
            status: 'provisional',
            document: 'payslip',
            applicationId: 'APP-9001-1',
            messageId: message.id
          }
      snapshot.messages.push(message)
      if (event) snapshot.events.push(event)
      return Response.json({ message, extraction: {}, event })
    }
    const review = /^\/api\/events\/([^/]+)\/review$/.exec(path)
    if (method === 'POST' && review) {
      const event = snapshot.events.find(({ id }) => id === review[1])
      assert.equal(event.status, 'provisional')
      assert.equal(body.decision, 'confirm')
      assert.equal(profile, event.bookingId === 'BK-9006' ? legal : sales)
      event.status = 'confirmed'
      if (body.appointmentOn) event.note = `Appointment On ${body.appointmentOn}`
      return Response.json(event)
    }
    assert.fail(`unexpected request ${method} ${path}`)
  }
  return {
    fetchImpl,
    requests,
    writes: () => requests.filter(({ method, path }) => method !== 'GET' && path !== '/api/session'),
    snapshot: () => snapshot
  }
}

function fakePage({ alertOn } = {}) {
  const visits = []
  let cookies
  let initScript
  let initArg
  let current
  let guard
  return {
    visits,
    async route(pattern, handler) {
      assert.equal(pattern, '**/*')
      guard = (method, url) =>
        handler({
          request: () => ({ method: () => method, url: () => url }),
          continue: () => true,
          abort: () => false
        })
    },
    async addInitScript(script, arg) {
      initScript = script
      initArg = arg
    },
    context: () => ({
      addCookies: async (value) => {
        cookies = value
      }
    }),
    async goto(url) {
      current = new URL(url)
      const storage = new Map()
      runInNewContext(`(${initScript})(arg)`, {
        arg: initArg,
        location: current,
        localStorage: { setItem: (key, value) => storage.set(key, value) }
      })
      const profile = storage.get('mortar.profile')
      assert.equal(storage.has('mortar.persona'), false)
      assert.deepEqual(cookies, [
        { name: 'mortar_session', value: `signed-${profile}`, url: base, httpOnly: true, sameSite: 'Lax', secure: true }
      ])
      assert.equal(guard('GET', url), true)
      assert.equal(guard('POST', `${base}/api/session`), true)
      assert.equal(guard('POST', `${base}/api/messages`), false)
      assert.equal(guard('DELETE', `${base}/api/session`), false)
      visits.push([current.pathname, profile])
      return { ok: () => true }
    },
    url: () => current.href,
    getByRole(role) {
      if (role === 'main') return { first: () => ({ waitFor: async () => {} }) }
      assert.equal(role, 'alert')
      return { count: async () => Number(current.pathname === alertOn) }
    }
  }
}

test('--check visits five beats with only sign-in and GET requests', async () => {
  const server = fakeServer()
  const page = fakePage()
  const result = await runSmoke({ base, mode: 'check', fetchImpl: server.fetchImpl, page })
  assert.deepEqual(result, { ok: true, failedBeat: null, reason: null })
  assert.deepEqual(server.writes(), [])
  assert.deepEqual(
    server.requests
      .filter(({ method }) => method !== 'GET')
      .map(({ method, path, body }) => [method, path, body.profileId]),
    [sales, legal, 'manager'].map((profile) => ['POST', '/api/session', profile])
  )
  assert.deepEqual(page.visits, [
    ['/chase', sales],
    ['/bookings/BK-9001', sales],
    ['/legal', legal],
    ['/bookings/BK-9006', legal],
    ['/sales-chart', 'manager'],
    ['/forecast', 'manager']
  ])
  assert.deepEqual(server.snapshot(), seed())
})

test('--check names beat 2 when the payslip request is already confirmed', async () => {
  const snapshot = seed()
  snapshot.events[0].status = 'confirmed'
  const server = fakeServer({ snapshot })
  const logs = []
  const result = await runSmoke({
    base,
    mode: 'check',
    fetchImpl: server.fetchImpl,
    log: (message) => logs.push(message)
  })
  assert.equal(result.ok, false)
  assert.match(result.failedBeat, /Beat 2.*Payslip/)
  assert.match(result.reason, /expected one provisional BK-9001 payslip request.*found 0/)
  assert.deepEqual(server.writes(), [])
  assert.deepEqual(logs, ['browser checks skipped: Playwright not installed'])
})

test('--check reports an alert on the second legal route', async () => {
  const server = fakeServer()
  const page = fakePage({ alertOn: '/bookings/BK-9006' })
  const result = await runSmoke({ base, mode: 'check', fetchImpl: server.fetchImpl, page })
  assert.equal(result.ok, false)
  assert.match(result.failedBeat, /Beat 3.*SPA/)
  assert.equal(result.reason, '/bookings/BK-9006 has an alert')
  assert.equal(page.visits.length, 4)
})

test('--full resets, confirms the three proposals, and restores the seed', async () => {
  const server = fakeServer()
  const result = await runSmoke({ base, mode: 'full', fetchImpl: server.fetchImpl, log: () => {} })
  assert.deepEqual(result, { ok: true, failedBeat: null, reason: null })
  assert.deepEqual(
    server.writes().map(({ path, profile, body }) => [path, profile, body]),
    [
      [deleteDemo, 'manager', undefined],
      [addDemo, 'manager', undefined],
      [requestReview, sales, { decision: 'confirm', reviewer: 'Nurul Aina' }],
      [
        '/api/messages',
        sales,
        {
          bookingId: 'BK-9001',
          senderRole: 'buyer',
          senderName: 'Raymond Tan Wei Hong',
          body: 'Hi Nurul, slip gaji 3 bulan dah saya hantar ke Mei Ling tadi. Dokumen semua lengkap ya.'
        }
      ],
      [receiptReview, sales, { decision: 'confirm', reviewer: 'Nurul Aina' }],
      [appointmentReview, legal, { decision: 'confirm', reviewer: 'Arvind Raj', appointmentOn: '2026-09-25' }],
      [deleteDemo, 'manager', undefined],
      [addDemo, 'manager', undefined]
    ]
  )
  assert.deepEqual(server.snapshot(), seed())
})

test('--full resets after the buyer reply gives no proposal', async () => {
  const server = fakeServer({ noProposal: true })
  const result = await runSmoke({ base, mode: 'full', fetchImpl: server.fetchImpl, log: () => {} })
  assert.equal(result.ok, false)
  assert.match(result.failedBeat, /Beat 2.*Payslip/)
  assert.equal(result.reason, 'Mortar AI gave no proposal for the buyer reply (is the AI key set?)')
  assert.deepEqual(
    server.writes().map(({ path }) => path),
    [deleteDemo, addDemo, requestReview, '/api/messages', deleteDemo, addDemo]
  )
  assert.deepEqual(server.snapshot(), seed())
})

test('--full stops when the first delete is refused', async () => {
  const server = fakeServer({ refuseDelete: true })
  const result = await runSmoke({ base, mode: 'full', fetchImpl: server.fetchImpl, log: () => {} })
  assert.deepEqual(result, { ok: false, failedBeat: null, reason: 'reset is not available; use --check' })
  assert.deepEqual(
    server.requests.map(({ path }) => path),
    ['/api/session', deleteDemo]
  )
  assert.deepEqual(server.snapshot(), seed())
})

test('the CLI parser requires exactly one mode', () => {
  assert.match(parseArgs([base]).error, /^Usage:/)
  assert.match(parseArgs([base, '--check', '--full']).error, /^Usage:/)
  assert.deepEqual(parseArgs(['http://localhost:8787/', '--full']), { base: 'http://localhost:8787', mode: 'full' })
  assert.deepEqual(parseArgs([base, '--check']), { base, mode: 'check' })
})
