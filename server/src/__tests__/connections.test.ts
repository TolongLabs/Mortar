import { expect, mock, spyOn, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { profileFor, type Snapshot } from '@mortar/core'
import type { ConnectionKind, ConnectionRow, ConnectionStore } from '../../db/connections'
import { createApp, type App, type AppOptions } from '../app'
import { TOOL_DECLARATIONS } from '../assistant/tools'

const CONNECTIONS = '/api/connections'
const CHANNEL = `${CONNECTIONS}/channel`
const MCP = `${CONNECTIONS}/mcp`
const SUMMARY = '/api/admin/summary/send'
const WEBHOOK = 'https://hooks.slack.com/services/T000/B000/private-channel-ab12'
const OFF_CHANNEL = { status: 'off', source: null, hint: null, updatedAt: null, lastTest: null }
const OFF_MCP = { status: 'off', source: null, profileId: null, keyHint: null, updatedAt: null }
const OFF = { channel: OFF_CHANNEL, mcp: OFF_MCP }
const CHANGES_AND_TESTS = [
  ['PUT', CHANNEL],
  ['DELETE', CHANNEL],
  ['POST', `${CHANNEL}/test`],
  ['POST', MCP],
  ['DELETE', MCP],
  ['POST', `${MCP}/test`]
] as const

function fixture(options: Partial<Omit<AppOptions, 'db' | 'jev' | 'now'>> = {}) {
  const rows = new Map<ConnectionKind, ConnectionRow>()
  let time = Date.parse('2026-12-12T00:00:00Z')
  const now = () => new Date(time)
  const get = mock(async (kind: ConnectionKind) => rows.get(kind) ?? null)
  const connections: ConnectionStore = {
    get,
    async put(kind, input) {
      const action = kind === 'channel' ? 'saved' : rows.has(kind) ? 'key_replaced' : 'key_created'
      const row = { ...input, updatedAt: now().toISOString() }
      rows.set(kind, row)
      return { row, action }
    },
    async clear(kind) {
      rows.delete(kind)
    }
  }
  const db = {
    connections,
    async snapshot(): Promise<Snapshot> {
      return {
        meta: { seed: 1, referenceDate: '2026-09-18', resetAt: null },
        bookings: [],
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
    async ping() {},
    async jevAnswerCount() {
      return 0
    },
    async sessionSecret() {
      return 'test-session-secret'
    }
  }
  const app = createApp({ db: db as unknown as AppOptions['db'], jev: {} as AppOptions['jev'], now, ...options })
  return { app, connections, rows, get, now, advance: (ms: number) => (time += ms) }
}

async function request(app: App, method: string, path: string, cookie?: string, input?: unknown, token?: string) {
  const headers = new Headers()
  if (cookie) headers.set('cookie', cookie)
  if (input !== undefined) headers.set('content-type', 'application/json')
  if (token) {
    headers.set('authorization', `Bearer ${token}`)
    headers.set('accept', 'application/json, text/event-stream')
    headers.set('mcp-protocol-version', '2025-06-18')
  }
  const response = await app.fetch(new Request(`http://test${path}`, { method, headers, body: JSON.stringify(input) }))
  if (!response) throw new Error('expected an API response')
  if (path.startsWith(CONNECTIONS) && response.status !== 401)
    expect(response.headers.get('cache-control')).toBe('no-store')
  return response
}

async function session(app: App, profileId = 'manager') {
  const response = await request(app, 'POST', '/api/session', undefined, { profileId })
  const cookie = response.headers.get('set-cookie')?.split(';')[0]
  if (!cookie) throw new Error('expected a signed session')
  return cookie
}

const listTools = (app: App, token: string) =>
  request(app, 'POST', '/api/mcp', undefined, { jsonrpc: '2.0', id: 1, method: 'tools/list' }, token)

const sha256 = (key: string) => createHash('sha256').update(key).digest('hex')

test('every connections route requires a signed session and only Managers can change or test', async () => {
  const { app } = fixture()
  const cookie = await session(app, 'sales-nurul-aina')
  for (const [method, path] of [['GET', CONNECTIONS], ...CHANGES_AND_TESTS]) {
    expect((await request(app, method, path)).status).toBe(401)
    expect((await request(app, method, path, 'mortar_session=manager')).status).toBe(401)
  }
  for (const [method, path] of CHANGES_AND_TESTS) {
    const response = await request(app, method, path, cookie)
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: 'manager profile required' })
  }
  const response = await request(app, 'GET', CONNECTIONS, cookie)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual(OFF)
})

test('MCP keys work, rotate and turn off, with one-time disclosure and redacted logs and responses', async () => {
  const log = spyOn(console, 'log').mockImplementation(() => undefined)
  const err = spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    const { app, rows, now } = fixture({
      channelFetch: async () => {
        throw new Error(`Could not reach ${WEBHOOK}`)
      }
    })
    const cookie = await session(app)
    const responses: string[] = []
    async function record(response: Response, status: number) {
      expect(response.status).toBe(status)
      const text = await response.text()
      responses.push(text)
      return text
    }
    const call = (method: string, path: string, input?: unknown) => request(app, method, path, cookie, input)

    await record(await call('POST', `${MCP}/test`), 404)
    await record(await call('PUT', CHANNEL, { url: WEBHOOK }), 200)
    await record(await call('POST', `${CHANNEL}/test`), 200)
    expect(JSON.parse(await record(await call('POST', MCP, { profileId: 'missing' }), 400))).toEqual({
      error: 'Choose one of the listed profiles'
    })
    for (const profileId of [null, 12]) await record(await call('POST', MCP, { profileId }), 400)

    const created = await call('POST', MCP, {})
    expect(created.status).toBe(200)
    const first = (await created.json()) as { key: string; mcp: unknown }
    expect(first.key).toMatch(/^mortar_[A-Za-z0-9_-]{43}$/)
    expect(first.mcp).toEqual({
      status: 'on',
      source: 'settings',
      profileId: 'manager',
      keyHint: `...${first.key.slice(-4)}`,
      updatedAt: now().toISOString()
    })
    expect(rows.get('mcp')).toEqual({
      secret: sha256(first.key),
      hint: first.key.slice(-4),
      profileId: 'manager',
      updatedBy: 'manager',
      updatedAt: now().toISOString()
    })
    await record(await listTools(app, first.key), 200)

    const replaced = await call('POST', MCP, { profileId: 'legal-admin' })
    expect(replaced.status).toBe(200)
    const second = (await replaced.json()) as { key: string; mcp: unknown }
    expect(second.key).toMatch(/^mortar_[A-Za-z0-9_-]{43}$/)
    expect(second.key).not.toBe(first.key)
    expect(second.mcp).toMatchObject({ profileId: 'legal-admin', keyHint: `...${second.key.slice(-4)}` })
    expect(rows.get('mcp')?.secret).toBe(sha256(second.key))
    expect(JSON.stringify(first)).not.toContain(second.key)
    expect(JSON.stringify(second)).not.toContain(first.key)
    await record(await listTools(app, first.key), 401)
    await record(await listTools(app, second.key), 200)
    expect(JSON.parse(await record(await call('GET', CONNECTIONS), 200)).mcp).toEqual(second.mcp)
    expect(JSON.parse(await record(await request(app, 'GET', '/api/health'), 200))).toMatchObject({
      mcp: true,
      channelSummary: true
    })
    expect(JSON.parse(await record(await call('POST', `${MCP}/test`), 200))).toEqual({
      ok: true,
      tools: TOOL_DECLARATIONS.length
    })
    expect(JSON.parse(await record(await call('DELETE', MCP), 200))).toEqual(OFF_MCP)
    await record(await listTools(app, second.key), 404)
    await record(await call('POST', `${MCP}/test`), 404)
    expect(JSON.parse(await record(await call('DELETE', CHANNEL), 200))).toEqual(OFF_CHANNEL)
    expect(JSON.parse(await record(await call('GET', CONNECTIONS), 200))).toEqual(OFF)
    await record(await call('POST', `${CHANNEL}/test`), 404)
    await record(await call('POST', SUMMARY), 404)
    expect(JSON.parse(await record(await request(app, 'GET', '/api/health'), 200))).toMatchObject({
      mcp: false,
      channelSummary: false
    })

    const output = [
      ...responses,
      JSON.stringify(first.mcp),
      JSON.stringify(second.mcp),
      ...[...log.mock.calls, ...err.mock.calls].flat().map(String)
    ].join('\n')
    for (const value of [first.key, second.key, sha256(first.key), sha256(second.key), WEBHOOK]) {
      expect(output).not.toContain(value)
    }
    expect(log.mock.calls).toEqual([
      ['connections: channel saved by manager'],
      ['connections: mcp key_created by manager'],
      ['connections: mcp key_replaced by manager'],
      ['connections: mcp turned_off by manager'],
      ['connections: channel turned_off by manager']
    ])
    expect(err.mock.calls).toContainEqual(['channel webhook:', 'request failed'])
  } finally {
    log.mockRestore()
    err.mockRestore()
  }
})

