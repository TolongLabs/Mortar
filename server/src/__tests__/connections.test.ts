import { expect, mock, spyOn, test } from 'bun:test'
import { createHash, createHmac } from 'node:crypto'
import { profileFor, type Snapshot } from '@mortar/core'
import type { ConnectionKind, ConnectionRow, ConnectionStore } from '../../db/connections'
import { createApp, type App, type AppOptions } from '../app'
import { TOOL_DECLARATIONS } from '../assistant/tools'

const CONNECTIONS = '/api/connections'
const CHANNEL = `${CONNECTIONS}/channel`
const MCP = `${CONNECTIONS}/mcp`
const SLACK = `${CONNECTIONS}/slack`
const SLACK_INPUT = {
  signingSecret: 'a'.repeat(32),
  botToken: 'xoxb-test-bot-token-ab12'
}
const SUMMARY = '/api/admin/summary/send'
const WEBHOOK = 'https://hooks.slack.com/services/T000/B000/private-channel-ab12'
const OFF_CHANNEL = { status: 'off', source: null, hint: null, updatedAt: null, lastTest: null }
const OFF_MCP = {
  signIn: { status: 'off', available: false, url: null },
  status: 'off',
  source: null,
  profileId: null,
  keyHint: null,
  updatedAt: null
}
const OFF_SLACK = {
  status: 'off',
  source: null,
  profileId: null,
  tokenHint: null,
  updatedAt: null,
  requestUrl: 'http://test/api/slack/events'
}
const OFF = { channel: OFF_CHANNEL, mcp: OFF_MCP, slack: OFF_SLACK }
const SLACK_CHANGES = [
  ['PUT', SLACK],
  ['DELETE', SLACK]
] as const
const SLACK_ROUTES = [...SLACK_CHANGES, ['POST', `${SLACK}/test`]] as const
const CHANGES_AND_TESTS = [
  ['PUT', CHANNEL],
  ['DELETE', CHANNEL],
  ['POST', `${CHANNEL}/test`],
  ['POST', MCP],
  ['DELETE', MCP],
  ['POST', `${MCP}/test`],
  ['PUT', `${SLACK}/links`],
  ...SLACK_ROUTES
] as const

function fixture(
  options: Partial<Omit<AppOptions, 'db' | 'jev' | 'now'>> = {},
  slackLinks?: AppOptions['db']['slackLinks']
) {
  const rows = new Map<ConnectionKind, ConnectionRow>()
  let time = Date.parse('2026-12-12T00:00:00Z')
  const now = () => new Date(time)
  const get = mock(async (kind: ConnectionKind) => rows.get(kind) ?? null)
  const connections: ConnectionStore = {
    get,
    async put(kind, input) {
      const action = kind !== 'mcp' ? 'saved' : rows.has(kind) ? 'key_replaced' : 'key_created'
      const row = { ...input, updatedAt: now().toISOString() }
      rows.set(kind, row)
      return { row, action }
    },
    async clear(kind) {
      rows.delete(kind)
    }
  }
  const db = {
    slackLinks,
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
      signIn: OFF_MCP.signIn,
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
    slack: SLACK_INPUT,
    channelWebhookUrl: envWebhook,
    channelFetch,
    slackFetch: async () => Response.json({ ok: true, team: 'Test Team', user: 'mortar' })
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
    mcp: { ...OFF_MCP, status: 'on', source: 'env', profileId: 'legal-admin' },
    slack: { ...OFF_SLACK, status: 'on', source: 'env' }
  })
  for (const [method, path] of [
    ['POST', MCP],
    ['DELETE', MCP],
    ['PUT', CHANNEL],
    ['DELETE', CHANNEL],
    ...SLACK_CHANGES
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
  expect(await (await call('POST', `${SLACK}/test`)).json()).toEqual({ ok: true, team: 'Test Team', bot: 'mortar' })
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
  expect(get).toHaveBeenCalledTimes(3)
  advance(1)
  expect(await read()).toMatchObject({ channel: { status: 'on' } })
  expect(get).toHaveBeenCalledTimes(6)
  expect((await request(app, 'DELETE', CHANNEL, cookie)).status).toBe(200)
  expect(await read()).toEqual(OFF)
  expect(get).toHaveBeenCalledTimes(7)
})

