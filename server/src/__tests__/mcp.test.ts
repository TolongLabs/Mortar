/**
 * `/api/mcp`, the read-only agent door, over its real HTTP handler: off
 * without a token, closed to a wrong one, the assistant's tools and only
 * those, one profile's scope, and no contact detail in what it returns.
 */
import { describe, expect, mock, test } from 'bun:test'
import type { Booking, CaseEvent, LoanApplication, Snapshot } from '@mortar/core'
import { PLAYBOOKS, profileFor } from '@mortar/core'
import { createApp, type App } from '../app'
import { TOOL_DECLARATIONS } from '../assistant/tools'
import { MAX_MCP_TRACKED_IPS, readMcpOptions } from '../mcp'

const TOKEN = 'test-mcp-token-0123456789abcdefghij'

const buyer = (n: string) => ({
  name: `Test Buyer ${n}`,
  ic: `000000-00-${n}`,
  phone: `+60 00-000 ${n}`,
  age: 31,
  grossMonthlyIncomeRm: 9500,
  monthlyCommitmentsRm: 600,
  propertiesOwned: 0
})
const booking = (id: string, salesOwner: string): Booking => ({
  id,
  project: 'Aster Heights',
  unit: `A-12-${id.slice(-2)}`,
  priceRm: 550000,
  bookingDate: '2026-09-02',
  buyer: buyer(id.slice(-4)),
  salesOwner,
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates'
})
/** BK-9001 is Nurul Aina's; BK-9002 belongs to another sales admin. */
const BOOKINGS = [booking('BK-9001', 'Nurul Aina'), booking('BK-9002', 'Farah Izzati')]
const APPLICATIONS: LoanApplication[] = []
const EVENTS: CaseEvent[] = BOOKINGS.map((b) => ({
  id: `EV-${b.id}`,
  bookingId: b.id,
  applicationId: null,
  track: 'sales',
  kind: 'booked',
  occurredAt: '2026-09-02T09:00:00+08:00',
  recordedAt: '2026-09-02T09:00:00+08:00',
  reportedBy: b.salesOwner,
  verifiedBy: b.salesOwner,
  status: 'confirmed',
  source: 'staff',
  messageId: null,
  document: null,
  note: null
}))

/** The snapshot unmasked on purpose: what is proven is that no tool prints a contact detail at all. */
const fakeDb = {
  actions: {
    expire: async () => undefined,
    insert: mock(async () => undefined)
  },
  async snapshot(): Promise<Snapshot> {
    return {
      meta: { seed: 20260918, referenceDate: '2026-09-18', resetAt: null } as Snapshot['meta'],
      bookings: BOOKINGS,
      applications: APPLICATIONS,
      events: EVENTS,
      tasks: [],
      messages: [],
      playbooks: PLAYBOOKS,
      extractions: [],
      signals: [],
      nextActions: []
    }
  },
  async ping() {},
  async jevAnswerCount() {
    return 0
  },
  async sessionSecret() {
    return 'test-session-secret'
  }
}

function makeApp(mcp: ReturnType<typeof readMcpOptions>): App {
  return createApp({
    db: fakeDb as unknown as Parameters<typeof createApp>[0]['db'],
    jev: {} as Parameters<typeof createApp>[0]['jev'],
    mcp
  })
}

const asProfile = (id: string) => readMcpOptions({ token: TOKEN, profile: id }, true, profileFor)

async function postRpc(app: App, body: string, token: string | null = TOKEN): Promise<Response> {
  const res = await app.fetch(
    new Request('http://test/api/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-06-18',
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      body
    })
  )
  if (!res) throw new Error('the route did not answer')
  return res
}

let rpcId = 0
/** One JSON-RPC call, the way a Streamable HTTP client sends it. Reads a JSON or an event-stream answer. */
async function rpc(app: App, method: string, params: unknown = {}, token: string | null = TOKEN) {
  rpcId += 1
  const res = await postRpc(app, JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params }), token)
  const text = await res.text()
  const data = text.startsWith('{')
    ? text
    : (text
        .split('\n')
        .filter((line) => line.startsWith('data: '))
        .pop()
        ?.slice(6) ?? 'null')
  return { status: res.status, headers: res.headers, text, body: res.ok ? JSON.parse(data) : null }
}