test('environment connections win over stored rows and reject changes while allowing tests', async () => {
  const token = 'test-environment-token-0123456789abcdefghij'
  const envWebhook = 'https://hooks.example.test/environment'
  const channelFetch = mock<NonNullable<AppOptions['channelFetch']>>(async () => new Response(null, { status: 204 }))
  const { app, connections, get } = fixture({
    mcp: { token, profile: profileFor('legal-admin')! },
    channelWebhookUrl: envWebhook,
    channelFetch
  })
  const storedToken = 'test-settings-token-0123456789abcdefghij'
  await connections.put('mcp', {
    secret: sha256(storedToken),
    hint: 'ghij',
    profileId: 'manager',
    updatedBy: 'manager'
  })
  await connections.put('channel', { secret: WEBHOOK, hint: 'ab12', profileId: null, updatedBy: 'manager' })
  const cookie = await session(app)
  const call = (method: string, path: string) => request(app, method, path, cookie)
  expect(await (await call('GET', CONNECTIONS)).json()).toEqual({
    channel: { ...OFF_CHANNEL, status: 'on', source: 'env' },
    mcp: { ...OFF_MCP, status: 'on', source: 'env', profileId: 'legal-admin' }
  })
  for (const [method, path] of [
    ['POST', MCP],
    ['DELETE', MCP],
    ['PUT', CHANNEL],
    ['DELETE', CHANNEL]
  ]) {
    const response = await call(method, path)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'set by the server environment' })
  }
  expect((await listTools(app, token)).status).toBe(200)
  expect((await listTools(app, storedToken)).status).toBe(401)
  expect(await (await call('POST', `${MCP}/test`)).json()).toEqual({ ok: true, tools: TOOL_DECLARATIONS.length })
  expect(await (await call('POST', `${CHANNEL}/test`)).json()).toEqual({ ok: true })
  expect(channelFetch.mock.calls[0]?.[0]).toBe(envWebhook)
  expect(get).not.toHaveBeenCalled()
})

