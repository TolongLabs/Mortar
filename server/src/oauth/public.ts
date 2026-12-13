import { createHash, randomBytes } from 'node:crypto'
import { oauthMetadataResponse } from '@modelcontextprotocol/server'
import type { OAuthStore } from '../../db/oauth'
import { error } from '../util'

export const scope = 'mortar:read'
export const secret = () => randomBytes(32).toString('base64url')
export const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const fail = (error: string, status = 400) => Response.json({ error }, { status })
const missing = () => error(404, 'not found')
export function publicOrigin(raw?: string) {
  if (!raw) return null
  if (/^https?:\/\/[^/\\\s]/i.test(raw) && URL.canParse(raw)) {
    const url = new URL(raw)
    if (
      !url.username &&
      !url.password &&
      (url.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(url.hostname))
    )
      return url.origin
  }
  throw new Error('Invalid MORTAR_PUBLIC_URL')
}

export async function capped(req: Request) {
  const reader = req.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let size = 0,
    text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > 16384) {
      void reader.cancel().catch(() => {})
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
}
export function object(text: string) {
  try {
    const value = JSON.parse(text)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
  } catch {
    return null
  }
  return null
}
export const media = (req: Request) => req.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
const loopback = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?=\/|\?|$)/i
function validRedirect(uri: unknown) {
  return (
    typeof uri === 'string' &&
    !/[#\\\s\p{Cc}]/u.test(uri) &&
    URL.canParse(uri) &&
    (loopback.test(uri) || /^https:\/\/[^/?@]+(?:[/?]|$)/i.test(uri))
  )
}
function matches(a: string, b: string) {
  const strip = (s: string) => s.replace(loopback, 'http://$1')
  return a === b || (loopback.test(a) && loopback.test(b) && strip(a) === strip(b))
}
async function register(store: OAuthStore, text: string) {
  const b = object(text)
  if (!b) return fail('invalid_client_metadata')
  const redirects = b.redirect_uris
  if (!Array.isArray(redirects) || !redirects.length || redirects.length > 5 || !redirects.every(validRedirect))
    return fail('invalid_redirect_uri')
  const grants = b.grant_types === undefined ? ['authorization_code', 'refresh_token'] : b.grant_types
  const types = b.response_types === undefined ? ['code'] : b.response_types
  if (
    (b.token_endpoint_auth_method !== undefined && b.token_endpoint_auth_method !== 'none') ||
    !Array.isArray(grants) ||
    !grants.includes('authorization_code') ||
    grants.some((g) => !['authorization_code', 'refresh_token'].includes(g)) ||
    !Array.isArray(types) ||
    types.length !== 1 ||
    types[0] !== 'code' ||
    (b.client_name !== undefined && typeof b.client_name !== 'string')
  )
    return fail('invalid_client_metadata')
  if (b.scope !== undefined && b.scope !== scope) return fail('invalid_scope')
  const name =
    Array.from(
      String(b.client_name ?? '')
        .replace(/[\p{Cc}\p{Cf}<>]/gu, '')
        .trim()
    )
      .slice(0, 80)
      .join('') || 'An AI app'
  const id = 'mcpc_' + secret()
  if (!(await store.register({ id, name, redirects, refresh: grants.includes('refresh_token') })))
    return fail('temporarily_unavailable', 429)
  return Response.json(
    {
      client_id: id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: redirects,
      grant_types: grants,
      response_types: types,
      token_endpoint_auth_method: 'none',
      scope
    },
    { status: 201 }
  )
}
export function callback(
  redirect: string,
  state: string | null,
  issuer: string,
  result: { code: string } | { error: string }
) {
  const url = new URL(redirect)
  for (const key of ['code', 'error', 'state', 'iss']) url.searchParams.delete(key)
  for (const [key, value] of Object.entries(result)) url.searchParams.set(key, value)
  if (state !== null) url.searchParams.set('state', state)
  url.searchParams.set('iss', issuer)
  return url.href
}
const redirectTo = (location: string) =>
  new Response(null, { status: 302, headers: { location, 'referrer-policy': 'no-referrer' } })
// Repeated parameters are refused, and so is NUL, which Postgres cannot store.
const malformed = (p: URLSearchParams) =>
  new Set(p.keys()).size !== Array.from(p).length || Array.from(p.values()).some((value) => value.includes('\0'))
async function authorize(store: OAuthStore, p: URLSearchParams, issuer: string, now: Date) {
  if ((p.get('client_id') ?? '').includes('\0')) return new Response('Invalid client or redirect URI', { status: 400 })
  const client = await store.client(p.get('client_id') ?? '')
  const redirect = p.get('redirect_uri') ?? ''
  if (
    !client ||
    p.getAll('client_id').length !== 1 ||
    p.getAll('redirect_uri').length !== 1 ||
    !validRedirect(redirect) ||
    !client.redirects.some((r) => matches(r, redirect))
  )
    return new Response('Invalid client or redirect URI', { status: 400, headers: { 'content-type': 'text/plain' } })
  const state = p.get('state')
  const reject = (error: string) => redirectTo(callback(redirect, state, issuer, { error }))
  if (malformed(p)) return reject('invalid_request')
  if (p.get('response_type') !== 'code') return reject('unsupported_response_type')
  const challenge = p.get('code_challenge') ?? ''
  if (p.get('code_challenge_method') !== 'S256' || !/^[-\w]{43}$/.test(challenge)) return reject('invalid_request')
  const resource = issuer + '/api/mcp'
  if (p.get('resource') !== resource) return reject('invalid_target')
  if ((p.get('scope') ?? scope) !== scope) return reject('invalid_scope')
  const id = secret()
  await store.save({
    id,
    clientId: client.id,
    redirect,
    state,
    scope,
    resource,
    challenge,
    expiresAt: new Date(now.getTime() + 600000).toISOString()
  })
  return redirectTo('/connect?request=' + id)
}
async function token(store: OAuthStore, p: URLSearchParams, resource: string) {
  if (malformed(p) || !p.get('grant_type')) return fail('invalid_request')
  const type = p.get('grant_type')
  if (type !== 'authorization_code' && type !== 'refresh_token') return fail('unsupported_grant_type')
  const client = await store.client(p.get('client_id') ?? '')
  if (!client || p.has('client_secret')) return fail('invalid_client')
  if ((p.get('scope') ?? scope) !== scope) return fail('invalid_scope')
  const isCode = type === 'authorization_code'
  const value = p.get(isCode ? 'code' : 'refresh_token')
  const verifier = p.get('code_verifier') ?? '',
    redirect = p.get('redirect_uri') ?? ''
  if (!value || (isCode && (!verifier || !redirect || !p.has('resource')))) return fail('invalid_request')
  if ((p.get('resource') ?? resource) !== resource || (isCode ? !/^[\w.~-]{43,128}$/.test(verifier) : !client.refresh))
    return fail('invalid_grant')
  const access = 'mat_' + secret(),
    refresh = 'mrt_' + secret()
  const ok = await store.exchange({
    hash: hash(value),
    clientId: client.id,
    resource,
    code: isCode ? { redirect, challenge: createHash('sha256').update(verifier).digest('base64url') } : undefined,
    access: hash(access),
    refresh: client.refresh ? hash(refresh) : undefined
  })
  if (!ok) return fail('invalid_grant')
  return Response.json({
    access_token: access,
    token_type: 'Bearer',
    expires_in: 3600,
    refresh_token: client.refresh ? refresh : undefined,
    scope
  })
}

function limit(max: number, period: number) {
  const entries = new Map<string, number[]>()
  return (key: string) => {
    const now = performance.now()
    const hits = (entries.get(key) ?? []).filter((t) => t > now - period)
    if (hits.length >= max) return true
    hits.push(now)
    entries.delete(key)
    entries.set(key, hits)
    if (entries.size > 5000) entries.delete(entries.keys().next().value!)
    return false
  }
}
export function publicRoutes(store: OAuthStore | undefined, issuer: string | null, now: () => Date) {
  const registration = limit(10, 3600000),
    ipLimit = limit(60, 60000),
    authorizeLimit = limit(60, 60000),
    clientLimit = limit(60, 60000)
  return async (req: Request, url: URL) => {
    if (!issuer || !store || !(await store.enabled())) return missing()
    const resource = issuer + '/api/mcp'
    const path = url.pathname
    if (path.startsWith('/.well-known/')) {
      const root = '/.well-known/oauth-protected-resource'
      const res = oauthMetadataResponse(
        path === root ? new Request(issuer + root + '/api/mcp', { method: req.method }) : req,
        {
          resourceServerUrl: new URL(resource),
          resourceName: 'Mortar',
          scopesSupported: [scope],
          oauthMetadata: {
            issuer,
            authorization_endpoint: issuer + '/oauth/authorize',
            registration_endpoint: issuer + '/oauth/register',
            token_endpoint: issuer + '/oauth/token',
            revocation_endpoint: issuer + '/oauth/revoke',
            response_types_supported: ['code'],
            grant_types_supported: ['authorization_code', 'refresh_token'],
            code_challenge_methods_supported: ['S256'],
            scopes_supported: [scope],
            token_endpoint_auth_methods_supported: ['none']
          }
        }
      )
      if (res?.status === 200 && req.method === 'GET' && path.startsWith(root))
        return Response.json(
          { ...((await res.json()) as object), bearer_methods_supported: ['header'] },
          { headers: res.headers }
        )
      return res ?? missing()
    }
    const ip = req.headers.get('cf-connecting-ip')?.trim() || 'local'
    if (path === '/oauth/authorize' && req.method === 'GET') {
      // Each valid call stores a row, so it is limited like the token endpoint.
      if (authorizeLimit(ip)) return fail('temporarily_unavailable', 429)
      return authorize(store, url.searchParams, issuer, now())
    }
    if (req.method !== 'POST' || !['/oauth/register', '/oauth/token', '/oauth/revoke'].includes(path)) return missing()
    const registering = path === '/oauth/register'
    if (registering ? registration(ip) : ipLimit(ip)) return fail('temporarily_unavailable', 429)
    const text = await capped(req)
    if (path === '/oauth/revoke') {
      const value = new URLSearchParams(text ?? '').get('token')
      if (value) await store.revoke(hash(value))
      return new Response(null)
    }
    if (text === null) return fail('invalid_request', 413)
    if (media(req) !== (registering ? 'application/json' : 'application/x-www-form-urlencoded'))
      return fail('invalid_request')
    if (registering) return register(store, text)
    const p = new URLSearchParams(text)
    if (clientLimit(hash(p.get('client_id') ?? ''))) return fail('temporarily_unavailable', 429)
    return token(store, p, resource)
  }
}
