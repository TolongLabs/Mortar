import { test, expect, spyOn } from 'bun:test'
import { createHash } from 'node:crypto'
import type { Client, OAuthStore, Pending } from '../../db/oauth'
import { createApp, type AppOptions } from '../app'
import { hash, publicOrigin } from '../oauth/public'

const issuer = 'https://mortar.test',
  resource = issuer + '/api/mcp',
  redirect_uri = 'http://localhost:5000/cb?x=1'
const verifier = 'z'.repeat(43),
  challenge = createHash('sha256').update(verifier).digest('base64url')
const sales = 'sales-nurul-aina'
const toggle = '/api/connections/mcp/sign-in',
  apps = '/api/oauth/apps'
function memory() {
  let on = true,
    now = Date.now(),
    expires = 0,
    client: Client | null = null,
    pending: Pending | null = null
  let profileId = '',
    code = '',
    refresh = '',
    access = '',
    revoked = false
  const used = new Set<string>()
  const store: OAuthStore = {
    enabled: async () => on,
    switch: async (v) => {
      on = v
    },
    register: async (c) => {
      client = c
      return true
    },
    client: async (id) => (client?.id === id ? client : null),
    save: async (p) => {
      pending = p
    },
    pending: async (id) => (pending?.id === id && Date.parse(pending.expiresAt) > now ? pending : null),
    decide: async (id, owner, digest) => {
      if (pending?.id !== id) return false
      pending = null
      profileId = owner
      code = digest ?? ''
      expires = now + 60000
      return true
    },
    exchange: async (x) => {
      if (used.has(x.hash)) revoked = true
      if (
        revoked ||
        x.hash !== (x.code ? code : refresh) ||
        x.clientId !== client?.id ||
        (x.code && (x.code.challenge !== challenge || x.code.redirect !== redirect_uri || now >= expires))
      )
        return false
      used.add(x.hash)
      access = x.access
      refresh = x.refresh ?? ''
      return true
    },
    verify: async (digest) =>
      digest === access && !revoked
        ? {
            profileId,
            id: 'g',
            resource,
            scope: 'mortar:read',
            clientId: client!.id,
            expiresAt: Date.now() / 1000 + 3600
          }
        : null,
    touch: async () => {},
    revoke: async (digest) => {
      if ([access, refresh].includes(digest)) revoked = true
    },
    apps: async (owner) =>
      revoked || !code || (owner && owner !== profileId)
        ? []
        : [{ id: 'g', clientName: client!.name, profileId, connectedAt: new Date(now), lastUsedAt: null }],
    remove: async (id, owner) => {
      if (id !== 'g' || (owner && owner !== profileId)) return false
      revoked = true
      return true
    }
  }
  return {
    store,
    advance: (ms: number) => {
      now += ms
    },
    digests: () => [code, access, refresh]
  }
}
function setup(origin: string | null = issuer) {
  const mem = memory()
  const app = createApp({
    db: {
      oauth: mem.store,
      sessionSecret: async () => 'synthetic',
      ping: async () => {},
      jevAnswerCount: async () => 0
    } as unknown as AppOptions['db'],
    jev: {} as AppOptions['jev'],
    issuer: origin
  })
  const send = async (path: string, method = 'GET', body?: string, headers: Record<string, string> = {}) =>
    (await app.fetch(
      new Request('https://untrusted.test' + path, {
        method,
        body,
        headers: { 'x-forwarded-host': 'wrong.test', ...headers }
      })
    ))!
  const post = (path: string, data: unknown, headers: Record<string, string> = {}) =>
    send(path, 'POST', JSON.stringify(data), { 'content-type': 'application/json', ...headers })
  const login = async (profileId: string) =>
    (await post('/api/session', { profileId })).headers.get('set-cookie')!.split(';')[0]
  const register = (data: object = {}, headers: Record<string, string> = {}) =>
    post('/oauth/register', { redirect_uris: ['http://localhost:3000/cb?x=1'], ...data }, headers)
  const form = (data: Record<string, string>, path = '/oauth/token', headers: Record<string, string> = {}) =>
    send(path, 'POST', new URLSearchParams(data).toString(), {
      'content-type': 'application/x-www-form-urlencoded',
      ...headers
    })
  return { ...mem, send, post, login, register, form }
}
async function flow() {
  const api = setup()
  const { client_id } = (await (await api.register()).json()) as { client_id: string }
  const cookie = await api.login(sales)
  const params = {
    client_id,
    redirect_uri,
    resource,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'a&b'
  }
  const authorize = (changes: Record<string, string> = {}) =>
    api.send('/oauth/authorize?' + new URLSearchParams({ ...params, ...changes }))
  const location = (await authorize()).headers.get('location')!
  expect(location).toMatch(/^\/connect\?request=[\w-]{43}$/)
  const path = '/api/oauth/requests/' + location.split('=')[1]
  const decide = (decision = 'allow', origin = issuer) =>
    api.post(path + '/decision', { decision, profileId: 'manager' }, { cookie, origin })
  const exchange = (code: string, changes: Record<string, string> = {}) =>
    api.form({
      client_id,
      resource,
      redirect_uri,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      ...changes
    })
  const rotate = (refresh_token: string, changes: Record<string, string> = {}) =>
    api.form({ client_id, refresh_token, grant_type: 'refresh_token', ...changes })
  const mcp = (token: string) =>
    api.post(
      '/api/mcp',
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      {
        authorization: 'Bearer ' + token,
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-06-18'
      }
    )
  return { ...api, params, authorize, decide, exchange, rotate, mcp, path, cookie }
}
async function readCode(res: Response) {
  const url = new URL(((await res.json()) as { redirectTo: string }).redirectTo)
  expect(url.searchParams.get('state')).toBe('a&b')
  expect(url.searchParams.get('iss')).toBe(issuer)
  return url.searchParams.get('code')!
}
type Tokens = { access_token: string; refresh_token: string }