test('an environment token with no usable profile keeps the door off and Settings cannot open it', async () => {
  const { app, connections } = fixture({ mcp: null, mcpEnvSet: true })
  const storedToken = 'test-settings-token-0123456789abcdefghij'
  await connections.put('mcp', {
    secret: sha256(storedToken),
    hint: 'ghij',
    profileId: 'manager',
    updatedBy: 'manager'
  })
  const cookie = await session(app)
  const call = (method: string, path: string) => request(app, method, path, cookie)
  expect(((await (await call('GET', CONNECTIONS)).json()) as { mcp: unknown }).mcp).toEqual({
    ...OFF_MCP,
    source: 'env'
  })
  for (const method of ['POST', 'DELETE']) expect((await call(method, MCP)).status).toBe(409)
  expect((await listTools(app, storedToken)).status).toBe(404)
  expect((await call('POST', `${MCP}/test`)).status).toBe(404)
})

test('validates the webhook and shares delivery status between tests and the weekly summary', async () => {
  const err = spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    let slackStatus = 204
    const channelFetch = mock<NonNullable<AppOptions['channelFetch']>>(
      async () => new Response(null, { status: slackStatus })
    )
    const { app, advance, now } = fixture({ channelFetch })
    const cookie = await session(app)
    const call = (method: string, path: string, input?: unknown) => request(app, method, path, cookie, input)
    const status = async () => ((await (await call('GET', CONNECTIONS)).json()) as { channel: unknown }).channel
    for (const url of [
      'http://hooks.slack.com/services/hook',
      'https://user:password@hooks.slack.com/services/hook',
      `https://hooks.slack.com/services/${'x'.repeat(500)}`,
      'https://hooks.example.test/services/hook',
      'https://hooks.slack.com:8443/services/hook',
      'https://127.0.0.1/services/hook'
    ]) {
      const response = await call('PUT', CHANNEL, { url })
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({
        error: 'Paste the full Slack address that starts with https://hooks.slack.com/'
      })
    }

    const saved = await call('PUT', CHANNEL, { url: WEBHOOK })
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual({
      status: 'on',
      source: 'settings',
      hint: '...ab12',
      updatedAt: now().toISOString(),
      lastTest: null
    })
    expect(await (await call('POST', `${CHANNEL}/test`)).json()).toEqual({ ok: true })
    expect(JSON.parse(String(channelFetch.mock.calls[0]?.[1].body))).toEqual({
      text: 'Mortar test: this channel will receive the weekly summary.'
    })
    expect(await status()).toMatchObject({ status: 'on', lastTest: { ok: true, at: now().toISOString() } })

    advance(9_999)
    const limited = await call('POST', `${CHANNEL}/test`)
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('1')
    expect(channelFetch).toHaveBeenCalledTimes(1)
    advance(1)
    slackStatus = 500
    const failed = await call('POST', `${CHANNEL}/test`)
    expect(failed.status).toBe(200)
    expect(await failed.json()).toEqual({
      ok: false,
      error: 'Slack did not accept the test. Check the address and try again.'
    })
    expect(await status()).toMatchObject({
      status: 'needs_attention',
      lastTest: { ok: false, at: now().toISOString() }
    })

    slackStatus = 204
    expect(await (await call('POST', SUMMARY)).json()).toEqual({ sent: true })
    expect(channelFetch.mock.calls[2]?.[0]).toBe(WEBHOOK)
    expect(JSON.parse(String(channelFetch.mock.calls[2]?.[1].body)).text).toContain('Forecast Weekly Summary')
    expect(await status()).toMatchObject({ status: 'on', lastTest: { ok: true, at: now().toISOString() } })
    advance(60_000)
    slackStatus = 500
    expect(await (await call('POST', SUMMARY)).json()).toMatchObject({ sent: false })
    expect(await status()).toMatchObject({
      status: 'needs_attention',
      lastTest: { ok: false, at: now().toISOString() }
    })
  } finally {
    err.mockRestore()
  }
})

