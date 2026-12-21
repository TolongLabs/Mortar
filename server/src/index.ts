/**
 * The one process: applies the schema, starts with an empty guest account,
 * then serves `/api/*` plus `frontend/dist` on `PORT` (8787 locally; the
 * Docker image defaults to 8080). `DATABASE_URL` is required. Jev runs one of
 * three ways: with `TYPESAFE_API_KEY` against the real TypeSafe API; with no
 * key but `JEV_PROXY_URL` set, against a local Anthropic-Messages-compatible
 * model proxy (see `.env.example`); or, with neither, cache-only. Whichever
 * key or proxy secret is configured reaches the Jev service only: never the
 * browser, and never the log. `MORTAR_DEMO_RESET=off` (also `false`, `0` or
 * `no`, case-insensitively, see `isResetEnabled`) turns off demo data actions,
 * as any server holding real data must.
 */
import { SQL } from 'bun'
import path from 'node:path'
import { profileFor, type JevService } from '@mortar/core'
import { createJevService, createProxySystemOne } from '@mortar/jev'
import { createDatabase } from '../db/index'
import { readAgentKeys } from './agent-keys'
import { addDemoData, applySchema, deleteDemoData } from '../db/reset'
import { publicOrigin } from './oauth/public'
import { createApp, serveWith, withSecurityHeaders } from './app'
import { modelTarget, readAiBaseUrl, readAiProvider, type AiSettings } from './assistant/model'
import { DbJevCache, jevMasking } from './jev'
import { readMcpOptions } from './mcp'
import { staticHandler } from './static'
import { readChannelWebhookUrl } from './summary'
import { error, isResetEnabled } from './util'

const issuer = publicOrigin(process.env.MORTAR_PUBLIC_URL || undefined)
const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  console.error('DATABASE_URL is not set')
  process.exit(1)
}

const port = Number(process.env.PORT ?? 8787)
const sql = new SQL(databaseUrl)
// One clock for the database, the app and the demo seed: today is the Malaysia day at this clock.
const clock = () => new Date()
const db = createDatabase(sql, clock)
const resetEnabled = isResetEnabled(process.env.MORTAR_DEMO_RESET)

await applySchema(sql)

// Measured against the local proxy (two runs, extractJob + nextActionJob on a
// documents_received/payslip case): gemini-3-flash answered correctly but averaged
// ~56s combined; gemini-3.8-flash-high ~20s; gemini-3.5-flash-lite ~17s and fastest,
// with equally correct event/document answers, so it is the default.
const DEFAULT_JEV_PROXY_MODEL = 'gemini-3.5-flash-lite'

const typesafeKey = process.env.TYPESAFE_API_KEY
const jevProxyUrl = process.env.JEV_PROXY_URL

// The last message from a live Jev call that failed, for `/api/health`.
// `createJevService` swallows the error internally (falling back to the cache
// or a neutral answer), so this only reaches outside code that builds the
// `systemOne` client itself, which today is the proxy client below. Wiring
// the same tracking for TypeSafe API-key mode would mean constructing our own
// `TypeSafeClient`, which needs `@typesafe-ai/sdk` as a real dependency of
// this package rather than `@mortar/jev`'s; left out rather than reaching
// past `@mortar/jev`, which another agent owns.
let jevLastError: string | null = null

let jev: JevService
let jevAvailable: boolean
if (typesafeKey) {
  jev = createJevService({ apiKey: typesafeKey, cache: new DbJevCache(db), ...jevMasking(db) })
  jevAvailable = true
  console.log('jev: TypeSafe API mode')
} else if (jevProxyUrl) {
  // `||`, not `??`: .env.example ships the variable empty.
  const jevProxyModel = process.env.JEV_PROXY_MODEL || DEFAULT_JEV_PROXY_MODEL
  const proxyClient = createProxySystemOne({
    url: jevProxyUrl,
    apiKey: process.env.JEV_PROXY_KEY ?? '',
    model: jevProxyModel
  })
  // Wraps `systemOne` generically (no `@typesafe-ai/sdk` import needed: the
  // parameter and return types come from `typeof proxyClient.systemOne`
  // itself) so a failed call is recorded before the same error is rethrown
  // for `createJevService`'s own fallback to run.
  type SystemOne = typeof proxyClient.systemOne
  const trackedSystemOne = (async (...args: Parameters<SystemOne>) => {
    try {
      return await proxyClient.systemOne(...args)
    } catch (e) {
      jevLastError = e instanceof Error ? e.message : String(e)
      throw e
    }
  }) as SystemOne
  const client: typeof proxyClient = { systemOne: trackedSystemOne }
  jev = createJevService({ cache: new DbJevCache(db), client, ...jevMasking(db) })
  jevAvailable = true
  console.log(`jev: local proxy mode (model ${jevProxyModel})`)
} else {
  jev = createJevService({ cache: new DbJevCache(db), ...jevMasking(db) })
  jevAvailable = false
  console.log('jev: cache-only mode (no TYPESAFE_API_KEY or JEV_PROXY_URL set)')
}