test('Slack validates both credentials before saving', async () => {
  const { app, rows } = fixture()
  const cookie = await session(app)
  for (const [field, values, message] of [
    [
      'botToken',
      [`xoxp-${'x'.repeat(16)}`, 'xoxb-123456789', `xoxb-${'a'.repeat(201)}`, `xoxb-${'x'.repeat(8)}_${'x'.repeat(8)}`],
      'Paste the bot token that starts with xoxb-'
    ],
    [
      'signingSecret',
      ['a'.repeat(31), 'a'.repeat(33), 'A'.repeat(32), 'g'.repeat(32)],
      'Paste the signing secret from Basic Information'
    ]
  ] as const) {
    for (const value of values) {
      const response = await request(app, 'PUT', SLACK, cookie, { ...SLACK_INPUT, [field]: value })
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: message })
    }
  }
  expect(rows.has('slack')).toBe(false)
})

test('Slack ignores legacy profile IDs for status and signed mentions', async () => {
  for (const profileId of ['legal-admin', 'nobody', null]) {
    const slackAnswerAs = mock<NonNullable<AppOptions['slackAnswerAs']>>(async () => ({ answer: 'Test answer' }))
    const { app, connections, now } = fixture({ slackAnswerAs, slackFetch: async () => Response.json({ ok: true }) })
    await connections.put('slack', {
      secret: JSON.stringify(SLACK_INPUT),
      hint: 'ab12',
      profileId,
      updatedBy: 'manager'
    })
    const status = await request(app, 'GET', CONNECTIONS, await session(app))
    expect(await status.json()).toMatchObject({ slack: { status: 'on', profileId: null } })
    const body = JSON.stringify({
      type: 'event_callback',
      team_id: 'T1',
      event_id: 'Ev1',
      event: { type: 'app_mention', user: 'U1', text: 'Which bookings?', channel: 'C1', ts: '12.34' }
    })
    const timestamp = String(now().getTime() / 1000)
    const signature = createHmac('sha256', SLACK_INPUT.signingSecret).update(`v0:${timestamp}:${body}`).digest('hex')
    const response = await app.fetch(
      new Request(OFF_SLACK.requestUrl, {
        method: 'POST',
        body,
        headers: { 'x-slack-request-timestamp': timestamp, 'x-slack-signature': `v0=${signature}` }
      })
    )
    expect(response?.status).toBe(200)
    expect(slackAnswerAs.mock.calls).toEqual([
      [{ ...profileFor('manager')!, name: 'Mortar' }, 'Which bookings?', 'slack:T1']
    ])
  }
})

