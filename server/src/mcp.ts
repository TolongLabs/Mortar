/**
 * `/api/mcp`: the second way into Mortar, for an agent client that speaks the
 * Model Context Protocol. It serves read-only tools and nothing else, so an
 * agent can write nothing. `accessFor` in `agent-keys.ts` says which tools
 * each credential gets: the assistant's for a staff credential, a shorter list
 * for the two agent keys.
 *
 * Static keys and OAuth access tokens are both resolved on each request.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { hash, scope } from './oauth/public'
import {
  requireBearerAuth,
  OAuthError,
  OAuthErrorCode,
  createMcpHandler,
  fromJsonSchema,
  McpServer
} from '@modelcontextprotocol/server'
import { profileFor, type StaffProfile } from '@mortar/core'
import type { Database } from '../db/index'
import { accessFor, runFor, type AgentKey, type Credential } from './agent-keys'
import { clientIp, RateLimiter } from './assistant/guardrails'
import type { ToolInput } from './assistant/tools'
import { error } from './util'

/** The shortest token the server accepts: anything shorter stops the boot. */
export const MIN_MCP_TOKEN_CHARS = 32
/** Tool arguments are a few short fields; nothing near this is legitimate. */
export const MAX_MCP_BODY_BYTES = 64 * 1024
/** All requests from one address share this limit before authentication. */
const MCP_REQUESTS_PER_MINUTE = 60
/** The address comes from a header a client can set, so the map has a ceiling; the oldest address goes first. */
export const MAX_MCP_TRACKED_IPS = 5_000
const MINUTE_MS = 60_000

export interface McpOptions {
  /** From `MORTAR_MCP_TOKEN`. */
  token: string
  /** From `MORTAR_MCP_PROFILE`: the one profile every call runs as. */
  profile: StaffProfile
}

export const digestMcpToken = (value: string) => createHash('sha256').update(value).digest()

/**
 * Compare fixed-length digests so a guess's length and content do not affect
 * the comparison time.
 */
export function hasToken(req: Request, tokenDigest: Buffer): boolean {
  const header = req.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(header)
  if (!match) return false
  return timingSafeEqual(digestMcpToken(match[1]!.trim()), tokenDigest)
}

/** An `Origin` header's host, or `null` for the opaque `null` origin and anything unparseable. */
function originHost(origin: string): string | null {
  return URL.canParse(origin) ? new URL(origin).host : null
}

/**
 * `MORTAR_MCP_TOKEN` and `MORTAR_MCP_PROFILE` as read at boot. No token means
 * no endpoint. The profile defaults to the Manager only on a demo host (demo
 * actions on); a host with demo actions off must name one, or the endpoint
 * stays off. A short token or an unknown profile stops the server: a typo must
 * not quietly open the door wider or shut it without saying so.
 */
export function readMcpOptions(
  raw: { token: string | undefined; profile: string | undefined },
  resetEnabled: boolean,
  profileFor: (id: string) => StaffProfile | null
): McpOptions | null {
  if (!raw.token) return null
  if (raw.token.length < MIN_MCP_TOKEN_CHARS) {
    throw new Error(`MORTAR_MCP_TOKEN must be at least ${MIN_MCP_TOKEN_CHARS} characters`)
  }
  const profileId = raw.profile || (resetEnabled ? 'manager' : null)
  if (!profileId) return null
  const profile = profileFor(profileId)
  if (!profile) throw new Error('MORTAR_MCP_PROFILE is not a known profile id')
  return { token: raw.token, profile }
}

/** The tools, registered once per request on a fresh server, as the handler expects. */
function serverFor(credential: Credential, db: Database): McpServer {
  const server = new McpServer({ name: 'mortar', version: '1.0.0' })
  const access = accessFor(credential)
  // A tool that is not registered here cannot be called by name either.
  for (const declaration of access.tools) {
    server.registerTool(
      declaration.name,
      {
        description: declaration.description,
        inputSchema: fromJsonSchema<ToolInput>(declaration.parameters as Parameters<typeof fromJsonSchema>[0]),
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
      },
      async (args) => {
        try {
          const text = await runFor(access, declaration.name, (args ?? {}) as ToolInput, db)
          return { content: [{ type: 'text', text }] }
        } catch (e) {
          // The SDK would hand the raw message (a Postgres error, say) to the
          // agent. Log it here and answer with nothing an agent can read into.
          console.error('mcp tool:', e instanceof Error ? e.message : String(e))
          return { isError: true, content: [{ type: 'text', text: 'internal error' }] }
        }
      }
    )
  }
  return server
}