test('caps changes across connection kinds at ten per profile and address in ten minutes', async () => {
  const { app, advance } = fixture()
  const cookie = await session(app)
  for (let i = 0; i < 5; i += 1) {
    expect((await request(app, 'DELETE', CHANNEL, cookie)).status).toBe(200)
    expect((await request(app, 'DELETE', MCP, cookie)).status).toBe(200)
  }
  advance(599_999)
  const response = await request(app, 'PUT', CHANNEL, cookie, { url: WEBHOOK })
  expect(response.status).toBe(429)
  expect(await response.json()).toEqual({ error: 'Too many changes. Wait a few minutes and try again.' })
  const elsewhere = await app.fetch(
    new Request(`http://test${CHANNEL}`, {
      method: 'DELETE',
      headers: { cookie: await session(app), 'cf-connecting-ip': '198.51.100.7' }
    })
  )
  expect(elsewhere?.status).toBe(200)
  const forged = await app.fetch(
    new Request(`http://test${CHANNEL}`, {
      method: 'DELETE',
      headers: { cookie: await session(app), 'x-forwarded-for': '198.51.100.8' }
    })
  )
  expect(forged?.status).toBe(429)
  advance(1)
  expect((await request(app, 'PUT', CHANNEL, cookie, { url: WEBHOOK })).status).toBe(200)
})

test('ordinary reads share a five-second connection cache and writes refresh it immediately', async () => {
  const { app, connections, get, advance } = fixture()
  const cookie = await session(app)
  const read = async () => (await request(app, 'GET', CONNECTIONS, cookie)).json()
  expect(await read()).toEqual(OFF)
  await connections.put('channel', { secret: WEBHOOK, hint: 'ab12', profileId: null, updatedBy: 'manager' })
  advance(4_999)
  expect(await read()).toEqual(OFF)
  expect(get).toHaveBeenCalledTimes(2)
  advance(1)
  expect(await read()).toMatchObject({ channel: { status: 'on' } })
  expect(get).toHaveBeenCalledTimes(4)
  expect((await request(app, 'DELETE', CHANNEL, cookie)).status).toBe(200)
  expect(await read()).toEqual(OFF)
  expect(get).toHaveBeenCalledTimes(5)
})