test('Manager can connect, test and disconnect Slack without disclosing either credential', async () => {
  const { botToken, signingSecret } = SLACK_INPUT
  const log = spyOn(console, 'log').mockImplementation(() => undefined)
  const err = spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    const slackFetch = mock<NonNullable<AppOptions['slackFetch']>>(async () =>
      Response.json({ ok: true, team: 'Test team', user: 'test-bot', user_id: 'UBOT' })
    )
    const { app, rows, now } = fixture({ slackFetch })
    const cookie = await session(app)
    const sales = await session(app, 'sales-nurul-aina')
    const testBot = async () => {
      const response = await request(app, 'POST', `${SLACK}/test`, cookie)
      expect(response.status).toBe(200)
      return response.json()
    }
    const health = async () => (await request(app, 'GET', '/api/health')).json()
    const offHealth = (await health()) as Record<string, unknown>
    expect(offHealth).toMatchObject({ slackAssistant: false })
    expect((await request(app, 'POST', `${SLACK}/test`, cookie)).status).toBe(404)
    const saved = await request(app, 'PUT', SLACK, cookie, SLACK_INPUT)
    expect(saved.status).toBe(200)
    const status = {
      ...OFF_SLACK,
      status: 'on',
      source: 'settings',
      tokenHint: '...ab12',
      updatedAt: now().toISOString()
    }
    expect(await saved.json()).toEqual(status)
    expect(rows.get('slack')).toEqual({
      secret: JSON.stringify({ signingSecret, botToken }),
      hint: 'ab12',
      profileId: null,
      updatedBy: 'manager',
      updatedAt: status.updatedAt
    })
    const listed = await (await request(app, 'GET', CONNECTIONS, sales)).json()
    expect(listed).toEqual({ ...OFF, slack: status })
    expect(await health()).toEqual({ ...offHealth, slackAssistant: true })
    const body = JSON.stringify({ type: 'url_verification', challenge: 'check' })
    const timestamp = String(now().getTime() / 1000)
    const signature = createHmac('sha256', signingSecret).update(`v0:${timestamp}:${body}`).digest('hex')
    const verify = () =>
      app.fetch(
        new Request(status.requestUrl, {
          method: 'POST',
          body,
          headers: {
            'x-slack-request-timestamp': timestamp,
            'x-slack-signature': `v0=${signature}`
          }
        })
      )
    expect(await (await verify())?.json()).toEqual({ challenge: 'check' })
    expect(await testBot()).toEqual({ ok: true, team: 'Test team', bot: 'test-bot' })
    const [url, init] = slackFetch.mock.calls[0]!
    expect(url).toBe('https://slack.com/api/auth.test')
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('authorization')).toBe(`Bearer ${botToken}`)
    for (const error of ['invalid_auth', 'not_authed', 'account_inactive', 'other']) {
      slackFetch.mockResolvedValueOnce(Response.json({ ok: false, error }))
      expect(await testBot()).toEqual({
        ok: false,
        message: error === 'other' ? 'Slack refused the test.' : 'Slack did not accept the bot token.'
      })
    }
    slackFetch.mockRejectedValueOnce(new Error(`${botToken} ${signingSecret}`))
    expect(await testBot()).toEqual({ ok: false, message: 'Could not reach Slack. Try again.' })
    const cleared = await request(app, 'DELETE', SLACK, cookie)
    expect(cleared.status).toBe(200)
    expect(await cleared.json()).toEqual(OFF_SLACK)
    expect(rows.has('slack')).toBe(false)
    expect((await verify())?.status).toBe(404)
    expect(await health()).toEqual(offHealth)
    const output = Bun.inspect([listed, log.mock.calls, err.mock.calls], { depth: 10 })
    expect(output).not.toContain(signingSecret)
    expect(output).not.toContain(botToken)
  } finally {
    log.mockRestore()
    err.mockRestore()
  }
})

test('partial Slack environment settings keep saved credentials inactive and block all changes', async () => {
  const { app, connections } = fixture({ slackEnvSet: true })
  await connections.put('slack', {
    secret: JSON.stringify(SLACK_INPUT),
    hint: 'ab12',
    profileId: 'manager',
    updatedBy: 'manager'
  })
  const cookie = await session(app)
  expect(await (await request(app, 'GET', CONNECTIONS, cookie)).json()).toEqual({
    ...OFF,
    slack: { ...OFF.slack, source: 'env' }
  })
  expect((await request(app, 'POST', `${SLACK}/test`, cookie)).status).toBe(404)
  for (const [method, path] of SLACK_CHANGES) {
    const response = await request(app, method, path, cookie)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'set by the server environment' })
  }
  expect((await request(app, 'POST', '/api/slack/events')).status).toBe(404)
  expect(await (await request(app, 'GET', '/api/health')).json()).toMatchObject({ slackAssistant: false })
})

test('Managers can link and unlink Slack members even with server credentials, and only Managers see links', async () => {
  const links: Record<string, string> = {}
  const { app } = fixture(
    { slack: SLACK_INPUT },
    {
      list: async () => links,
      requester: async () => undefined,
      async set(member, profile) {
        if (profile === null) delete links[member]
        else links[member] = profile
      }
    }
  )
  const manager = await session(app)
  const staff = await session(app, 'sales-nurul-aina')
  const link = (profileId: string | null) =>
    request(app, 'PUT', SLACK + '/links', manager, { memberId: 'U1', profileId })
  expect((await link('unknown')).status).toBe(400)
  expect(await (await link('sales-nurul-aina')).json()).toEqual({ U1: 'sales-nurul-aina' })
  expect(await (await request(app, 'GET', CONNECTIONS, manager)).json()).toMatchObject({
    links: { U1: 'sales-nurul-aina' }
  })
  expect(await (await request(app, 'GET', CONNECTIONS, staff)).json()).not.toHaveProperty('links')
  expect(await (await link(null)).json()).toEqual({})
})