test('origin, discovery, Manager switch and challenge', async () => {
  for (const raw of ['http://host', 'ftp://localhost', 'bad', 'https://a@b']) expect(() => publicOrigin(raw)).toThrow()
  for (const raw of [issuer, 'http://localhost:3000', 'http://127.0.0.1']) expect(publicOrigin(raw + '/path')).toBe(raw)
  const off = setup(null)
  expect((await off.post(toggle, {}, { cookie: await off.login('manager') })).status).toBe(409)
  const api = setup(),
    cookie = await api.login('manager')
  const well = '/.well-known/oauth-protected-resource'
  expect((await off.send(well)).status).toBe(404)
  for (const path of [well, well + '/api/mcp']) {
    expect(await (await api.send(path)).json()).toEqual({
      resource,
      resource_name: 'Mortar',
      scopes_supported: ['mortar:read'],
      authorization_servers: [issuer],
      bearer_methods_supported: ['header']
    })
  }
  const doc = await (await api.send('/.well-known/oauth-authorization-server')).json()
  expect(doc).toMatchObject({
    issuer,
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    registration_endpoint: issuer + '/oauth/register',
    revocation_endpoint: issuer + '/oauth/revoke',
    token_endpoint: issuer + '/oauth/token',
    authorization_endpoint: issuer + '/oauth/authorize'
  })
  expect(doc).not.toHaveProperty('client_id_metadata_document_supported')
  expect((await api.send('/api/mcp')).headers.get('www-authenticate')).toBe(
    `Bearer resource_metadata="${issuer}${well}/api/mcp", scope="mortar:read"`
  )
  expect((await api.post(toggle, {}, { cookie: await api.login(sales), origin: issuer })).status).toBe(403)
  expect(await (await api.send(toggle, 'DELETE', undefined, { cookie, origin: issuer })).json()).toMatchObject({
    signIn: { available: true, url: resource, status: 'off' }
  })
  expect((await api.send(well)).status).toBe(404)
  expect((await api.send('/api/mcp')).status).toBe(404)
  for (const origin of ['https://other.example', ''])
    expect((await api.post(toggle, {}, { cookie, origin })).status).toBe(403)
  await api.post(toggle, {}, { cookie, origin: issuer })
  expect(await (await api.send('/api/health')).json()).toMatchObject({ mcpSignIn: true })
})
test('registration constraints, bounded bodies and edge limits', async () => {
  for (const redirect_uris of [
    [],
    Array(6).fill(issuer),
    ...[
      'http://host',
      'custom://x',
      'javascript:alert(1)',
      'https://a@b',
      'https://a#',
      'http://localhost.evil',
      'http://[::2]',
      'https://a\\@evil'
    ].map((x) => [x])
  ]) {
    expect(await (await setup().register({ redirect_uris })).json()).toEqual({ error: 'invalid_redirect_uri' })
  }
  for (const data of [
    { token_endpoint_auth_method: 'basic' },
    { grant_types: ['password'] },
    { response_types: ['token'] }
  ]) {
    expect((await setup().register(data)).status).toBe(400)
  }
  const api = setup()
  const res = await api.register({
    client_name: ' \u202e\u0001' + 'x'.repeat(100),
    redirect_uris: ['http://[::1]:9000', 'http://127.0.0.1', issuer]
  })
  expect(res.status).toBe(201)
  expect(await res.json()).toMatchObject({
    client_name: 'x'.repeat(80),
    client_id: expect.stringMatching(/^mcpc_/),
    token_endpoint_auth_method: 'none'
  })
  expect((await api.register({ client_name: 'é'.repeat(9000) })).status).toBe(413)
  expect((await api.form({ code: 'a'.repeat(17000) })).status).toBe(413)
  for (let i = 0; i < 9; i++)
    expect((await api.register({}, { 'x-forwarded-for': String(i) })).status).toBe(i === 8 ? 429 : 201)
  for (let i = 0; i < 60; i++)
    expect((await api.form({ client_id: String(i) }, '/oauth/token', { 'x-forwarded-for': String(i) })).status).toBe(
      i === 59 ? 429 : 400
    )
})
test('authorization only redirects after client and exact callback validation', async () => {
  const api = await flow()
  for (const change of Array.of<Record<string, string>>(
    { client_id: '<script>' },
    { redirect_uri: 'http://localhost/other' },
    { redirect_uri: 'http://localhost/cb?x=2' }
  )) {
    const res = await api.authorize({ ...change, response_type: 'bad' })
    expect(res.status).toBe(400)
    expect(res.headers.has('location')).toBeFalse()
    expect(await res.text()).not.toContain('<script>')
  }
  for (const [key, value, reason] of [
    ['response_type', 'bad', 'unsupported_response_type'],
    ['code_challenge_method', 'plain', 'invalid_request'],
    ['code_challenge', '', 'invalid_request'],
    ['resource', '', 'invalid_target'],
    ['resource', issuer, 'invalid_target'],
    ['scope', 'write', 'invalid_scope']
  ]) {
    const res = await api.authorize({ [key]: value })
    expect(new URL(res.headers.get('location')!).searchParams.get('error')).toBe(reason)
  }
})
test('consent checks session, origin, JSON, expiry and single use', async () => {
  const api = await flow(),
    { path, cookie } = api
  expect((await api.send(path)).status).toBe(401)
  expect(await (await api.send(path, 'GET', undefined, { cookie })).json()).toMatchObject({
    clientName: 'An AI app',
    redirectHost: 'localhost:5000',
    profile: { id: sales }
  })
  expect((await api.decide('allow', 'https://other')).status).toBe(403)
  expect((await api.send(path + '/decision', 'POST', '{}', { cookie, origin: issuer })).status).toBe(415)
  expect((await api.decide('other')).status).toBe(400)
  expect(await (await api.decide('deny')).text()).toContain('access_denied')
  expect((await api.decide()).status).toBe(404)
  const expired = await flow()
  expired.advance(601000)
  expect((await expired.decide()).status).toBe(404)
})
test('code bindings, rotation, reuse and secret handling', async () => {
  const api = await flow()
  const spies = [spyOn(console, 'log'), spyOn(console, 'warn'), spyOn(console, 'error')]
  try {
    const [first, second] = await Promise.all([api.decide(), api.decide()])
    expect([first.status, second.status].sort()).toEqual([200, 404])
    const code = await readCode(first.ok ? first : second)
    expect(code).toMatch(/^[\w-]{43}$/)
    for (const change of Array.of<Record<string, string>>(
      { code_verifier: 'b'.repeat(43) },
      { redirect_uri: issuer },
      { resource: '' },
      { client_id: 'wrong' }
    )) {
      const res = await api.exchange(code, change)
      expect(res.status).toBe(400)
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(await res.text()).not.toContain(code)
    }
    const pair = (await (await api.exchange(code)).json()) as Tokens
    expect(pair.access_token).toMatch(/^mat_[\w-]{43}$/)
    expect(pair.refresh_token).toMatch(/^mrt_[\w-]{43}$/)
    expect(api.digests()).toEqual([code, pair.access_token, pair.refresh_token].map(hash))
    expect((await api.rotate(pair.refresh_token, { resource: issuer })).status).toBe(400)
    const next = (await (await api.rotate(pair.refresh_token)).json()) as Tokens
    expect(next.refresh_token).not.toBe(pair.refresh_token)
    expect(await (await api.rotate(pair.refresh_token)).json()).toEqual({ error: 'invalid_grant' })
    expect((await api.mcp(next.access_token)).status).toBe(401)
    const output = JSON.stringify(spies.map((s) => s.mock.calls)) + (await (await api.send('/api/health')).text())
    for (const value of [code, ...Object.values(pair), ...Object.values(next)].filter(
      (v) => typeof v === 'string' && v.length >= 43
    ))
      expect(output).not.toContain(value)
  } finally {
    for (const spy of spies) spy.mockRestore()
  }
})
test('expired and replayed code, grant ownership, switch and revocation', async () => {
  const expired = await flow(),
    old = await readCode(await expired.decide())
  expired.advance(61000)
  expect((await expired.exchange(old)).status).toBe(400)
  for (const mode of ['code', 'revoke', 'delete']) {
    const api = await flow(),
      code = await readCode(await api.decide())
    const pair = (await (await api.exchange(code)).json()) as Tokens
    const manager = await api.login('manager'),
      other = await api.login('legal-admin')
    for (const cookie of [manager, api.cookie])
      expect(await (await api.send(apps, 'GET', undefined, { cookie })).json()).toMatchObject({
        apps: [{ profileId: sales }]
      })
    expect(await (await api.send(apps, 'GET', undefined, { cookie: other })).json()).toEqual({ apps: [] })
    expect((await api.send(apps + '/g', 'DELETE', undefined, { cookie: other })).status).toBe(404)
    await api.send(toggle, 'DELETE', undefined, { cookie: manager, origin: issuer })
    expect((await api.mcp(pair.access_token)).status).toBe(401)
    await api.post(toggle, {}, { cookie: manager, origin: issuer })
    const restored = await api.mcp(pair.access_token)
    expect(restored.status).toBe(200)
    expect(await restored.text()).toContain('find_bookings')
    if (mode === 'code') expect((await api.exchange(code)).status).toBe(400)
    if (mode === 'revoke')
      for (const token of ['unknown', pair.access_token])
        expect((await api.form({ token }, '/oauth/revoke')).status).toBe(200)
    if (mode === 'delete')
      expect((await api.send(apps + '/g', 'DELETE', undefined, { cookie: api.cookie })).status).toBe(200)
    expect((await api.mcp(pair.access_token)).status).toBe(401)
  }
})

