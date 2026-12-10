import { expect, mock, spyOn, test } from 'bun:test'
import type { Booking, Snapshot } from '@mortar/core'
import { createApp, type App, type AppOptions } from '../app'
import { readChannelWebhookUrl, summaryText } from '../summary'

const WEBHOOK_URL = 'https://hooks.example.test/private-channel'
const SEND_PATH = '/api/admin/summary/send'
const FAILED = { sent: false, error: 'Could not post the weekly summary to the team channel. Try again.' }

const bookings: Booking[] = ['0002', '0001'].map((suffix) => ({
  id: `BK-${suffix}`,
  project: 'Aster Heights',
  unit: `A-12-${suffix.slice(-2)}`,
  priceRm: 550000,
  bookingDate: '2026-09-10',
  buyer: {
    name: `Test Buyer ${suffix}`,
    ic: `000000-00-${suffix}`,
    phone: `+60 00-000 ${suffix}`,
    age: 31,
    grossMonthlyIncomeRm: 9500,
    monthlyCommitmentsRm: 600,
    propertiesOwned: 0
  },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates'
}))

const fakeDb = {
  async snapshot(): Promise<Snapshot> {
    return {
      meta: { seed: 1, referenceDate: '2026-09-18', resetAt: null },
      bookings,
      applications: [],
      events: [],
      tasks: [],
      messages: [],
      playbooks: [],
      extractions: [],
      signals: [],
      nextActions: []
    }
  },
  async ping() {
    return true
  },
  async jevAnswerCount() {
    return 0
  },
  async sessionSecret() {
    return 'test-session-secret'
  }
}

function makeApp(options: Pick<AppOptions, 'channelWebhookUrl' | 'channelFetch' | 'channelTimeoutMs' | 'now'> = {}) {
  return createApp({
    db: fakeDb as unknown as AppOptions['db'],
    jev: {} as AppOptions['jev'],
    ...options
  })
}

async function send(app: App, profileId = 'manager') {
  const session = await app.fetch(
    new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId }) })
  )
  const cookie = session?.headers.get('set-cookie')?.split(';')[0]
  if (!cookie) throw new Error('test session cookie missing')
  const suppliedUrl = 'https://other.example.test/channel'
  return app.fetch(
    new Request(`http://test${SEND_PATH}`, {
      method: 'POST',
      headers: {
        cookie,
        'content-type': 'application/json',
        'x-mortar-channel-webhook-url': suppliedUrl
      },
      body: JSON.stringify({ channelWebhookUrl: suppliedUrl })
    })
  )
}

test('validates webhook URLs without exposing rejected addresses', () => {
  for (const url of [
    'http://hooks.example.test/x',
    'https://user@hooks.example.test/x',
    'https://:password@hooks.example.test/x',
    'not a URL'
  ]) {
    expect(() => readChannelWebhookUrl(url)).toThrow(/^MORTAR_CHANNEL_WEBHOOK_URL must be an https address$/)
  }
  expect(readChannelWebhookUrl(WEBHOOK_URL)).toBe(WEBHOOK_URL)
  expect(readChannelWebhookUrl('')).toBeNull()
  expect(readChannelWebhookUrl(undefined)).toBeNull()
})

test('the send route answers 404 when the webhook is unset', async () => {
  const res = await send(makeApp())
  expect(res?.status).toBe(404)
  expect(await res?.json()).toEqual({ error: `no route POST ${SEND_PATH}` })
})

test('a Sales Admin cannot send a summary or start the cooldown', async () => {
  const channelFetch = mock(async () => new Response(null, { status: 204 }))
  const app = makeApp({ channelWebhookUrl: WEBHOOK_URL, channelFetch })
  const res = await send(app, 'sales-nurul-aina')
  expect(res?.status).toBe(403)
  expect(await res?.json()).toEqual({ error: 'manager profile required' })
  expect(channelFetch).not.toHaveBeenCalled()

  const managerResponse = await send(app)
  expect(managerResponse?.status).toBe(200)
  expect(await managerResponse?.json()).toEqual({ sent: true })
  expect(channelFetch).toHaveBeenCalledTimes(1)
})