/** Count tool calls without consuming the handler's body or reading beyond its byte limit. */
async function countToolCalls(req: Request): Promise<number> {
  if (req.method !== 'POST' || Number(req.headers.get('content-length')) > MAX_MCP_BODY_BYTES) return 0

  try {
    const reader = req.clone().body?.getReader()
    if (!reader) return 1

    const decoder = new TextDecoder()
    let bytes = 0
    let text = ''
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > MAX_MCP_BODY_BYTES) {
          // Let the SDK reject the original body with its standard 413.
          void reader.cancel().catch(() => {})
          return 0
        }
        text += decoder.decode(value, { stream: true })
      }
    } finally {
      reader.releaseLock()
    }

    const body: unknown = JSON.parse(text + decoder.decode())
    const messages = Array.isArray(body) ? body : [body]
    return messages.filter(
      (message: unknown) =>
        message !== null && typeof message === 'object' && 'method' in message && message.method === 'tools/call'
    ).length
  } catch {
    return 1
  }
}

/**
 * The route. The caller in `app.ts` sends `/api/mcp` here before any session
 * check, because an agent has a token and no cookie; nothing else reaches it.
 */
export function createMcpRoute(
  db: Database,
  resolve: () => Promise<{ tokenDigest: Buffer; profile: StaffProfile } | null>,
  issuer?: string | null,
  agentKeys: readonly AgentKey[] = []
): (req: Request) => Promise<Response> {
  const store = db.oauth
  const resourceMetadataUrl = issuer + '/.well-known/oauth-protected-resource/api/mcp'
  const gate =
    issuer &&
    store &&
    requireBearerAuth({
      resourceMetadataUrl,
      expectedResource: new URL(issuer + '/api/mcp'),
      requiredScopes: [scope],
      verifier: {
        async verifyAccessToken(token) {
          const row = await store.verify(hash(token))
          if (!row) throw new OAuthError(OAuthErrorCode.InvalidToken, 'Invalid token')
          return {
            token,
            clientId: row.clientId,
            resource: new URL(row.resource),
            scopes: [row.scope],
            expiresAt: row.expiresAt,
            extra: { profileId: row.profileId, grant: row.id }
          }
        }
      }
    })
  const limiter = new RateLimiter()
  const agentLimiters = { external: new RateLimiter(), internal: new RateLimiter(), staff: limiter }
  const requestHits = new Map<string, number[]>()
  return async (req) => {
    const options = await resolve()
    const signIn = gate && (await store?.enabled())
    if (!options && !signIn && agentKeys.length === 0) {
      if (gate && /^Bearer mat_/i.test(req.headers.get('authorization') ?? '')) return error(401, 'unauthorized')
      return error(404, `no route ${req.method} ${new URL(req.url).pathname}`)
    }
    const agent = agentKeys.find((key) => hasToken(req, key.digest))?.credential
    // Both agent keys come from one address, so each has its own budgets: a busy group silences no one else.
    const caller = agent ? `agent:${agent.kind}` : clientIp(req)
    const now = performance.now()
    const cutoff = now - MINUTE_MS
    for (const [address, times] of requestHits) {
      if (times[times.length - 1]! > cutoff) break
      requestHits.delete(address)
    }
    const recent = (requestHits.get(caller) ?? []).filter((at) => at > cutoff)
    if (recent.length >= MCP_REQUESTS_PER_MINUTE) {
      return error(429, 'Too Many Questions At Once. Wait A Moment And Try Again.')
    }
    recent.push(now)
    // Move this address to the end so expiry can stop at the first active address.
    requestHits.delete(caller)
    requestHits.set(caller, recent)
    if (requestHits.size > MAX_MCP_TRACKED_IPS) requestHits.delete(requestHits.keys().next().value!)

    let profile = options && hasToken(req, options.tokenDigest) ? profileFor(options.profile.id) : null
    if (!agent && !profile && gate && signIn) {
      const auth = await gate(req)
      if (!(auth instanceof Response)) {
        profile = profileFor(String(auth.extra?.profileId))
        if (profile) await store?.touch(String(auth.extra?.grant))
      }
      if (!profile)
        return Response.json(
          { error: 'unauthorized' },
          {
            status: 401,
            headers: {
              'www-authenticate': `Bearer resource_metadata="${resourceMetadataUrl}", scope="${scope}"`
            }
          }
        )
    }
    const credential: Credential | null = agent ?? (profile ? { kind: 'staff', profile } : null)
    if (!credential) {
      return Response.json({ error: 'unauthorized' }, { status: 401, headers: { 'www-authenticate': 'Bearer' } })
    }
    // A browser page on another site may not drive this endpoint, even with a token.
    const origin = req.headers.get('origin')
    if (origin && originHost(origin) !== new URL(req.url).host) return error(403, 'origin not allowed')
    const calls = await countToolCalls(req)
    for (let i = 0; i < calls; i += 1) {
      const limited = (agent ? agentLimiters[agent.kind] : limiter).check(caller)
      if (limited) return limited
    }
    // The handler reads the body under this bound itself, chunked bodies included.
    const handler = createMcpHandler(() => serverFor(credential, db), {
      maxRequestBodySize: MAX_MCP_BODY_BYTES,
      onerror: (e) => console.error('mcp:', e.message)
    })
    return handler.fetch(req)
  }
}