test('resource is mandatory for authorization and code exchange, with a per-client limit across IPs', async () => {
  const api = await flow()
  const params = new URLSearchParams(api.params)
  params.delete('resource')
  const res = await api.send('/oauth/authorize?' + params)
  expect(new URL(res.headers.get('location')!).searchParams.get('error')).toBe('invalid_target')
  const code = await readCode(await api.decide())
  const body = {
    client_id: api.params.client_id,
    code,
    code_verifier: verifier,
    grant_type: 'authorization_code',
    redirect_uri
  }
  expect(await (await api.form(body)).json()).toEqual({ error: 'invalid_request' })
  for (let i = 1; i <= 60; i++) {
    const response = await api.form(body, '/oauth/token', { 'cf-connecting-ip': '192.0.2.' + i })
    expect(response.status).toBe(i === 60 ? 429 : 400)
  }
})

test('the authorize endpoint is limited per edge address', async () => {
  const api = await flow()
  const statuses: number[] = []
  for (let i = 0; i < 61; i += 1) statuses.push((await api.authorize()).status)
  // `flow()` already made one of the 60 calls this minute allows.
  expect(statuses.filter((status) => status === 302)).toHaveLength(59)
  expect(statuses[statuses.length - 1]).toBe(429)
})

test('a NUL byte is a bad request, never a database error', async () => {
  const api = await flow()
  expect((await api.authorize({ client_id: '\0' })).status).toBe(400)
  const res = await api.authorize({ state: 'a\0b' })
  expect(res.headers.get('location')).toContain('error=invalid_request')
})