const callTool = async (app: App, name: string, args: Record<string, unknown> = {}) => {
  const { body } = await rpc(app, 'tools/call', { name, arguments: args })
  // A rejected argument comes back as an error result; a test must not read that as tool output.
  expect(body.result.isError).toBeUndefined()
  return (body.result.content as { text: string }[]).map((c) => c.text).join('\n')
}

describe('/api/mcp', () => {
  test('answers 404 when no token is configured', async () => {
    const res = await rpc(makeApp(null), 'tools/list')
    expect(res.status).toBe(404)
  })

  test('answers 401 with no detail to a missing or wrong token', async () => {
    const app = makeApp(asProfile('manager'))
    for (const token of [null, 'wrong-token-0123456789abcdefghijklmn', `${TOKEN}x`]) {
      const res = await rpc(app, 'tools/list', {}, token)
      expect(res.status).toBe(401)
      expect(res.text).toBe('{"error":"unauthorized"}')
      expect(res.headers.get('www-authenticate')).toBe('Bearer')
    }
  })

  test('the token opens this route only, never a session route', async () => {
    const app = makeApp(asProfile('manager'))
    const res = await app.fetch(
      new Request('http://test/api/snapshot', { headers: { authorization: `Bearer ${TOKEN}` } })
    )
    expect(res?.status).toBe(401)
  })

  test('refuses a browser page from another site, even with the token', async () => {
    const app = makeApp(asProfile('manager'))
    const res = await app.fetch(
      new Request('http://test/api/mcp', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${TOKEN}`,
          origin: 'https://elsewhere.example',
          'content-type': 'application/json'
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
      })
    )
    expect(res?.status).toBe(403)
  })

  test('lists exactly the assistant tools, each marked read-only', async () => {
    const { status, body } = await rpc(makeApp(asProfile('manager')), 'tools/list')
    expect(status).toBe(200)
    const tools = body.result.tools as { name: string; annotations?: { readOnlyHint?: boolean } }[]
    expect(tools.map((t) => t.name)).toEqual(TOOL_DECLARATIONS.map((d) => d.name))
    expect(tools.map((t) => t.name)).toEqual([
      'find_bookings',
      'get_case',
      'get_my_queue',
      'get_forecast_summary',
      'search_playbooks',
      'count_sales'
    ])
    const app = makeApp(asProfile('manager'))
    const calls = {
      propose_add_task: {
        bookingId: BOOKINGS[0].id,
        title: 'Call buyer',
        ownerName: BOOKINGS[0].salesOwner,
        ownerRole: 'sales_admin',
        dueOn: '2026-09-21',
        action: 'call_buyer'
      },
      propose_complete_task: { taskId: 'TASK-9001' },
      propose_review_update: { eventId: 'EV-9001', decision: 'confirm' }
    }
    for (const [name, args] of Object.entries(calls)) {
      const { body } = await rpc(app, 'tools/call', { name, arguments: args })
      expect(body.error).toEqual({ code: -32602, message: `Tool ${name} not found` })
      expect(fakeDb.actions.insert).not.toHaveBeenCalled()
    }
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true)
  })

  test('does not spend the tool budget on initialize, notifications or tools/list', async () => {
    const app = makeApp(asProfile('manager'))
    for (let i = 0; i < 16; i += 1) {
      const init = await rpc(app, 'initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '1.0.0' }
      })
      expect(init.status).toBe(200)
      const initialized = await postRpc(app, JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }))
      expect(initialized.status).toBe(202)
      expect((await rpc(app, 'tools/list')).status).toBe(200)
    }
  })

  test('accepts sixty tools/list requests and rate-limits the next one', async () => {
    const app = makeApp(asProfile('manager'))
    for (let i = 0; i < 60; i += 1) expect((await rpc(app, 'tools/list')).status).toBe(200)
    const limited = await rpc(app, 'tools/list')
    expect(limited.status).toBe(429)
  })

  test('forgets the oldest address once it tracks the most it may', async () => {
    const app = makeApp(asProfile('manager'))
    const from = async (address: string) => {
      const res = await app.fetch(
        new Request('http://test/api/mcp', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': address },
          body: '{}'
        })
      )
      return res!.status
    }
    for (let i = 0; i < 60; i += 1) expect(await from('203.0.113.1')).toBe(401)
    expect(await from('203.0.113.1')).toBe(429)
    for (let i = 0; i < MAX_MCP_TRACKED_IPS; i += 1) await from(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`)
    expect(await from('203.0.113.1')).toBe(401)
  })

  test('rate-limits requests with a wrong token before checking it', async () => {
    const app = makeApp(asProfile('manager'))
    const wrongToken = 'wrong-token-0123456789abcdefghijklmn'
    for (let i = 0; i < 60; i += 1) expect((await rpc(app, 'tools/list', {}, wrongToken)).status).toBe(401)
    const limited = await rpc(app, 'tools/list', {}, wrongToken)
    expect(limited.status).toBe(429)
    expect(limited.headers.get('www-authenticate')).toBeNull()
  })

  const toolParams = { name: 'find_bookings', arguments: {} }

  test('accepts eight tool calls and rate-limits the ninth', async () => {
    const app = makeApp(asProfile('manager'))
    for (let i = 0; i < 8; i += 1) expect((await rpc(app, 'tools/call', toolParams)).status).toBe(200)
    expect((await rpc(app, 'tools/call', toolParams)).status).toBe(429)
    expect((await rpc(app, 'tools/list')).status).toBe(200)
  })

  test('counts invalid JSON as one request against the tool budget', async () => {
    const app = makeApp(asProfile('manager'))
    const malformed = await postRpc(app, '{')
    expect(malformed.status).toBe(400)
    for (let i = 0; i < 7; i += 1) expect((await rpc(app, 'tools/call', toolParams)).status).toBe(200)
    expect((await rpc(app, 'tools/call', toolParams)).status).toBe(429)
  })

  test('counts every tool call in a mixed JSON-RPC batch', async () => {
    const app = makeApp(asProfile('manager'))
    const calls = Array.from({ length: 7 }, (_, id) => ({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: toolParams
    }))
    const batch = await postRpc(app, JSON.stringify([...calls, { jsonrpc: '2.0', id: 7, method: 'tools/list' }]))
    expect(batch.status).toBe(200)
    await batch.text()
    expect((await rpc(app, 'tools/call', toolParams)).status).toBe(200)
    expect((await rpc(app, 'tools/call', toolParams)).status).toBe(429)
  })

  test('runs every call as the configured profile: a booking outside its scope is not returned', async () => {
    const sales = makeApp(asProfile('sales-nurul-aina'))
    const found = await callTool(sales, 'find_bookings', {})
    expect(found).toContain('BK-9001')
    expect(found).not.toContain('BK-9002')
    expect(await callTool(sales, 'get_case', { bookingId: 'BK-9002' })).not.toContain('Test Buyer 9002')

    const manager = await callTool(makeApp(asProfile('manager')), 'find_bookings', {})
    expect(manager).toContain('BK-9002')
  })

  test('no tool response carries an IC or phone number', async () => {
    const app = makeApp(asProfile('manager'))
    const texts = [
      await callTool(app, 'find_bookings', {}),
      await callTool(app, 'get_case', { bookingId: 'BK-9001' }),
      await callTool(app, 'get_my_queue', {}),
      await callTool(app, 'get_forecast_summary', {}),
      await callTool(app, 'search_playbooks', { query: 'bank' })
    ].join('\n')
    expect(texts).toContain('BK-9001')
    for (const b of BOOKINGS) {
      expect(texts).not.toContain(b.buyer.ic)
      expect(texts).not.toContain(b.buyer.phone)
    }
  })
})

test('refuses a body over 64 KiB, even without a content length', async () => {
  const app = makeApp(asProfile('manager'))
  const big = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { pad: 'x'.repeat(70 * 1024) } })
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(big))
      controller.close()
    }
  })
  const res = await app.fetch(
    new Request('http://test/api/mcp', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TOKEN}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream'
      },
      body: stream
    })
  )
  expect(res?.status).toBe(413)
})