test('the Manager posts one plain-text summary without buyer details', async () => {
  const channelFetch = mock<NonNullable<AppOptions['channelFetch']>>(async () => new Response(null, { status: 204 }))
  const res = await send(makeApp({ channelWebhookUrl: WEBHOOK_URL, channelFetch }))
  expect(res?.status).toBe(200)
  expect(await res?.json()).toEqual({ sent: true })
  expect(channelFetch).toHaveBeenCalledTimes(1)
  const [url, init] = channelFetch.mock.calls[0]
  expect(url).toBe(WEBHOOK_URL)
  expect(init.method).toBe('POST')
  expect(init.redirect).toBe('error')
  expect(new Headers(init.headers).get('content-type')).toBe('application/json')

  const payload = JSON.parse(String(init.body))
  expect(Object.keys(payload)).toEqual(['text'])
  expect(payload.text.split('\n')).toEqual([
    'Forecast Weekly Summary | Records To 18 Sep 2026',
    '30-Day SPA Rate: No bookings in this window. (0 of 0 bookings, 23 Jul 2026 to 19 Aug 2026)',
    'Booked Value: RM 1,100,000',
    'Expected By Day 30: Not enough history for an estimate.',
    'New Stalls In The Past Week: 2',
    'New Stalls: BK-0001, BK-0002'
  ])
  for (const { buyer } of bookings) {
    for (const detail of [buyer.name, buyer.ic, buyer.phone]) {
      expect(payload.text).not.toContain(detail)
    }
  }
})

test('a Manager can send again exactly one minute after a post', async () => {
  let nowMs = Date.parse('2026-09-18T00:00:00Z')
  const channelFetch = mock(async () => new Response(null, { status: 204 }))
  const app = makeApp({ channelWebhookUrl: WEBHOOK_URL, channelFetch, now: () => new Date(nowMs) })

  const first = await send(app)
  expect(first?.status).toBe(200)
  expect(await first?.json()).toEqual({ sent: true })

  nowMs += 59_999
  const blocked = await send(app)
  expect(blocked?.status).toBe(429)
  expect(blocked?.headers.get('retry-after')).toBe('1')
  expect(await blocked?.json()).toEqual({
    error: 'The weekly summary was posted less than a minute ago. Try again in 1 seconds.'
  })
  expect(channelFetch).toHaveBeenCalledTimes(1)

  nowMs += 1
  const next = await send(app)
  expect(next?.status).toBe(200)
  expect(await next?.json()).toEqual({ sent: true })
  expect(channelFetch).toHaveBeenCalledTimes(2)
})

test('a failed post starts the cooldown', async () => {
  const channelFetch = mock(async () => new Response(null, { status: 500 }))
  const app = makeApp({ channelWebhookUrl: WEBHOOK_URL, channelFetch, now: () => new Date('2026-09-18T00:00:00Z') })
  const log = spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    const failed = await send(app)
    expect(failed?.status).toBe(200)
    expect(await failed?.json()).toEqual(FAILED)

    const blocked = await send(app)
    expect(blocked?.status).toBe(429)
    expect(blocked?.headers.get('retry-after')).toBe('60')
    expect(channelFetch).toHaveBeenCalledTimes(1)
  } finally {
    log.mockRestore()
  }
})

test('the summary reports no new stalls when the list is empty', async () => {
  const snapshot = await fakeDb.snapshot()
  expect(summaryText({ ...snapshot, bookings: [] }).endsWith('\nNew Stalls: None')).toBe(true)
})

test('a webhook with no answer times out and returns a retry message', async () => {
  const channelFetch = (_url: string, { signal }: RequestInit) =>
    new Promise<Response>((_, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  const app = makeApp({ channelWebhookUrl: WEBHOOK_URL, channelFetch, channelTimeoutMs: 20 })
  const log = spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    const started = performance.now()
    const res = await send(app)
    expect(performance.now() - started).toBeLessThan(1000)
    expect(res?.status).toBe(200)
    expect(await res?.json()).toEqual(FAILED)
    expect(log.mock.calls).toEqual([['channel webhook:', 'timed out']])
  } finally {
    log.mockRestore()
  }
})

test.each([500, 302, 'request failed'] as const)(
  'a webhook failure (%s) keeps the address out of logs',
  async (status) => {
    const channelFetch = async () => {
      if (status === 'request failed') throw new Error(`Redirect refused from ${WEBHOOK_URL}`)
      return new Response(WEBHOOK_URL, { status, headers: { location: WEBHOOK_URL } })
    }
    const log = spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const res = await send(makeApp({ channelWebhookUrl: WEBHOOK_URL, channelFetch }))
      expect(res?.status).toBe(200)
      expect(await res?.json()).toEqual(FAILED)
      expect(log.mock.calls).toEqual([['channel webhook:', status]])
    } finally {
      log.mockRestore()
    }
  }
)

test.each([true, false])('public health reports webhook availability (configured: %s)', async (configured) => {
  const app = makeApp({ channelWebhookUrl: configured ? WEBHOOK_URL : null })
  const res = await app.fetch(new Request('http://test/api/health'))
  expect(res?.status).toBe(200)
  const body = await res?.text()
  expect(body).not.toContain(WEBHOOK_URL)
  expect(JSON.parse(body ?? '')).toMatchObject({ channelSummary: configured })
})