// Ask Mortar AI and the document AI backup: Gemini unless `AI_PROVIDER` says
// otherwise. `AI_*` wins over the older `GEMINI_*` names, which keep working.
// The key and the address reach the model call and nothing else: not the
// browser, not the log, not `/api/health`. `||`, not `??`, because
// .env.example ships these empty. A bad provider name or an address that is
// not https (or http on localhost) stops the server here, before it serves.
let ai: AiSettings
try {
  const provider = readAiProvider(process.env.AI_PROVIDER)
  ai =
    provider === 'openai-compatible'
      ? {
          provider,
          apiKey: process.env.AI_API_KEY || null,
          model: process.env.AI_MODEL || undefined,
          baseUrl: process.env.AI_BASE_URL ? readAiBaseUrl(process.env.AI_BASE_URL) : undefined
        }
      : {
          provider,
          apiKey: process.env.AI_API_KEY || process.env.GEMINI_API_KEY || null,
          model: process.env.AI_MODEL || process.env.GEMINI_MODEL || undefined
        }
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e))
  process.exit(1)
}
const aiTarget = modelTarget(ai)
console.log(aiTarget ? `ai: ${aiTarget.provider} (model ${aiTarget.model})` : `ai: ${ai.provider} not configured`)

// Environment configuration for the read-only agent door at /api/mcp.
// createApp resolves Settings when no environment options are configured.
let mcp: ReturnType<typeof readMcpOptions>
try {
  mcp = readMcpOptions(
    { token: process.env.MORTAR_MCP_TOKEN || undefined, profile: process.env.MORTAR_MCP_PROFILE || undefined },
    resetEnabled,
    profileFor
  )
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e))
  process.exit(1)
}
console.log(
  mcp
    ? `mcp: on, as profile ${mcp.profile.id}`
    : process.env.MORTAR_MCP_TOKEN
      ? 'mcp: off (MORTAR_MCP_PROFILE is unset)'
      : 'mcp: from Settings'
)

let agentKeys: ReturnType<typeof readAgentKeys>
try {
  agentKeys = readAgentKeys(process.env, profileFor)
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e))
  process.exit(1)
}
for (const { credential } of agentKeys) console.log(`mcp: ${credential.kind} agent key on`)

const signingSecret = process.env.SLACK_SIGNING_SECRET
const botToken = process.env.SLACK_BOT_TOKEN
const slackEnvSet = Boolean(signingSecret || botToken)
let slack = null
if (signingSecret && botToken) {
  slack = { signingSecret, botToken }
  console.log('slack assistant: on')
} else {
  console.log(
    slackEnvSet ? 'slack: off (set both SLACK_SIGNING_SECRET and SLACK_BOT_TOKEN)' : 'slack assistant: from Settings'
  )
}

let channelWebhookUrl: ReturnType<typeof readChannelWebhookUrl>
try {
  channelWebhookUrl = readChannelWebhookUrl(process.env.MORTAR_CHANNEL_WEBHOOK_URL || undefined)
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e))
  process.exit(1)
}
console.log(channelWebhookUrl ? 'channel summary: on' : 'channel summary: off')

const app = createApp({
  now: clock,
  issuer,
  emailIntakeKey: process.env.EMAIL_INTAKE_KEY,
  whatsappIntakeKey: process.env.WHATSAPP_INTAKE_KEY,
  whatsappBookings: process.env.WHATSAPP_BOOKINGS,
  db,
  jev,
  addDemoData: () => addDemoData(sql, undefined, clock()),
  deleteDemoData: () => deleteDemoData(sql),
  jevAvailable,
  jevLastError: () => jevLastError,
  resetEnabled,
  mcp,
  mcpEnvSet: Boolean(process.env.MORTAR_MCP_TOKEN),
  agentKeys,
  slack,
  slackEnvSet,
  channelWebhookUrl,
  // Render sets RENDER_GIT_COMMIT on every deploy, so a merge can be seen to be live.
  commit: process.env.RENDER_GIT_COMMIT || null,
  // With no provider configured the Ask route answers 503 and the panel falls
  // back to its scripted answers, so the server still serves every desk.
  assistant: ai
})
// Unlinked documents go 72 h after upload; the document routes also purge on each call.
const purgeDocuments = () =>
  void db.purgeUnlinkedDocuments(new Date().toISOString()).catch((e) => console.error('document purge', e))
purgeDocuments()
setInterval(purgeDocuments, 3_600_000).unref()
const serveStatic = staticHandler(path.resolve(import.meta.dir, '../../frontend/dist'))

Bun.serve({
  port,
  // The default 10s kills slow requests; adding demo data can outlive it, and
  // so can a model call, which is why the assistant's own 30s budget is tighter.
  idleTimeout: 120,
  // A document upload is the largest legitimate body: 15 MiB of file plus the
  // multipart framing (the route itself refuses a bigger file with a 413).
  maxRequestBodySize: 16 * 1024 * 1024,
  fetch: serveWith(app, serveStatic),
  // A throw outside a route's own catch (a session lookup on a dead database)
  // still answers with the security headers, and never with a stack trace.
  error(e) {
    console.error(e)
    return withSecurityHeaders(error(500, 'internal error'))
  }
})
console.log(`mortar server on http://localhost:${port}`)