test('a failing read reaches the agent as a bare error, never the database wording', async () => {
  const failing = createApp({
    db: {
      ...fakeDb,
      async snapshot(): Promise<Snapshot> {
        throw new Error('relation "bookings" secret_internal_detail')
      }
    } as unknown as Parameters<typeof createApp>[0]['db'],
    jev: {} as Parameters<typeof createApp>[0]['jev'],
    mcp: asProfile('manager')
  })
  const { status, text, body } = await rpc(failing, 'tools/call', { name: 'find_bookings', arguments: {} })
  expect(status).toBe(200)
  expect(body.result.isError).toBe(true)
  expect(text).toContain('internal error')
  expect(text).not.toContain('secret_internal_detail')
})

describe('readMcpOptions', () => {
  test('no token is no endpoint', () => {
    expect(readMcpOptions({ token: undefined, profile: 'manager' }, true, profileFor)).toBeNull()
  })

  test('defaults to the Manager on a demo host, and stays off on a real-data host with no profile', () => {
    expect(readMcpOptions({ token: TOKEN, profile: undefined }, true, profileFor)?.profile.id).toBe('manager')
    expect(readMcpOptions({ token: TOKEN, profile: undefined }, false, profileFor)).toBeNull()
    expect(readMcpOptions({ token: TOKEN, profile: 'legal-admin' }, false, profileFor)?.profile.id).toBe('legal-admin')
  })

  test('refuses a short token or an unknown profile, without repeating the token', () => {
    expect(() => readMcpOptions({ token: 'short-token', profile: 'manager' }, true, profileFor)).toThrow(
      'MORTAR_MCP_TOKEN must be at least 32 characters'
    )
    expect(() => readMcpOptions({ token: 'short-token', profile: 'manager' }, true, profileFor)).not.toThrow(
      /short-token/
    )
    expect(() => readMcpOptions({ token: TOKEN, profile: 'nobody' }, true, profileFor)).toThrow(
      'MORTAR_MCP_PROFILE is not a known profile id'
    )
  })
})

test('OAuth access uses the current profile, audience, expiry and read scope alongside a static key', async () => {
  let row = {
    id: 'grant',
    profileId: 'sales-nurul-aina',
    clientId: 'client',
    resource: 'https://test/api/mcp',
    scope: 'mortar:read',
    expiresAt: Date.now() / 1000 + 60
  }
  const oauth = {
    enabled: async () => true,
    verify: async (digest: string) =>
      digest === new Bun.CryptoHasher('sha256').update('synthetic').digest('hex') ? row : null,
    touch: async () => {}
  }
  const app = createApp({
    issuer: 'https://test',
    db: { ...fakeDb, oauth } as unknown as Parameters<typeof createApp>[0]['db'],
    jev: {} as Parameters<typeof createApp>[0]['jev'],
    mcp: asProfile('manager')
  })
  const list = () => rpc(app, 'tools/list', {}, 'synthetic')
  expect((await list()).body.result.tools.map((t: { name: string }) => t.name).sort()).toEqual([
    'count_sales',
    'find_bookings',
    'get_case',
    'get_forecast_summary',
    'get_my_queue',
    'search_playbooks'
  ])
  const read = async (token: string) =>
    (await rpc(app, 'tools/call', { name: 'find_bookings', arguments: {} }, token)).text
  expect(await read('synthetic')).toContain('BK-9001')
  expect(await read('synthetic')).not.toContain('BK-9002')
  expect(await read(TOKEN)).toContain('BK-9002')
  const valid = row
  for (const change of [
    { profileId: 'gone' },
    { scope: 'other' },
    { expiresAt: 1 },
    { resource: 'https://other/api/mcp' }
  ]) {
    row = { ...valid, ...change }
    expect((await list()).status).toBe(401)
  }
})
