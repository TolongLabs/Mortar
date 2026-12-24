/**
 * `createApp` builds the `/api` fetch handler. It takes a `Database` (Bun SQL in
 * production, an in-memory fake in tests), a `JevService` (the real
 * `createJevService` once `@mortar/jev` lands, `unavailableJevService` until
 * then) and demo data callbacks so the admin routes stay testable. Returns
 * `null` for non-API paths so the caller can fall through to static files.
 */
import { createIntake, type MessageInput } from './intake'
import { SQL } from 'bun'
import type { ConnectionKind, ConnectionRow, ConnectionStore } from '../db/connections'
import {
  PASS_DESKS,
  PASS_NOTE_MAX,
  PERSONA_DESK,
  type PassDesk,
  passNote,
  checkBookingDraft,
  MESSAGE_LOAN_KINDS,
  noBankReason,
  proposalFromExtraction,
  searchPlaybooks,
  simNow,
  summarizeCases,
  todayInMalaysia,
  unitKey,
  DEMO_PROFILES,
  profileFor,
  scopeSnapshot,
  createAssignmentAccessContext,
  currentCaseAssignee,
  ballInCourt,
  canAccessBooking,
  canManageTaskStatus,
  normalizeProjectSettings,
  layoutUnit,
  labelNumber,
  DEFAULT_PROJECT_SETTINGS,
  NEEDS_APPLICATION,
  isClosed,
  caseRuleProblem,
  signedSpaProblem,
  usualPapers,
  papersRequestDraft,
  followUpDraft,
  briefRows,
  startOfYesterday
} from '@mortar/core'
import type { RenovationPackage } from '@mortar/core/cad'
import {
  CadDwgError,
  CadLayerError,
  CadReadError,
  parseFloorPlan,
  parseSitePlan,
  resolveLayout
} from '@mortar/core/cad'
import { defaultPlaybookQuery } from '@mortar/jev'
import type {
  Booking,
  BookingDraft,
  CaseEvent,
  CaseSummary,
  DocumentKind,
  EventKind,
  Extraction,
  IsoDate,
  IsoDateTime,
  JevService,
  LoanApplication,
  Message,
  SenderRole,
  SimulationMeta,
  Snapshot,
  Task,
  Track,
  StaffProfile
} from '@mortar/core'
import {
  BookingMovedOnError,
  EventSettledError,
  SpaOnRecordError,
  ImportMovedOnError,
  OpenApplicationError,
  UnitHeldError,
  TaskAssignmentChangedError,
  TaskClosedError,
  type Database
} from '../db/index'
import { isoDateTime, withMaskedContact } from '../db/mappers'
import { DemoUnitConflictError } from '../db/reset'
import { cacheBodies } from '../db/snapshot-cache'
import { createAssistant } from './assistant/index'
import { createActions } from './assistant/actions'
import { chatRoutes } from './assistant/chats'
import { isPendingProposal, NEXT_ACTIONS, OWNER_ROLES, TOOL_DECLARATIONS } from './assistant/tools'
import { publicRoutes } from './oauth/public'
import { sessionRoutes as oauthSessions } from './oauth/session'
import type { AgentKey } from './agent-keys'
import { createMcpRoute, digestMcpToken, type McpOptions } from './mcp'
import { modelTarget, type AiSettings } from './assistant/model'
import { createSlackRoute, testSlack, type SlackFetch, type SlackOptions } from './slack'
import { documentIntake, documentRoutes } from './documents/routes'
import { createWhatsappIntake } from './whatsapp'
import { flowRoutes } from './flow/routes'
import { assistRoutes } from './assist/routes'
import { ruleSayForBuyer } from './assist/assist'
import { buyerDigits } from './assist/phone'
import { factsFor, tellContext } from './assist/context'
import { createDocumentPipeline, canUndo as coreCanUndo } from './documents/pipeline'
import { readWaitingPapers } from './documents/waiting'
import {
  CHANNEL_SUMMARY_COOLDOWN_MS,
  postSummary,
  readChannelWebhookUrl,
  summaryText,
  type PostSummaryOptions
} from './summary'
import {
  body,
  detectLanguage,
  error,
  isIsoDate,
  isIsoDateTime,
  isOneOf,
  isString,
  json,
  match,
  newId,
  tooLong
} from './util'

export interface AppOptions {
  emailIntakeKey?: string
  /** 32 characters or more turns `POST /api/intake/whatsapp` on; `whatsappBookings` lists the booking IDs it may touch. */
  whatsappIntakeKey?: string
  whatsappBookings?: string
  db: Database
  jev: JevService
  addDemoData?: () => Promise<SimulationMeta>
  deleteDemoData?: (options: { includeAdded: boolean }) => Promise<void>
  /** Kept for internal test/service wiring; no public reset route calls it. */
  reset?: () => Promise<SimulationMeta>
  /** What `/api/health` reports for Jev: whether a live service is wired. */
  jevAvailable?: boolean
  /**
   * What `/api/health` reports as `jevLastError`: the message from the last
   * live Jev call that failed, or `null`. Optional because not every wiring
   * can see it (see `server/src/index.ts`).
   */
  jevLastError?: () => string | null
  /** The commit this server was built from, reported by `/api/health`, or `null`. */
  commit?: string | null
  /**
   * Whether demo data may be managed. On for the public
   * demo; a server holding real data sets `MORTAR_DEMO_RESET=off`, and the
   * routes then refuse with 403 (docs/TRD.md, Data Retention).
   */
  resetEnabled?: boolean
  /**
   * `POST /api/assistant` and the document AI backup: the provider, key, model
   * and address `server/src/index.ts` read from `AI_*` (or the older `GEMINI_*`
   * variables). Without a configured provider the route answers 503 with
   * `fallback: true` and the panel falls back to its scripted answers, so a
   * server without one still serves every desk.
   */
  assistant?: AiSettings
  /**
   * `/api/mcp`, the read-only agent door: the token and the one profile
   * `server/src/index.ts` read from `MORTAR_MCP_TOKEN` and `MORTAR_MCP_PROFILE`.
   * This takes precedence over the key and profile saved in Settings.
   */
  mcp?: McpOptions | null
  /** The WhatsApp agent's scoped read keys for `/api/mcp`, from `readAgentKeys`. */
  agentKeys?: AgentKey[]
  issuer?: string | null
  /**
   * `MORTAR_MCP_TOKEN` is set. The environment then owns the agent door even
   * when `mcp` is null (no profile on a host with demo actions off): it stays
   * off, and Settings cannot open it.
   */
  mcpEnvSet?: boolean
  slack?: SlackOptions | null
  slackEnvSet?: boolean
  slackFetch?: SlackFetch
  slackAnswerAs?: ReturnType<typeof createAssistant>['answerAs']
  channelWebhookUrl?: string | null
  channelTimeoutMs?: number
  channelFetch?: PostSummaryOptions['fetchImpl']
  /**
   * The wall clock for document timing, event reviews and the weekly summary cooldown.
   * Never `simNow`, which keeps the reference date.
   */
  now?: () => Date
}

export interface App {
  fetch(req: Request): Promise<Response | null>
}

export function withSecurityHeaders(res: Response): Response {
  const headers = res.headers
  headers.set('strict-transport-security', 'max-age=31536000')
  headers.set('x-content-type-options', 'nosniff')
  // A route may set a stricter policy (the WhatsApp redirect); only fill the default.
  if (!headers.has('referrer-policy')) headers.set('referrer-policy', 'strict-origin-when-cross-origin')

  const policy = headers.get('content-security-policy')
  const frameAncestors = "frame-ancestors 'none'"
  if (!policy) {
    headers.set('content-security-policy', frameAncestors)
  } else if (!/(?:^|[;,])\s*frame-ancestors(?=\s|[;,]|$)/i.test(policy)) {
    headers.set('content-security-policy', `${policy}; ${frameAncestors}`)
  }
  return res
}

export function serveWith(
  app: App,
  fallback: (req: Request) => Promise<Response>
): (req: Request) => Promise<Response> {
  return async (req) => withSecurityHeaders((await app.fetch(req)) ?? (await fallback(req)))
}

const SENDER_ROLES: readonly SenderRole[] = ['buyer', 'banker', 'solicitor', 'sales_agent']
const TRACKS: readonly Track[] = ['sales', 'loan', 'legal']
const EVENT_KINDS: readonly EventKind[] = [
  'booked',
  'buyer_contacted',
  'buyer_hesitant',
  'buyer_withdrew',
  'cancelled',
  'lapsed',
  'loan_submitted',
  'documents_requested',
  'documents_received',
  'valuation_shortfall',
  'loan_approved',
  'loan_rejected',
  'loan_agreement_signed',
  'disbursed',
  'spa_appointment_set',
  'spa_signed',
  'passed_to'
]
const DOCUMENT_KINDS: readonly DocumentKind[] = [
  'payslip',
  'epf_statement',
  'bank_statement',
  'ic_copy',
  'employment_letter',
  'tax_form'
]
const TASK_STATUSES: readonly Task['status'][] = ['open', 'done', 'cancelled']
const REVIEW_DECISIONS = { confirm: 'confirmed', dispute: 'disputed', dismiss: 'superseded' } as const

/** Rows one import may carry; a launch sheet is a few hundred units. */
const MAX_IMPORT_ROWS = 1000
/**
 * How far past `simNow` a posted `sentAt` may run before it is refused, so a
 * browser clock a few seconds ahead of the server's is not turned away. The
 * stored time is clamped to `simNow`, so no message is ever stamped later
 * than the moment it was logged.
 */
const CLOCK_SKEW_MS = 60_000

/** A person's name, a note, a bank, a banker, or a task title: none needs more than this. */
const MAX_NAME = 300
const MAX_DXF_BYTES = 10 * 1024 * 1024
/** Room for the multipart envelope around a file of `MAX_DXF_BYTES`. */
const MAX_UPLOAD_OVERHEAD = 64 * 1024
/** Ids and names typed into the renovation and layout settings. */
const MAX_ID = 64
const NUL = /\0/
const MAX_LAYOUT_RULES = 200
const MAX_RENOVATION_PACKAGES = 50
const LAYOUT_NAME = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,39}$/
const DWG_MESSAGE = 'Save as DXF from AutoCAD (File > Save As > DXF) and upload that.'
/** A pasted buyer message; long enough for a real conversation turn, short of a pasted document. */
const MAX_MESSAGE_BODY = 5_000
/** The playbook search box. */
const MAX_PLAYBOOK_QUERY = 200

/** Why `occurredOn` cannot date an update on this booking, or `null` when it can. */
/** The `file` of a multipart upload, as DXF text; a ready error response when it is not usable. */
async function dxfUpload(req: Request): Promise<{ text: string; filename: string } | Response> {
  // refuse an oversize body before it is buffered; a body with no length is checked after reading
  if (Number(req.headers.get('content-length')) > MAX_DXF_BYTES + MAX_UPLOAD_OVERHEAD)
    return error(400, 'That file is too large (10 MB at most).')
  let file: unknown
  try {
    file = (await req.formData()).get('file')
  } catch {
    return error(400, 'send the drawing as a file upload')
  }
  if (!(file instanceof File)) return error(400, 'choose a DXF file to upload')
  const name = file.name.replace(/\0/g, '') // Postgres text cannot hold NUL
  const lower = name.toLowerCase()
  if (lower.endsWith('.dwg')) return error(415, DWG_MESSAGE)
  if (!lower.endsWith('.dxf')) return error(400, 'Only .dxf files can be uploaded.')
  if (file.size > MAX_DXF_BYTES) return error(400, 'That file is too large (10 MB at most).')
  const text = await file.text()
  if (NUL.test(text)) return error(400, 'This is not a text DXF file. Save as ASCII DXF from AutoCAD and upload that.')
  return { text, filename: name.slice(0, 200) }
}

/** Parses an uploaded drawing; a drawing that cannot be used is the uploader's problem (400, with the layers found). */
function parseDrawing<T>(parse: (text: string) => T, text: string): T | Response {
  try {
    return parse(text)
  } catch (e) {
    if (e instanceof CadLayerError)
      return Response.json({ error: e.message, found: e.found, missing: e.missing }, { status: 400 })
    if (e instanceof CadDwgError) return error(415, DWG_MESSAGE)
    if (e instanceof CadReadError) return error(400, e.message)
    return error(400, 'That file could not be read as a DXF drawing.')
  }
}

function occurredOnProblem(occurredOn: IsoDate, booking: Booking, today: IsoDate): string | null {
  if (occurredOn > today) return `occurredOn cannot be after today (${today})`
  if (occurredOn < booking.bookingDate) {
    return `occurredOn cannot be before the booking date (${booking.bookingDate})`
  }
  return null
}

function cookieValue(req: Request, name: string): string {
  const cookie = req.headers.get('cookie') ?? ''
  const item = cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
  if (!item) return ''
  try {
    return decodeURIComponent(item.slice(name.length + 1))
  } catch {
    return ''
  }
}

/** Why confirming the pending proposal `event` would break the case rules, or `null` when it may be confirmed. */
function confirmProblem(summary: CaseSummary, event: CaseEvent): string | null {
  const problem = caseRuleProblem(summary, event.kind, event.applicationId)
  if (problem) return problem
  if (event.applicationId === null && NEEDS_APPLICATION.has(event.kind)) {
    return 'Mortar AI could not tell which bank this is for. Dismiss it and record the update by hand.'
  }
  return null
}

/** Why a review cannot change `event`, which is no longer a Jev proposal waiting for one. */
function settledMessage(event: CaseEvent): string {
  if (event.source !== 'jev' && event.source !== 'document')
    return 'This update is already on record, so there is nothing to review.'
  if (event.status === 'confirmed') return 'This update was already reviewed and confirmed.'
  if (event.status === 'superseded') {
    return 'This update was already dismissed, or replaced when Mortar AI read the message again.'
  }
  return 'This update was already disputed.'
}

/**
 * When a staff update happened, from the day it names (none means today). One
 * dated today lands at `now`, so it falls among today's messages in the order
 * they came; a back-dated one lands at noon Malaysia time on its day. Neither
 * lands before anything the booking already has on record that day (seeded
 * rows carry times of their own, and `now` falls back to 00:00 at midnight
 * while its date stays put), and an equal time sorts by storage order, so the
 * updates on one day keep the order they were entered in.
 */
function occurredAtFor(occurredOn: IsoDate | null, now: IsoDateTime, onRecord: CaseEvent[]): IsoDateTime {
  const day = occurredOn ?? now.slice(0, 10)
  const base = day === now.slice(0, 10) ? now : `${day}T12:00:00+08:00`
  return onRecord.reduce((at, e) => (e.occurredAt.slice(0, 10) === day && e.occurredAt > at ? e.occurredAt : at), base)
}

const DAY_MS = 86_400_000
/**
 * How close to midnight a `sentAt` on the reference date must be to count as
 * the minutes just gone once `simNow` has wrapped to 00:00, rather than as a
 * time later that day.
 */
const MAX_TRACKED_CHANGERS = 5_000
const MIDNIGHT_GRACE_MS = 10 * 60_000

/**
 * How far `sent` runs ahead of `now`, in ms. `simNow` keeps the reference date
 * while its time of day falls back to 00:00 at midnight, so a message stamped
 * on that date just before midnight and posted just after would read as nearly
 * a day ahead; it is measured back across midnight instead.
 */
function msAheadOf(sent: number, now: IsoDateTime): number {
  const ahead = sent - Date.parse(now)
  const sameDay = isoDateTime(new Date(sent)).slice(0, 10) === now.slice(0, 10)
  return sameDay && ahead > DAY_MS - MIDNIGHT_GRACE_MS ? ahead - DAY_MS : ahead
}

/**
 * Copies only the contract's fields, so extra keys in a posted draft never
 * reach the `buyer` jsonb column. Call after `checkBookingDraft` passes.
 */
function cleanDraft(value: unknown): BookingDraft {
  const d = value as BookingDraft
  return {
    project: d.project.trim(),
    unit: d.unit.trim().toUpperCase(),
    priceRm: d.priceRm,
    bookingDate: d.bookingDate,
    buyer: {
      name: d.buyer.name.trim(),
      ic: d.buyer.ic.trim(),
      phone: d.buyer.phone.trim(),
      age: d.buyer.age,
      grossMonthlyIncomeRm: d.buyer.grossMonthlyIncomeRm,
      monthlyCommitmentsRm: d.buyer.monthlyCommitmentsRm,
      propertiesOwned: d.buyer.propertiesOwned
    },
    salesOwner: d.salesOwner.trim(),
    loanOwner: d.loanOwner.trim(),
    legalFirm: d.legalFirm.trim(),
    ...(d.financing ? { financing: d.financing } : {}),
    ...(d.bankApplied?.trim() ? { bankApplied: d.bankApplied.trim() } : {}),
    ...(d.preApproval ? { preApproval: d.preApproval } : {})
  }
}

type RouteContext = {
  req: Request
  url: URL
  params: Record<string, string>
  profile: StaffProfile
}
type Handler = (ctx: RouteContext) => Promise<Response>

const CONNECTION_CACHE_MS = 5_000
const CONNECTION_CHANGE_WINDOW_MS = 600_000
const MAX_CONNECTION_CHANGES = 10
const CHANNEL_TEST_COOLDOWN_MS = 10_000

/**
 * An address saved from Settings must be a Slack incoming webhook. Anyone who
 * can sign in as a Manager can save one, so the server never posts to any
 * other host on a Settings address. The environment address may be any https.
 */
function settingsWebhook(value: unknown): string | null {
  if (!isString(value) || value.length > 500) return null
  try {
    const url = new URL(readChannelWebhookUrl(value.trim())!)
    return url.hostname === 'hooks.slack.com' && !url.port ? url.href : null
  } catch {
    return null
  }
}

function createConnections(options: AppOptions, now: () => Date) {
  const store = options.db.connections
  const envWebhook = options.channelWebhookUrl
  const envMcp = options.mcp && { tokenDigest: digestMcpToken(options.mcp.token), profile: options.mcp.profile }
  const mcpFromEnv = Boolean(envMcp) || Boolean(options.mcpEnvSet)
  const slackFromEnv = Boolean(options.slack || options.slackEnvSet)
  const fromEnv = { channel: Boolean(envWebhook), mcp: mcpFromEnv, slack: slackFromEnv }
  const cache = new Map<ConnectionKind, { at: number; row: Promise<ConnectionRow | null> }>()
  const changes = new Map<string, number[]>()
  let lastTestAttemptAt: number | null = null
  let deliveryId = 0
  let lastDelivery: { id: number; result: { ok: boolean; at: string } } | null = null

  function stored(kind: ConnectionKind): Promise<ConnectionRow | null> {
    const at = now().getTime()
    const cached = cache.get(kind)
    if (cached && at - cached.at < CONNECTION_CACHE_MS) return cached.row
    const row =
      store?.get(kind).catch(() => {
        throw new Error('could not read connection settings')
      }) ?? Promise.resolve(null)
    cache.set(kind, { at, row })
    return row
  }

  function changed(kind: ConnectionKind, action: string, actor: string) {
    cache.delete(kind)
    // The write has committed. Readers share this refresh and retry after the cache window if it fails.
    void stored(kind).catch(() => {})
    console.log(`connections: ${kind} ${action} by ${actor}`)
  }

  const webhook = async () => envWebhook || (await stored('channel'))?.secret || null
  const resolveMcp = async () => {
    if (mcpFromEnv) return envMcp || null
    const row = await stored('mcp')
    const profile = row?.profileId ? profileFor(row.profileId) : null
    return profile && row && /^[0-9a-f]{64}$/.test(row.secret)
      ? { tokenDigest: Buffer.from(row.secret, 'hex'), profile }
      : null
  }

  const resolveSlack = async (): Promise<SlackOptions | null> => {
    if (slackFromEnv) return options.slack ?? null
    const row = await stored('slack')
    if (!row) return null
    const { signingSecret, botToken } = JSON.parse(row.secret)
    return { signingSecret, botToken }
  }

  function slackStatus(row: ConnectionRow | null, req: Request) {
    const url = new URL(req.url)
    const scheme = req.headers.get('x-forwarded-proto') === 'https' ? 'https:' : url.protocol
    return {
      status: options.slack || row ? 'on' : 'off',
      source: slackFromEnv ? 'env' : row ? 'settings' : null,
      profileId: null,
      tokenHint: row ? `...${row.hint}` : null,
      updatedAt: row?.updatedAt ?? null,
      requestUrl: `${scheme}//${url.host}/api/slack/events`
    }
  }

  function channelStatus(row: ConnectionRow | null) {
    const source = envWebhook ? 'env' : row ? 'settings' : null
    const lastTest = source ? (lastDelivery?.result ?? null) : null
    return {
      status: source ? (lastTest?.ok === false ? 'needs_attention' : 'on') : 'off',
      source,
      hint: row ? `...${row.hint}` : null,
      updatedAt: row?.updatedAt ?? null,
      lastTest
    }
  }

  const issuer = options.issuer || null
  const enabled = async () => Boolean(issuer && (await options.db.oauth?.enabled()))
  async function mcpStatus(row: ConnectionRow | null) {
    return {
      signIn: {
        status: (await enabled()) ? 'on' : 'off',
        available: Boolean(issuer),
        url: issuer ? issuer + '/api/mcp' : null
      },
      status: envMcp || row ? 'on' : 'off',
      source: mcpFromEnv ? 'env' : row ? 'settings' : null,
      profileId: envMcp?.profile.id ?? row?.profileId ?? null,
      keyHint: row ? `...${row.hint}` : null,
      updatedAt: row?.updatedAt ?? null
    }
  }

  async function postChannel(address: string, text: string) {
    const id = ++deliveryId
    const ok = await postSummary(address, text, {
      timeoutMs: options.channelTimeoutMs,
      fetchImpl: options.channelFetch
    })
    if (!lastDelivery || id > lastDelivery.id) lastDelivery = { id, result: { ok, at: now().toISOString() } }
    return ok
  }

  function manager(handler: Handler): Handler {
    return async (ctx) => (ctx.profile.persona === 'manager' ? handler(ctx) : error(403, 'manager profile required'))
  }

  function change(
    kind: ConnectionKind,
    handler: (ctx: RouteContext, db: ConnectionStore) => Promise<Response>
  ): Handler {
    return manager(async (ctx) => {
      if (fromEnv[kind]) return error(409, 'set by the server environment')
      if (!store) return error(503, 'connection settings are not available')
      // Per profile and edge address: on the demo every visitor signs in as the same Manager.
      // Only Render's edge header counts; a client can forge X-Forwarded-For.
      const edge = ctx.req.headers.get('cf-connecting-ip')?.trim()
      const id = edge ? `${ctx.profile.id}:${edge}` : ctx.profile.id
      const at = now().getTime()
      const recent = (changes.get(id) ?? []).filter((time) => time > at - CONNECTION_CHANGE_WINDOW_MS)
      if (recent.length >= MAX_CONNECTION_CHANGES)
        return error(429, 'Too many changes. Wait a few minutes and try again.')
      recent.push(at)
      changes.delete(id)
      changes.set(id, recent)
      if (changes.size > MAX_TRACKED_CHANGERS) changes.delete(changes.keys().next().value!)
      return handler(ctx, store)
    })
  }

  function clear(kind: ConnectionKind): Handler {
    return change(kind, async ({ profile, req }, db) => {
      await db.clear(kind, profile.id)
      changed(kind, 'turned_off', profile.id)
      if (kind === 'slack') return json(slackStatus(null, req))
      return json(kind === 'channel' ? channelStatus(null) : await mcpStatus(null))
    })
  }

  const switchSignIn = manager(async ({ req, profile }) => {
    const on = req.method === 'POST'
    // A form on another origin can send the cookie, never this header.
    if (issuer && req.headers.get('origin') !== issuer) return error(403, 'origin not allowed')
    if (on && !issuer) return error(409, 'MORTAR_PUBLIC_URL is not set')
    if (!options.db.oauth) return error(503, 'connection settings are not available')
    await options.db.oauth.switch(on, profile.id)
    return json(await mcpStatus(mcpFromEnv ? null : await stored('mcp')))
  })
  const routes: [string, string, Handler][] = [
    ...oauthSessions(options.db.oauth, issuer),
    ['POST', '/api/connections/mcp/sign-in', switchSignIn],
    ['DELETE', '/api/connections/mcp/sign-in', switchSignIn],
    [
      'GET',
      '/api/connections',
      async ({ req, profile }) => {
        const [channel, mcp, slack] = await Promise.all([
          envWebhook ? null : stored('channel'),
          mcpFromEnv ? null : stored('mcp'),
          slackFromEnv ? null : stored('slack')
        ])
        const links = profile.persona === 'manager' ? await options.db.slackLinks?.list() : undefined
        return json({
          links,
          channel: channelStatus(channel),
          mcp: await mcpStatus(mcp),
          slack: slackStatus(slack, req)
        })
      }
    ],
    [
      'PUT',
      '/api/connections/channel',
      change('channel', async ({ req, profile }, db) => {
        const url = settingsWebhook((await body(req))?.url)
        if (!url) return error(400, 'Paste the full Slack address that starts with https://hooks.slack.com/')
        const { row, action } = await db.put('channel', {
          secret: url,
          hint: url.slice(-4),
          profileId: null,
          updatedBy: profile.id
        })
        changed('channel', action, profile.id)
        return json(channelStatus(row))
      })
    ],
    ['DELETE', '/api/connections/channel', clear('channel')],
    [
      'POST',
      '/api/connections/channel/test',
      manager(async ({ req, url }) => {
        const address = await webhook()
        if (!address) return error(404, `no route ${req.method} ${url.pathname}`)
        const at = now().getTime()
        if (lastTestAttemptAt !== null) {
          const remaining = Math.min(lastTestAttemptAt + CHANNEL_TEST_COOLDOWN_MS - at, CHANNEL_TEST_COOLDOWN_MS)
          if (remaining > 0) {
            const response = error(429, 'Wait a few seconds and try again.')
            response.headers.set('retry-after', String(Math.ceil(remaining / 1000)))
            return response
          }
        }
        lastTestAttemptAt = at
        const ok = await postChannel(address, 'Mortar test: this channel will receive the weekly summary.')
        return json(ok ? { ok } : { ok, error: 'Slack did not accept the test. Check the address and try again.' })
      })
    ],
    [
      'POST',
      '/api/connections/mcp',
      change('mcp', async ({ req, profile }, db) => {
        const b = req.body === null ? {} : await body(req)
        const id = b && ('profileId' in b ? b.profileId : 'manager')
        const selected = typeof id === 'string' ? profileFor(id) : null
        if (!selected) return error(400, 'Choose one of the listed profiles')
        const key = `mortar_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`
        const { row, action } = await db.put('mcp', {
          secret: digestMcpToken(key).toString('hex'),
          hint: key.slice(-4),
          profileId: selected.id,
          updatedBy: profile.id
        })
        changed('mcp', action, profile.id)
        return json({ key, mcp: await mcpStatus(row) })
      })
    ],
    ['DELETE', '/api/connections/mcp', clear('mcp')],
    [
      'POST',
      '/api/connections/mcp/test',
      manager(async ({ req, url }) => {
        if (!(await resolveMcp())) return error(404, `no route ${req.method} ${url.pathname}`)
        return json({ ok: true, tools: TOOL_DECLARATIONS.length })
      })
    ],
    [
      'PUT',
      '/api/connections/slack/links',
      manager(async ({ req }) => {
        const links = options.db.slackLinks
        if (!links) return error(503, 'Slack links are unavailable.')
        const { memberId, profileId } = (await body(req)) ?? {}
        if (!isString(memberId) || !/^U[A-Z0-9]{1,31}$/.test(memberId))
          return error(400, 'Enter a Slack member ID starting with U.')
        if (profileId !== null && (!isString(profileId) || !profileFor(profileId)))
          return error(400, 'Select a profile.')
        await links.set(memberId, profileId)
        return json(await links.list())
      })
    ],
    [
      'PUT',
      '/api/connections/slack',
      change('slack', async ({ req, profile }, db) => {
        const { botToken, signingSecret } = (await body(req)) ?? {}
        if (!isString(botToken) || !/^xoxb-[A-Za-z0-9-]{10,200}$/.test(botToken))
          return error(400, 'Paste the bot token that starts with xoxb-')
        if (!isString(signingSecret) || !/^[a-f0-9]{32}$/.test(signingSecret))
          return error(400, 'Paste the signing secret from Basic Information')
        const { row, action } = await db.put('slack', {
          secret: JSON.stringify({ signingSecret, botToken }),
          hint: botToken.slice(-4),
          profileId: null,
          updatedBy: profile.id
        })
        changed('slack', action, profile.id)
        return json(slackStatus(row, req))
      })
    ],
    ['DELETE', '/api/connections/slack', clear('slack')],
    [
      'POST',
      '/api/connections/slack/test',
      manager(async ({ req, url }) => {
        const slack = await resolveSlack()
        if (!slack) return error(404, `no route ${req.method} ${url.pathname}`)
        return json(await testSlack(slack.botToken, options.slackFetch))
      })
    ]
  ]
  // Answers here describe credentials, and one carries the new key: never cache them.
  const noStore = routes.map(([method, pattern, handler]): [string, string, Handler] => [
    method,
    pattern,
    async (ctx) => {
      const response = await handler(ctx)
      response.headers.set('cache-control', 'no-store')
      return response
    }
  ])
  return { enabled, routes: noStore, webhook, resolveMcp, resolveSlack, postChannel }
}

export function createApp(options: AppOptions): App {
  const { db, jev, now = () => new Date() } = options
  const today = () => todayInMalaysia(now())
  const stamp = () => {
    const at = now()
    return simNow(todayInMalaysia(at), at)
  }
  const connections = createConnections(options, now)
  let lastSummaryAttemptAt: number | null = null
  const summaryCooldownResponse = (nowMs: number): Response | null => {
    if (lastSummaryAttemptAt === null) return null
    // Clamped, so a wall clock stepped backwards never blocks for longer than one window.
    const remainingMs = Math.min(
      lastSummaryAttemptAt + CHANNEL_SUMMARY_COOLDOWN_MS - nowMs,
      CHANNEL_SUMMARY_COOLDOWN_MS
    )
    if (remainingMs <= 0) return null
    const seconds = Math.ceil(remainingMs / 1000)
    const response = error(
      429,
      `The weekly summary was sent less than a minute ago. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`
    )
    response.headers.set('retry-after', String(seconds))
    return response
  }
  const actions = createActions(db, now, async (method, pattern, id, data, profile) => {
    const route = routes.find(([verb, path]) => verb === method && path === pattern)
    if (!route) return error(404, 'Unknown action')
    const url = new URL(pattern.replace(':id', encodeURIComponent(id)), 'http://localhost')
    const req = new Request(url.href, { method, body: JSON.stringify(data) })
    return route[2]({ req, url, params: { id }, profile })
  })
  const assistant = options.assistant
    ? createAssistant({
        db,
        actions,
        now,
        readyEmails: (snapshot, profile) => flow.readyEmails(snapshot, profile),
        ...options.assistant
      })
    : createAssistant({
        db,
        apiKey: null,
        now,
        readyEmails: (snapshot, profile) => flow.readyEmails(snapshot, profile)
      })
  const oauth = publicRoutes(db.oauth, options.issuer || null, now)
  const mcp = createMcpRoute(db, connections.resolveMcp, options.issuer, options.agentKeys)
  const slack = createSlackRoute(
    connections.resolveSlack,
    options.slackAnswerAs ?? assistant.answerAs,
    now,
    options.slackFetch,
    db.slackLinks,
    actions
  )
  const aiTarget = modelTarget(options.assistant)
  const snapshotBodies = cacheBodies<Snapshot>()
  const cookieName = 'mortar_session'
  const cookieOptions = (secure: boolean) => `Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${secure ? '; Secure' : ''}`
  // Render terminates TLS before the container, so the request the app sees
  // is plain http. The proxy's own header is what tells us the client is on https.
  const isSecureRequest = (req: Request) =>
    req.headers.get('x-forwarded-proto') === 'https' || new URL(req.url).protocol === 'https:'
  let secretPromise: Promise<string> | null = null
  const sessionSecret = () => (secretPromise ??= db.sessionSecret())
  const signingKey = async () =>
    crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(await sessionSecret()),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify']
    )
  const signProfile = async (profileId: string) => {
    const payload = `${profileId}:${Math.floor(Date.now() / 1000) + 43_200}`
    const signature = await crypto.subtle.sign('HMAC', await signingKey(), new TextEncoder().encode(payload))
    return `${payload}.${btoa(String.fromCharCode(...new Uint8Array(signature)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')}`
  }
  const sessionProfile = async (req: Request): Promise<StaffProfile | null> => {
    const [payload, signature] = cookieValue(req, cookieName).split('.')
    const [profileId, expiryText] = payload?.split(':') ?? []
    const profile = profileId ? profileFor(profileId) : null
    const expiry = Number(expiryText)
    if (!profile || !Number.isInteger(expiry) || expiry <= Math.floor(Date.now() / 1000) || !signature) return null
    try {
      const bytes = Uint8Array.from(
        atob(signature.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (signature.length % 4)) % 4)),
        (char) => char.charCodeAt(0)
      )
      const payload = `${profileId}:${expiry}`
      const valid = await crypto.subtle.verify('HMAC', await signingKey(), bytes, new TextEncoder().encode(payload))
      return valid ? profile : null
    } catch {
      return null
    }
  }

  const sessionRoutes: [string, string, (req: Request) => Promise<Response>][] = [
    ['GET', '/api/session', async (req) => json({ profile: await sessionProfile(req), profiles: DEMO_PROFILES })],
    [
      'POST',
      '/api/session',
      async (req) => {
        const b = await body(req)
        const profile = b && typeof b.profileId === 'string' ? profileFor(b.profileId) : null
        if (!profile) return error(400, 'profileId must name an available profile')
        const token = await signProfile(profile.id)
        return new Response(JSON.stringify({ profile }), {
          headers: {
            'content-type': 'application/json',
            'set-cookie': `${cookieName}=${token}; ${cookieOptions(isSecureRequest(req))}`
          }
        })
      }
    ],
    [
      'DELETE',
      '/api/session',
      async (req) => {
        return new Response(null, {
          status: 204,
          headers: {
            'set-cookie': `${cookieName}=; ${cookieOptions(isSecureRequest(req))}; Max-Age=0`
          }
        })
      }
    ]
  ]

  const summaryFor = async (bookingId: string): Promise<CaseSummary | null> => {
    const summaries = summarizeCases(await db.caseData(), today())
    return summaries.find((s) => s.bookingId === bookingId) ?? null
  }

  /**
   * Records one bank application and its confirmed `loan_submitted`, by the case rules, through
   * `insertApplication` (one transaction under the booking's lock). Returns a ready error response when
   * the case does not allow it; throws `OpenApplicationError` while that bank still holds an open one.
   * The flow's Mark As Sent calls this too, so both routes follow one path.
   */
  const recordApplication = async (
    booking: Booking,
    profile: StaffProfile,
    bank: string,
    banker: string,
    occurredOn: IsoDate | null,
    note: string | null
  ): Promise<{ application: LoanApplication; event: CaseEvent } | Response> => {
    const summary = await summaryFor(booking.id)
    if (!summary) return error(500, `no case summary for ${booking.id}`)
    const refused = caseRuleProblem(summary, 'loan_submitted', null)
    if (refused) return error(409, refused)
    const at = stamp()
    const occurredAt = occurredAtFor(occurredOn, at, await db.eventsForBooking(booking.id))
    const application: LoanApplication = {
      id: newId('APP'),
      bookingId: booking.id,
      bank: bank.trim(),
      banker: banker.trim()
    }
    const event: CaseEvent = {
      id: newId('EV'),
      bookingId: booking.id,
      applicationId: application.id,
      track: 'loan',
      kind: 'loan_submitted',
      occurredAt,
      recordedAt: at,
      reportedBy: profile.name,
      verifiedBy: profile.name,
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: null,
      note: note?.trim() || null
    }
    // A retried submission meets the first one's application under the database's per-booking lock;
    // a bank that rejected can be tried again.
    await db.insertApplication(application, event)
    return { application, event }
  }

  const canAccess = async (booking: Booking, profile: StaffProfile): Promise<boolean> =>
    canAccessBooking(booking, profile, createAssignmentAccessContext(await db.caseData(), today()))

  /**
   * Turns a Jev extraction into a provisional event, or `null` for `no_update`
   * and on a closed booking, which takes no more updates. Judged on the case as
   * it stands now: a bank may have been added or decided while Jev was reading.
   * `reason` says why a loan update went to no bank.
   */
  const proposalEvent = async (
    extraction: Extraction,
    message: Message
  ): Promise<{ event: CaseEvent | null; reason: string | null }> => {
    const data = await db.caseData()
    const summary = summarizeCases(data, today()).find((s) => s.bookingId === message.bookingId)
    if (!summary || isClosed(summary) || extraction.event.value === 'no_update') return { event: null, reason: null }
    const applications = data.applications.filter((a) => a.bookingId === message.bookingId)
    const proposal = proposalFromExtraction(extraction, message, summary, applications)
    return proposal
      ? { event: { ...proposal, id: newId('EV'), recordedAt: stamp() }, reason: null }
      : { event: null, reason: noBankReason(message, applications, summary, extraction.event.value) }
  }

  /** `value` for a person who may still open the case: it can pass to another desk while Jev is reading. */
  const ifStillTheirs = async <T>(value: T | null, booking: Booking, profile: StaffProfile) =>
    value && (await canAccess(booking, profile)) ? value : null

  /** `from` is the email delivery that brought the message, or the person who pasted it. */
  async function recordMessage(booking: Booking, b: MessageInput, from: string | StaffProfile) {
    const deliveryId = typeof from === 'string' ? from : undefined
    // When the message was sent, not when it was pasted in: Jev reads reply
    // speed from the gaps between messages. Stored in +08:00 like the rest.
    const now = stamp()
    let sentAt = now
    if (b.sentAt != null) {
      const sent = Date.parse(b.sentAt)
      const ahead = msAheadOf(sent, now)
      if (ahead > CLOCK_SKEW_MS) return error(400, `sentAt cannot be in the future (now is ${now})`)
      if (sent < Date.parse(`${booking.bookingDate}T00:00:00+08:00`)) {
        return error(400, `sentAt cannot be before the booking date (${booking.bookingDate})`)
      }
      sentAt = ahead > 0 ? now : isoDateTime(new Date(sent))
    }
    const summary = await summaryFor(booking.id)
    if (!summary) return error(500, `no case summary for ${booking.id}`)
    const message: Message = {
      id: newId('MSG'),
      bookingId: booking.id,
      senderRole: b.senderRole,
      senderName: b.senderName.trim(),
      language: detectLanguage(b.body),
      sentAt,
      body: b.body.trim(),
      channel: b.channel ?? (deliveryId ? 'email' : 'manual'),
      origin: 'live'
    }
    if ((await db.insertMessage(message, deliveryId)) === false) {
      return deliveryId?.startsWith('held:')
        ? error(409, 'This email is no longer held. Refresh the list.')
        : json({ ok: true })
    }
    const propose = async () => {
      const extraction = await jev.extract({ message, summary })
      const { event, reason } = await proposalEvent(extraction, message)
      // A person may have recorded this message by hand while Jev was reading it.
      const saved = event && (await db.replaceProposal(message.id, event, 'if-empty'))
      return { message, extraction, event: saved, reason }
    }
    if (typeof from !== 'string') {
      const read = await propose()
      return json({
        ...read,
        event: await ifStillTheirs(read.event, booking, from),
        reason: await ifStillTheirs(read.reason, booking, from)
      })
    }
    setTimeout(() => {
      void propose().catch(() => console.error('email intake: proposal failed'))
    }, 0)
    return json({ ok: true })
  }

  const pipeline = createDocumentPipeline({ db, assistant: options.assistant, occurredAtFor })
  const useWaitingPapers = (bookingId: string) => readWaitingPapers(db, pipeline, bookingId, now)
  const intake = createIntake(
    db,
    now,
    SENDER_ROLES,
    MAX_NAME,
    MAX_MESSAGE_BODY,
    recordMessage,
    options.emailIntakeKey,
    { assistant: options.assistant }
  )
  const whatsapp = createWhatsappIntake({
    db,
    now,
    intake: documentIntake({ db, now, canAccess, pipeline }).intake,
    summaryFor,
    record: recordMessage,
    maxBody: MAX_MESSAGE_BODY,
    key: options.whatsappIntakeKey,
    bookings: options.whatsappBookings
  })
  const flow = flowRoutes({
    db,
    today,
    stamp,
    maxName: MAX_NAME,
    canAccess,
    summaryFor,
    caseRuleProblem,
    occurredAtFor,
    recordApplication,
    useWaitingPapers
  })
  const routes: [string, string, Handler][] = [
    ...connections.routes,
    ...intake.routes,
    ['GET', '/api/snapshot/version', async () => json({ version: db.snapshotVersion?.() })],
    // Page loads ask for the say line, so these routes keep their own limit and never use up Ask Mortar AI's.
    ...assistRoutes({ db, assistant: options.assistant, today, canAccess, summaryFor }),
    ...chatRoutes(db, now, today),
    ...flow.routes,
    ...documentRoutes({
      db,
      now,
      canAccess,
      summaryFor,
      pipeline,
      canUndo: coreCanUndo,
      rules: {
        // A pass is recorded only through POST /api/events, which names its desk; a document link has no desk to give.
        eventKinds: EVENT_KINDS.filter((kind) => kind !== 'passed_to'),
        documentKinds: DOCUMENT_KINDS,
        needsApplication: NEEDS_APPLICATION,
        maxName: MAX_NAME,
        caseRuleProblem,
        occurredOnProblem: (occurredOn, booking) => occurredOnProblem(occurredOn, booking, today()),
        occurredAtFor
      }
    }),
    [
      'PATCH',
      '/api/assistant/actions/:id',
      async ({ req, params, profile }) => {
        const input = await body(req)
        if (!input) return error(400, 'Invalid JSON body')
        const keys = Object.keys(input)
        if (keys.length !== 1 || keys[0] !== 'dueOn') return error(400, 'Only the due date can be changed.')
        return actions.setDueOn(params.id, profile, input.dueOn)
      }
    ],
    [
      'POST',
      '/api/assistant/actions/:id/approve',
      async ({ req, params, profile }) => {
        const shown = (await body(req))?.dueOn
        return actions.approve(params.id, profile, undefined, typeof shown === 'string' ? shown : undefined)
      }
    ],
    ['POST', '/api/assistant/actions/:id/cancel', ({ params, profile }) => actions.cancel(params.id, profile)],
    ['POST', '/api/assistant', (ctx) => assistant(ctx)],
    [
      'POST',
      '/api/assistant/stream',
      async ({ req, profile }) => assistant.stream?.({ req, profile }) ?? json({ error: 'stream unavailable' }, 500)
    ],
    [
      'GET',
      '/api/health',
      async () => {
        let dbOk = true
        let jevAnswers: number | null = null
        try {
          await db.ping()
          jevAnswers = await db.jevAnswerCount()
        } catch {
          dbOk = false
        }
        const [channel, agent, slackConfig, email, signIn] = await Promise.allSettled([
          connections.webhook(),
          connections.resolveMcp(),
          connections.resolveSlack(),
          intake.enabled(),
          connections.enabled()
        ])
        return json({
          ok: dbOk,
          db: dbOk,
          jev: Boolean(options.jevAvailable),
          // Whether Ask MortarAI can reach a model at all, and which provider
          // and model it is. Never the key, and never the address.
          assistant: Boolean(aiTarget),
          aiProvider: aiTarget ? { name: aiTarget.provider, model: aiTarget.model } : null,
          channelSummary: channel.status === 'fulfilled' && Boolean(channel.value),
          mcpSignIn: signIn.status === 'fulfilled' && signIn.value,
          mcp: agent.status === 'fulfilled' && Boolean(agent.value),
          emailIntake: email.status === 'fulfilled' && email.value,
          slackAssistant: slackConfig.status === 'fulfilled' && Boolean(slackConfig.value),
          jevAnswers,
          jevLastError: options.jevLastError?.() ?? null,
          commit: options.commit ?? null
        })
      }
    ],
    ['GET', '/api/snapshot', async () => json(await db.snapshot())],
    [
      'GET',
      '/api/brief',
      async ({ url, profile }) => {
        if (!db.briefVisits) return error(503, 'the brief is not configured on this server')
        const at = now()
        const snapshot = scopeSnapshot(await db.snapshot(), profile)
        const firstSince = startOfYesterday(at)
        // Read before the visit is counted, so a failure here loses no change from the brief.
        const ready = await flow.readyEmails(snapshot, profile)
        // `peek` reads the brief again after the records change, without counting a visit.
        const visit = url.searchParams.has('peek')
          ? ((await db.briefVisits.read(profile.id)) ?? { since: firstSince, first: true })
          : await db.briefVisits.open(profile.id, at, firstSince)
        return json({ first: visit.first, rows: briefRows(snapshot, visit.since, at), ready })
      }
    ],
    [
      'GET',
      '/api/settings',
      async () => json({ settings: (await db.getProjectSettings()) ?? DEFAULT_PROJECT_SETTINGS })
    ],
    [
      'PUT',
      '/api/settings',
      async ({ req, profile }) => {
        if (profile.persona !== 'manager') return error(403, 'manager profile required')
        const b = await body(req)
        if (!b) return error(400, 'expected a JSON object body')
        const settings = normalizeProjectSettings(b.settings)
        if (!settings) return error(400, 'settings are invalid')
        await db.setProjectSettings(settings)
        return json({ settings })
      }
    ],
    [
      'GET',
      '/api/inventory',
      async () => {
        const snapshot = await db.snapshot()
        const held = snapshot.bookings
          .filter(
            (booking) =>
              !snapshot.events.some(
                (event) =>
                  event.bookingId === booking.id &&
                  ['cancelled', 'lapsed'].includes(event.kind) &&
                  event.status === 'confirmed'
              )
          )
          .map(({ project, unit }) => ({ project, unit }))
        return json({ held })
      }
    ],
    [
      'POST',
      '/api/messages',
      async ({ req, profile }) => {
        const b = await body(req)
        if (!b) return error(400, 'expected a JSON object body')
        if (!isString(b.bookingId)) return error(400, 'bookingId is required')
        if (!isOneOf(b.senderRole, SENDER_ROLES))
          return error(400, `senderRole must be one of: ${SENDER_ROLES.join(', ')}`)
        if (!isString(b.senderName)) return error(400, 'senderName is required')
        const senderNameTooLong = tooLong('senderName', b.senderName, MAX_NAME)
        if (senderNameTooLong) return senderNameTooLong
        if (!isString(b.body)) return error(400, 'body is required')
        const bodyTooLong = tooLong('body', b.body, MAX_MESSAGE_BODY)
        if (bodyTooLong) return bodyTooLong
        if (b.sentAt != null && !isIsoDateTime(b.sentAt))
          return error(400, 'sentAt must be a date-time with an offset, e.g. 2026-09-17T21:05:00+08:00')
        const booking = await db.getBooking(b.bookingId)
        if (!booking) return error(404, `booking ${b.bookingId} not found`)
        if (!(await canAccess(booking, profile))) return error(404, `booking ${b.bookingId} not found`)
        return recordMessage(
          booking,
          {
            senderRole: b.senderRole,
            senderName: b.senderName,
            body: b.body,
            sentAt: b.sentAt as string | undefined
          },
          profile
        )
      }
    ],
    [
      'POST',
      '/api/messages/:id/extract',
      async ({ params, profile }) => {
        const message = await db.getMessage(params.id)
        const booking = message && (await db.getBooking(message.bookingId))
        if (!message || !booking) return error(404, `message ${params.id} not found`)
        const summary = await summaryFor(message.bookingId)
        if (!summary) return error(500, `no case summary for ${message.bookingId}`)
        // Jev first, outside any transaction: the call takes seconds. The swap
        // of the old proposal for the new one is then one step per message.
        const extraction = await jev.extract({ message, summary })
        const event = await db.replaceProposal(message.id, (await proposalEvent(extraction, message)).event)
        return json({ extraction, event: await ifStillTheirs(event, booking, profile) })
      }
    ],
    [
      'POST',
      '/api/events',
      async ({ req, profile }) => {
        const b = await body(req)
        if (!b) return error(400, 'expected a JSON object body')
        if (!isString(b.bookingId)) return error(400, 'bookingId is required')
        if (!isOneOf(b.track, TRACKS)) return error(400, `track must be one of: ${TRACKS.join(', ')}`)
        if (!isOneOf(b.kind, EVENT_KINDS)) return error(400, `kind must be one of: ${EVENT_KINDS.join(', ')}`)
        // A submission needs its application row; that route writes both together.
        if (b.kind === 'loan_submitted')
          return error(400, 'loan_submitted is recorded through POST /api/applications, which creates the application')
        // The import writes the one booked event a booking carries.
        if (b.kind === 'booked') return error(400, 'A booking is recorded by importing it, not as an update.')
        if (b.document != null && !isOneOf(b.document, DOCUMENT_KINDS))
          return error(400, `document must be one of: ${DOCUMENT_KINDS.join(', ')}`)
        if (b.note != null && typeof b.note !== 'string') return error(400, 'note must be a string')
        if (typeof b.note === 'string') {
          const noteTooLong = tooLong('note', b.note, MAX_NAME)
          if (noteTooLong) return noteTooLong
        }
        // A pass names the desk it goes to and says why; the server writes the note's wording.
        let passNoteText: string | null = null
        if (b.kind === 'passed_to') {
          if (!isOneOf(b.targetDesk, PASS_DESKS))
            return error(400, `targetDesk must be one of: ${PASS_DESKS.join(', ')}`)
          const reason = typeof b.note === 'string' ? b.note.trim() : ''
          if (!reason) return error(400, 'Say why you are passing this case on.')
          if (reason.length > PASS_NOTE_MAX) return error(400, `The note must be ${PASS_NOTE_MAX} characters or fewer.`)
          passNoteText = passNote(profile.persona, b.targetDesk, reason)
        }
        if (b.applicationId != null && !isString(b.applicationId))
          return error(400, 'applicationId must be a non-empty string')
        if (b.applicationId == null && NEEDS_APPLICATION.has(b.kind))
          return error(
            400,
            'A loan approval, rejection or valuation shortfall must say which bank application it is for.'
          )
        if (b.occurredOn != null && !isIsoDate(b.occurredOn)) return error(400, 'occurredOn must be a YYYY-MM-DD date')
        if (!isString(b.reportedBy)) return error(400, 'reportedBy is required')
        const reportedByTooLong = tooLong('reportedBy', b.reportedBy, MAX_NAME)
        if (reportedByTooLong) return reportedByTooLong
        const booking = await db.getBooking(b.bookingId)
        if (!booking) return error(404, `booking ${b.bookingId} not found`)
        if (!(await canAccess(booking, profile))) return error(404, `booking ${b.bookingId} not found`)
        const applicationId = (b.applicationId as string | undefined) ?? null
        if (applicationId !== null) {
          const application = await db.getApplication(applicationId)
          if (!application || application.bookingId !== booking.id)
            return error(400, `applicationId ${applicationId} is not a loan application on ${booking.id}`)
        }
        // Recorded from a message whose bank was unclear: the update belongs to that message, once.
        const messageId = (b.messageId as string | undefined) ?? null
        if (messageId !== null) {
          if (!isString(messageId) || b.track !== 'loan' || !MESSAGE_LOAN_KINDS.has(b.kind))
            return error(400, 'messageId goes with a loan update read from a message')
          if ((await db.getMessage(messageId))?.bookingId !== booking.id)
            return error(400, `messageId ${messageId} is not a message on ${booking.id}`)
        }
        // A pass is stamped by the server: a back-dated one would sort before a later stage event and be void.
        const occurredOn = b.kind === 'passed_to' ? null : ((b.occurredOn as IsoDate | undefined) ?? null)
        const problem = occurredOn === null ? null : occurredOnProblem(occurredOn, booking, today())
        if (problem) return error(400, problem)
        const summary = await summaryFor(booking.id)
        if (!summary) return error(500, `no case summary for ${booking.id}`)
        const refused = caseRuleProblem(summary, b.kind, applicationId)
        if (refused) return error(409, refused)
        if (b.kind === 'passed_to') {
          if (summary.stage === 'disbursed') return error(409, 'This booking is disbursed, so it cannot be passed on.')
          if (summary.spaSigned) return error(409, 'This booking is SPA signed, so it cannot be passed on.')
          const holder = currentCaseAssignee(booking, summary)
          if (holder && PERSONA_DESK[holder.persona] === b.targetDesk)
            return error(400, 'This case is already on that desk.')
          const receiver = currentCaseAssignee(booking, { ...summary, passedTo: b.targetDesk as PassDesk })
          if (!receiver) return error(409, 'No one on that desk covers this booking, so it cannot be passed there.')
        }
        if (b.kind === 'loan_agreement_signed' || b.kind === 'disbursed') {
          const noSpa = signedSpaProblem(b.kind, booking.id, (await db.caseData()).events)
          if (noSpa) return error(400, noSpa)
        }
        const now = stamp()
        const occurredAt = occurredAtFor(occurredOn, now, await db.eventsForBooking(booking.id))
        const event: CaseEvent = {
          id: newId('EV'),
          bookingId: booking.id,
          applicationId,
          track: b.track,
          kind: b.kind,
          occurredAt,
          recordedAt: now,
          reportedBy: profile.name,
          verifiedBy: profile.name,
          status: 'confirmed',
          source: 'staff',
          messageId,
          document: (b.document as DocumentKind | undefined) ?? null,
          note: passNoteText ?? (b.note as string | undefined) ?? null,
          ...(passNoteText ? { targetDesk: b.targetDesk as PassDesk } : {})
        }
        try {
          if (messageId === null) await db.insertEvent(event)
          else if (!(await db.replaceProposal(messageId, event)))
            return error(409, 'This message already has an update on record.')
        } catch (e) {
          if (e instanceof SpaOnRecordError) return error(409, e.message)
          throw e
        }
        if (event.kind === 'spa_signed') await useWaitingPapers(booking.id)
        return json(event)
      }
    ],
    [
      'POST',
      '/api/applications',
      async ({ req, profile }) => {
        const b = await body(req)
        if (!b) return error(400, 'expected a JSON object body')
        if (!isString(b.bookingId)) return error(400, 'bookingId is required')
        if (!isString(b.bank)) return error(400, 'bank is required')
        const bankTooLong = tooLong('bank', b.bank, MAX_NAME)
        if (bankTooLong) return bankTooLong
        if (!isString(b.banker)) return error(400, 'banker is required')
        const bankerTooLong = tooLong('banker', b.banker, MAX_NAME)
        if (bankerTooLong) return bankerTooLong
        if (b.note != null && typeof b.note !== 'string') return error(400, 'note must be a string')
        if (typeof b.note === 'string') {
          const noteTooLong = tooLong('note', b.note, MAX_NAME)
          if (noteTooLong) return noteTooLong
        }
        if (b.occurredOn != null && !isIsoDate(b.occurredOn)) return error(400, 'occurredOn must be a YYYY-MM-DD date')
        if (!isString(b.reportedBy)) return error(400, 'reportedBy is required')
        const reportedByTooLong = tooLong('reportedBy', b.reportedBy, MAX_NAME)
        if (reportedByTooLong) return reportedByTooLong
        const booking = await db.getBooking(b.bookingId)
        if (!booking) return error(404, `booking ${b.bookingId} not found`)
        if (!(await canAccess(booking, profile))) return error(404, `booking ${b.bookingId} not found`)
        const occurredOn = (b.occurredOn as IsoDate | undefined) ?? null
        const problem = occurredOn === null ? null : occurredOnProblem(occurredOn, booking, today())
        if (problem) return error(400, problem)
        let recorded
        try {
          recorded = await recordApplication(
            booking,
            profile,
            b.bank,
            b.banker,
            occurredOn,
            (b.note as string | undefined) ?? null
          )
        } catch (e) {
          if (e instanceof OpenApplicationError) {
            return error(409, `${e.bank} already has an application waiting on this booking.`)
          }
          throw e
        }
        if (recorded instanceof Response) return recorded
        const { application, event } = recorded
        await useWaitingPapers(booking.id)
        return json({ application, event })
      }
    ],
    [
      'POST',
      '/api/events/:id/review',
      async ({ req, params, profile }) => {
        const b = await body(req)
        if (!b) return error(400, 'expected a JSON object body')
        if (!isOneOf(b.decision, Object.keys(REVIEW_DECISIONS)))
          return error(400, 'decision must be one of: confirm, dispute, dismiss')
        if (!isString(b.reviewer)) return error(400, 'reviewer is required')
        const reviewerTooLong = tooLong('reviewer', b.reviewer, MAX_NAME)
        if (reviewerTooLong) return reviewerTooLong
        const status = REVIEW_DECISIONS[b.decision as keyof typeof REVIEW_DECISIONS]
        const current = await db.getEvent(params.id)
        if (!current) return error(404, `event ${params.id} not found`)
        const booking = await db.getBooking(current.bookingId)
        if (!booking || !(await canAccess(booking, profile))) return error(404, `event ${params.id} not found`)
        // A confirmed appointment must say which day, or the Legal queue and the stall rule go blind.
        let note: string | undefined
        if (status === 'confirmed' && isPendingProposal(current) && current.kind === 'spa_appointment_set') {
          if (!isIsoDate(b.appointmentOn)) return error(400, 'appointmentOn must be a YYYY-MM-DD date')
          if (b.appointmentOn < booking.bookingDate)
            return error(400, `appointmentOn cannot be before the booking date (${booking.bookingDate})`)
          note = [`Appointment On ${b.appointmentOn}`, current.note].filter(Boolean).join(' · ')
        }
        if (status === 'confirmed' && isPendingProposal(current)) {
          // Confirming writes the proposal into the case, so the case rules apply
          // as they do to an update recorded by hand.
          const summary = await summaryFor(current.bookingId)
          if (!summary) return error(500, `no case summary for ${current.bookingId}`)
          const refused = confirmProblem(summary, current)
          if (refused) return error(409, refused)
        }
        try {
          // The database checks the proposal is still waiting, under a row lock,
          // and keeps the change in `event_reviews`.
          // A dismissed document proposal frees its file; its 72 h clock starts now, on the real clock,
          // written in the same transaction as the dismissal.
          const event = await db.reviewEvent(
            params.id,
            status,
            profile.name,
            stamp(),
            note,
            (options.now?.() ?? new Date()).toISOString()
          )
          if (!event) return error(404, `event ${params.id} not found`)
          if (status === 'confirmed') await useWaitingPapers(event.bookingId)
          return json(event)
        } catch (e) {
          if (e instanceof EventSettledError) return error(409, settledMessage(e.event))
          if (e instanceof SpaOnRecordError) return error(409, e.message)
          throw e
        }
      }
    ],
    [
      'POST',
      '/api/bookings/:id/next-action',
      async ({ params, profile }) => {
        const booking = await db.getBooking(params.id)
        if (!booking || !(await canAccess(booking, profile))) return error(404, `booking ${params.id} not found`)
        const summary = await summaryFor(params.id)
        if (!summary) return error(500, `no case summary for ${params.id}`)
        const recentMessages = (await db.messagesForBooking(params.id)).slice(-3)
        return json(await jev.nextAction({ summary, recentMessages }))
      }
    ],
    [
      'GET',
      '/api/bookings/:id/playbooks',
      async ({ url, params, profile }) => {
        const rawQuery = url.searchParams.get('q')?.trim() ?? ''
        const rawQueryTooLong = tooLong('q', rawQuery, MAX_PLAYBOOK_QUERY)
        if (rawQueryTooLong) return rawQueryTooLong
        const booking = await db.getBooking(params.id)
        if (!booking || !(await canAccess(booking, profile))) return error(404, `booking ${params.id} not found`)
        const summary = await summaryFor(params.id)
        if (!summary) return error(500, `no case summary for ${params.id}`)
        const query = rawQuery || defaultPlaybookQuery(summary)
        const candidates = searchPlaybooks(await db.listPlaybooks(), query)
        return json(await jev.rankPlaybooks({ summary, query, candidates }))
      }
    ],
    [
      'GET',
      '/api/bookings/:id/whatsapp',
      async ({ url, params, profile }) => {
        const booking = await db.getBooking(params.id)
        if (!booking || !(await canAccess(booking, profile))) return error(404, `booking ${params.id} not found`)
        const kind = url.searchParams.get('kind')
        const lang = url.searchParams.get('lang')
        const wantsSay = kind === 'say'
        // lang is en or ms for every kind; the say line is worked out on the server, so it may leave lang out.
        const langOk = lang === 'en' || lang === 'ms' || (wantsSay && lang === null)
        if ((kind !== 'papers' && kind !== 'followup' && kind !== 'say') || !langOk) {
          return error(400, 'kind must be papers, followup or say and lang must be en or ms')
        }
        // A phone that cannot be used ends the request first, before anything reads the case; the raw value is never logged.
        const digits = buyerDigits(booking.buyer.phone)
        if (!digits) return error(400, 'the buyer phone number cannot be used for WhatsApp')
        // One read, so the summary and the papers on file describe the same moment. The booking exists, so it has one.
        const data = await db.caseData()
        const summary = summarizeCases(data, today()).find((s) => s.bookingId === booking.id)!
        // `say` is the case's own next-action line, worked out here from the case; nothing in the text comes from the client.
        const sayLine = wantsSay
          ? ruleSayForBuyer({
              booking,
              summary,
              today: today(),
              facts: factsFor(await tellContext(db, profile, today()), booking.id, today())
            })
          : null
        if (wantsSay && !sayLine) return error(400, 'there is nothing to say to the buyer')
        const draft = wantsSay
          ? { to: 'buyer' as const, text: sayLine! }
          : kind === 'papers'
            ? papersRequestDraft(
                booking,
                usualPapers(
                  booking,
                  summary,
                  data.events.filter((e) => e.bookingId === booking.id)
                )
                  .filter((p) => p.state === 'needed')
                  .map((p) => p.document),
                lang as 'en' | 'ms'
              )
            : followUpDraft(
                { booking, summary, applications: data.applications.filter((a) => a.bookingId === booking.id) },
                lang as 'en' | 'ms'
              )
        if (!draft || draft.to !== 'buyer') return error(400, 'there is no message for the buyer')
        // The raw phone stays in this handler; it is never logged or put in an error.
        return new Response(null, {
          status: 302,
          headers: {
            location: `https://wa.me/${digits}?text=${encodeURIComponent(draft.text)}`,
            'cache-control': 'private, no-store',
            'referrer-policy': 'no-referrer'
          }
        })
      }
    ],
    [
      'GET',
      '/api/bookings/:id/signals',
      async ({ params, profile }) => {
        const booking = await db.getBooking(params.id)
        if (!booking || !(await canAccess(booking, profile))) return error(404, `booking ${params.id} not found`)
        // A WhatsApp message is the buyer's own words but never a reading of them.
        const messages = (await db.messagesForBooking(params.id)).filter((m) => m.channel !== 'whatsapp')
        // Signals read the buyer's messages only; an empty history is not a
        // Jev job, so the route 404s instead of scoring silence as unresponsive.
        if (!messages.some((m) => m.senderRole === 'buyer')) {
          return error(404, `booking ${params.id} has no buyer messages`)
        }
        return json(await jev.signals({ bookingId: params.id, messages }))
      }
    ],
    [
      'DELETE',
      '/api/bookings/:id',
      async ({ req, params, profile }) => {
        const b = await body(req)
        if (!b) return error(400, 'expected a JSON object body')
        if (!isString(b.reportedBy)) return error(400, 'reportedBy is required')
        const reportedByTooLong = tooLong('reportedBy', b.reportedBy, MAX_NAME)
        if (reportedByTooLong) return reportedByTooLong
        const booking = await db.getBooking(params.id)
        if (!booking || !(await canAccess(booking, profile))) return error(404, `booking ${params.id} not found`)
        try {
          const removed = await db.deleteBooking(params.id, profile.name, stamp())
          if (!removed) return error(404, `booking ${params.id} not found`)
          return json({ removed: params.id })
        } catch (e) {
          if (e instanceof BookingMovedOnError) return error(409, e.message)
          throw e
        }
      }
    ],
    [
      'POST',
      '/api/bookings/import',
      async ({ req, profile }) => {
        if (profile.persona !== 'sales-admin' && profile.persona !== 'manager')
          return error(403, 'booking imports require Sales Admin or Manager access')
        const b = await body(req)
        if (!b) return error(400, 'expected a JSON object body')
        if (!Array.isArray(b.bookings) || b.bookings.length === 0)
          return error(400, 'bookings must be a non-empty array')
        if (b.bookings.length > MAX_IMPORT_ROWS) return error(400, `at most ${MAX_IMPORT_ROWS} bookings per import`)
        if (!isString(b.reportedBy)) return error(400, 'reportedBy is required')
        const reportedByTooLong = tooLong('reportedBy', b.reportedBy, MAX_NAME)
        if (reportedByTooLong) return reportedByTooLong
        const problems = b.bookings.flatMap((draft, i) =>
          checkBookingDraft(draft, today()).map((p) => `row ${i + 1}: ${p}`)
        )
        if (problems.length > 0) return error(400, problems.slice(0, 5).join('; '))
        const drafts = b.bookings.map(cleanDraft).map((draft) => ({
          ...draft,
          // Sales staff can only create bookings for themselves. The manager
          // imports on behalf of the sales owner selected in the sheet.
          salesOwner: profile.persona === 'sales-admin' ? profile.name : draft.salesOwner
        }))
        // Units in the layout are written its way, so the held-unit checks below
        // compare like with like; a label the numbering would not write is refused.
        const settings = normalizeProjectSettings(await db.getProjectSettings()) ?? DEFAULT_PROJECT_SETTINGS
        for (const [i, draft] of drafts.entries()) {
          const placed = layoutUnit(draft.unit, settings)
          if ('problem' in placed) return error(400, `row ${i + 1}: ${placed.problem}`)
          draft.unit = placed.code
        }

        const inBatch = new Set<string>()
        for (const draft of drafts) {
          if (!DEMO_PROFILES.some((staff) => staff.persona === 'sales-admin' && staff.name === draft.salesOwner))
            return error(400, 'salesOwner must name an available sales profile')
          const key = unitKey(draft.project, draft.unit)
          if (inBatch.has(key)) return error(409, `unit ${draft.unit} appears twice in the import`)
          inBatch.add(key)
        }

        const reportedBy = profile.name
        const source = isString(b.source) ? b.source.trim().slice(0, 120) : null
        const note = source ? `Imported From ${source}` : 'Imported From A Booking Sheet'
        const recordedAt = stamp()
        const importId = newId('IMP')
        try {
          // The database refuses a unit an open booking holds (a cancelled or
          // lapsed one is back on sale), under the lock the insert takes, so an
          // import landing meanwhile is seen too. The browser checks as well.
          const bookings = await db.importBookings(
            { id: importId, source, reportedBy, createdAt: recordedAt },
            drafts,
            (booking) => ({
              id: newId('EV'),
              bookingId: booking.id,
              applicationId: null,
              track: 'sales',
              kind: 'booked',
              occurredAt: `${booking.bookingDate}T09:00:00+08:00`,
              recordedAt,
              reportedBy,
              verifiedBy: reportedBy,
              status: 'confirmed',
              source: 'staff',
              messageId: null,
              document: null,
              note
            })
          )
          return json({ importId, bookings: bookings.map(withMaskedContact) })
        } catch (e) {
          if (e instanceof UnitHeldError) return error(409, `unit ${e.unit} is already held by another booking`)
          throw e
        }
      }
    ],
    [
      'POST',
      '/api/imports/:id/undo',
      async ({ req, params, profile }) => {
        const b = await body(req)
        if (!b) return error(400, 'expected a JSON object body')
        if (!isString(b.reportedBy)) return error(400, 'reportedBy is required')
        const reportedByTooLong = tooLong('reportedBy', b.reportedBy, MAX_NAME)
        if (reportedByTooLong) return reportedByTooLong
        try {
          if (!(await db.canUndoImport(params.id, profile))) return error(404, `import ${params.id} not found`)
          const result = await db.undoImport(params.id, profile.name, stamp())
          if (!result) return error(404, `import ${params.id} not found or already undone`)
          return json(result)
        } catch (e) {
          if (e instanceof ImportMovedOnError) return error(409, e.message)
          throw e
        }
      }
    ],
    [
      'POST',
      '/api/tasks',
      async ({ req, profile }) => {
        const b = await body(req)
        if (!b) return error(400, 'expected a JSON object body')
        if (!isString(b.bookingId)) return error(400, 'bookingId is required')
        if (!isOneOf(b.action, NEXT_ACTIONS)) return error(400, `action must be one of: ${NEXT_ACTIONS.join(', ')}`)
        if (!isString(b.title)) return error(400, 'title is required')
        const titleTooLong = tooLong('title', b.title, MAX_NAME)
        if (titleTooLong) return titleTooLong
        if (!isOneOf(b.ownerRole, OWNER_ROLES)) return error(400, `ownerRole must be one of: ${OWNER_ROLES.join(', ')}`)
        if (!isString(b.ownerName)) return error(400, 'ownerName is required')
        const ownerNameTooLong = tooLong('ownerName', b.ownerName, MAX_NAME)
        if (ownerNameTooLong) return ownerNameTooLong
        if (!isIsoDate(b.dueOn)) return error(400, 'dueOn must be a YYYY-MM-DD date')
        if (!isOneOf(b.origin, ['jev', 'staff'] as const)) return error(400, "origin must be 'jev' or 'staff'")
        if (b.managerFlaggedBy && profile.persona !== 'manager')
          return error(403, 'manager profile required to flag a task')
        const booking = await db.getBooking(b.bookingId)
        if (!booking || !(await canAccess(booking, profile))) return error(404, `booking ${b.bookingId} not found`)
        const managerFlaggedBy = b.managerFlaggedBy ? (profile.persona === 'manager' ? profile.name : null) : null
        let ownerRole = b.ownerRole
        let ownerName = b.ownerName.trim()
        if (managerFlaggedBy) {
          const summary = await summaryFor(booking.id)
          const recipient = summary ? currentCaseAssignee(booking, summary) : null
          const expectedRole =
            recipient?.persona === 'legal-admin'
              ? 'legal'
              : recipient?.persona === 'loan-admin'
                ? 'loan_admin'
                : 'sales_admin'
          if (
            !recipient ||
            !summary ||
            b.action !== ballInCourt(summary).nextMove ||
            ownerName !== recipient.name ||
            (ownerRole === 'sales' ? 'sales_admin' : ownerRole) !== expectedRole
          )
            return error(409, 'Case responsibility changed. Refresh the case before sending this follow-up.')
          ownerRole = expectedRole
          ownerName = recipient.name
        }
        const task: Task = {
          id: newId('TSK'),
          bookingId: b.bookingId,
          action: b.action,
          title: b.title.trim(),
          ownerRole,
          ownerName,
          dueOn: b.dueOn,
          status: 'open',
          origin: b.origin,
          createdAt: stamp(),
          completedAt: null,
          managerFlaggedBy
        }
        try {
          return json(managerFlaggedBy ? await db.flagManagerTask(task) : await db.insertTask(task))
        } catch (e) {
          if (e instanceof TaskAssignmentChangedError) return error(409, e.message)
          throw e
        }
      }
    ],
    [
      'PATCH',
      '/api/tasks/:id',
      async ({ req, params, profile }) => {
        const current = (await db.snapshot()).tasks.find((candidate) => candidate.id === params.id)
        const booking = current ? await db.getBooking(current.bookingId) : null
        if (!current || !booking || !(await canAccess(booking, profile)))
          return error(404, `task ${params.id} not found`)
        if (!canManageTaskStatus(current, profile))
          return error(403, 'only the task owner or a manager can change its status')
        const b = await body(req)
        if (!b) return error(400, 'expected a JSON object body')
        if (!isOneOf(b.status, TASK_STATUSES)) return error(400, `status must be one of: ${TASK_STATUSES.join(', ')}`)
        // The close-out: what happened, in one line, and a next date when the
        // chase goes on. Both belong to completing a task, never to the others.
        if ((b.result != null || b.followUpOn != null) && b.status !== 'done')
          return error(400, 'result and followUpOn close out a task, so they need status done')
        if (b.result != null && !isString(b.result)) return error(400, 'result must be a non-empty string')
        if (typeof b.result === 'string') {
          const resultTooLong = tooLong('result', b.result, MAX_NAME)
          if (resultTooLong) return resultTooLong
        }
        if (b.followUpOn != null && !isIsoDate(b.followUpOn)) return error(400, 'followUpOn must be a YYYY-MM-DD date')
        if (typeof b.followUpOn === 'string' && b.followUpOn < today())
          return error(400, `followUpOn cannot be before today (${today()})`)
        // A task closes out once: a second close-out would raise a second
        // follow-up, and a repeated done would wipe what the first one said.
        if ((b.result != null || b.followUpOn != null) && current.status !== 'open')
          return error(409, 'This task is already closed. Refresh to see its close-out.')
        if (b.status === 'done' && current.status === 'done') return json(current)
        const now = stamp()
        const completedAt = b.status === 'done' ? now : null
        const result = typeof b.result === 'string' ? b.result.trim() : null
        // A chase that produced nothing stays a dated task on the same desk, so
        // the booking stays on its owner's Today rather than dropping off it.
        const followUp: Task | null =
          typeof b.followUpOn === 'string'
            ? {
                id: newId('TSK'),
                bookingId: current.bookingId,
                action: current.action,
                title: current.title,
                ownerRole: current.ownerRole,
                ownerName: current.ownerName,
                dueOn: b.followUpOn,
                status: 'open',
                origin: 'staff',
                createdAt: now,
                completedAt: null,
                managerFlaggedBy: null
              }
            : null
        // The check above read the task before this write; another close-out
        // may have landed since, and the database refuses it then.
        let task: Task | null
        try {
          task = await db.updateTaskStatus(params.id, b.status, completedAt, result, followUp)
        } catch (e) {
          if (e instanceof TaskClosedError) return error(409, e.message)
          throw e
        }
        if (!task) return error(404, `task ${params.id} not found`)
        return json(task)
      }
    ],
    [
      'POST',
      '/api/admin/demo/add',
      async ({ profile }) => {
        if (profile.persona !== 'manager') return error(403, 'manager profile required')
        if (options.resetEnabled === false) {
          return error(403, 'Demo Data is turned off on this server (MORTAR_DEMO_RESET=off)')
        }
        if (!options.addDemoData) return error(503, 'Demo Data is not configured on this server')
        try {
          return json(await options.addDemoData())
        } catch (e) {
          if (e instanceof DemoUnitConflictError) return error(409, e.message)
          throw e
        } finally {
          // Demo data is written with its own SQL, past the methods that forget the snapshot.
          db.forgetSnapshot()
        }
      }
    ],
    [
      'POST',
      '/api/admin/demo/delete',
      async ({ req, profile }) => {
        if (profile.persona !== 'manager') return error(403, 'manager profile required')
        if (options.resetEnabled === false) {
          return error(403, 'Demo Data is turned off on this server (MORTAR_DEMO_RESET=off)')
        }
        if (!options.deleteDemoData) return error(503, 'Demo Data is not configured on this server')
        try {
          // Only an exact `true` widens the delete; no body keeps the bookings people added.
          await options.deleteDemoData({ includeAdded: (await body(req))?.includeAdded === true })
        } finally {
          db.forgetSnapshot()
        }
        return json({ ok: true })
      }
    ],
    [
      'POST',
      '/api/admin/summary/send',
      async ({ req, url, profile }) => {
        const channelWebhookUrl = await connections.webhook()
        if (!channelWebhookUrl) return error(404, `no route ${req.method} ${url.pathname}`)
        if (profile.persona !== 'manager') return error(403, 'manager profile required')
        const cooldown = summaryCooldownResponse(now().getTime())
        if (cooldown) return cooldown
        const snapshot = scopeSnapshot(await db.snapshot(), profile)
        const text = summaryText(snapshot)
        const attemptAt = now().getTime()
        // Another request may have posted while the snapshot was loading.
        const latestCooldown = summaryCooldownResponse(attemptAt)
        if (latestCooldown) return latestCooldown
        lastSummaryAttemptAt = attemptAt
        const sent = await connections.postChannel(channelWebhookUrl, text)
        if (sent) return json({ sent: true })
        return json({ sent: false, error: 'Could not post the weekly summary to the team channel. Try again.' })
      }
    ],
    [
      'GET',
      '/api/renovation-packages',
      async () => {
        if (!db.renovation) return json({ packages: [] })
        return json({ packages: await db.renovation.list() })
      }
    ],
    [
      'PUT',
      '/api/renovation-packages',
      async ({ req, profile }) => {
        if (profile.persona !== 'manager') return error(403, 'manager profile required')
        if (!db.renovation) return error(503, 'renovation packages are not configured on this server')
        const b = await body(req)
        if (!b || !Array.isArray(b.packages)) return error(400, 'packages must be an array')
        if (b.packages.length > MAX_RENOVATION_PACKAGES)
          return error(400, `at most ${MAX_RENOVATION_PACKAGES} packages`)
        const packages: RenovationPackage[] = []
        for (const [i, r] of (b.packages as Record<string, unknown>[]).entries()) {
          const { id, name, priceRm, packId, finishId } = r ?? {}
          if (!isString(id) || !isString(name) || !isString(packId) || !isString(finishId))
            return error(400, `package ${i + 1}: id, name, packId and finishId are required`)
          if (typeof priceRm !== 'number' || !Number.isInteger(priceRm) || priceRm < 0 || priceRm > 100_000_000)
            return error(400, `package ${i + 1}: price must be a whole number of RM, 0 or more`)
          const tooLongName = tooLong('name', name, MAX_NAME)
          if (tooLongName) return tooLongName
          for (const [field, v] of [
            ['id', id],
            ['packId', packId],
            ['finishId', finishId]
          ] as const) {
            const long = tooLong(field, v, MAX_ID)
            if (long) return long
          }
          if ([id, name, packId, finishId].some((v) => NUL.test(v)))
            return error(400, `package ${i + 1}: text cannot contain a NUL character`)
          if (packages.some((p) => p.id === id.trim())) return error(400, `package ${i + 1}: id ${id} is used twice`)
          packages.push({ id: id.trim(), name: name.trim(), priceRm, packId: packId.trim(), finishId: finishId.trim() })
        }
        await db.renovation.replace(packages)
        return json({ packages })
      }
    ],
    [
      'PUT',
      '/api/bookings/:id/renovation',
      async ({ req, profile, params }) => {
        if (profile.persona !== 'sales-admin' && profile.persona !== 'manager')
          return error(403, 'renovation packages are set by Sales Admin or Manager')
        if (!db.renovation) return error(503, 'renovation packages are not configured on this server')
        const booking = await db.getBooking(params.id!)
        if (!booking || !(await canAccess(booking, profile))) return error(404, `booking ${params.id} not found`)
        const b = await body(req)
        if (!b || !('packageId' in b)) return error(400, 'packageId is required (or null for none)')
        const packageId = b.packageId === null ? null : isString(b.packageId) ? b.packageId : undefined
        if (packageId === undefined) return error(400, 'packageId must be a package id or null')
        if (packageId !== null && !(await db.renovation.list()).some((p) => p.id === packageId))
          return error(400, `package ${packageId} does not exist`)
        if (!(await db.renovation.setBookingPackage(params.id!, packageId)))
          return error(404, `booking ${params.id} not found`)
        return json({ id: params.id, renovationPackageId: packageId })
      }
    ],
    [
      'GET',
      '/api/layouts',
      async () => {
        if (!db.layouts) return error(503, 'interior layouts are not configured on this server')
        const [plans, rules, siteUnits] = await Promise.all([
          db.layouts.listPlans(),
          db.layouts.getRules(),
          db.layouts.getSiteUnits()
        ])
        return json({ plans, rules, siteUnits: siteUnits.length })
      }
    ],
    [
      'PUT',
      '/api/layouts/mapping',
      async ({ req, profile }) => {
        if (profile.persona !== 'manager') return error(403, 'manager profile required')
        if (!db.layouts) return error(503, 'interior layouts are not configured on this server')
        const b = await body(req)
        if (!b || !Array.isArray(b.rules)) return error(400, 'rules must be an array')
        if (b.rules.length > MAX_LAYOUT_RULES) return error(400, `at most ${MAX_LAYOUT_RULES} ranges`)
        const rules: { block: string; from: string; to: string; layout: string }[] = []
        for (const [i, r] of (b.rules as Record<string, unknown>[]).entries()) {
          const { block, from, to, layout } = r ?? {}
          if (!isString(block) || !isString(from) || !isString(to) || !isString(layout))
            return error(400, `range ${i + 1}: block, from, to and layout are required`)
          const long = tooLong('block', block, MAX_ID)
          if (long) return long
          if (NUL.test(block)) return error(400, `range ${i + 1}: text cannot contain a NUL character`)
          const a = labelNumber(from)
          const z = labelNumber(to)
          if (a === null || z === null) return error(400, `range ${i + 1}: unit numbers look like 01 or 03A`)
          if (a > z) return error(400, `range ${i + 1}: the first unit must not come after the last`)
          if (!LAYOUT_NAME.test(layout.trim())) return error(400, `range ${i + 1}: layout name is not valid`)
          rules.push({
            block: block.trim().toUpperCase(),
            from: from.trim().toUpperCase(),
            to: to.trim().toUpperCase(),
            layout: layout.trim()
          })
        }
        await db.layouts.setRules(rules)
        return json({ rules })
      }
    ],
    [
      'POST',
      '/api/layouts/site-plan',
      async ({ req, profile }) => {
        if (profile.persona !== 'manager') return error(403, 'manager profile required')
        if (!db.layouts) return error(503, 'interior layouts are not configured on this server')
        const upload = await dxfUpload(req)
        if (upload instanceof Response) return upload
        const plan = parseDrawing(parseSitePlan, upload.text)
        if (plan instanceof Response) return plan
        await db.layouts.setSiteUnits(plan.units)
        const rules = await db.layouts.getRules()
        const kept = plan.units.filter((u) => resolveLayout(u.unit, rules, [])).length
        return json({ found: plan.units.length, kept, warnings: plan.warnings })
      }
    ],
    [
      'POST',
      '/api/layouts/:name/plan',
      async ({ req, profile, params }) => {
        if (profile.persona !== 'manager') return error(403, 'manager profile required')
        if (!db.layouts) return error(503, 'interior layouts are not configured on this server')
        const name = params.name!.trim()
        if (!LAYOUT_NAME.test(name)) return error(400, 'layout name is not valid')
        const upload = await dxfUpload(req)
        if (upload instanceof Response) return upload
        const plan = parseDrawing(parseFloorPlan, upload.text)
        if (plan instanceof Response) return plan
        await db.layouts.setPlan(name, upload.filename, plan)
        return json({ name, rooms: plan.rooms.length, warnings: plan.warnings })
      }
    ],
    [
      'GET',
      '/api/layouts/unit/:unit',
      async ({ params }) => {
        if (!db.layouts) return json({ layout: null, source: null, plan: null })
        const [rules, siteUnits] = await Promise.all([db.layouts.getRules(), db.layouts.getSiteUnits()])
        const found = resolveLayout(params.unit!, rules, siteUnits)
        const plan = found ? await db.layouts.getPlan(found.layout) : null
        return json({ layout: found?.layout ?? null, source: found?.source ?? null, plan })
      }
    ]
  ]

  const dispatch = async (req: Request): Promise<Response | null> => {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/oauth/') || url.pathname.startsWith('/.well-known/')) {
      const response = await oauth(req, url).catch((e) => {
        console.error('oauth: request failed', e instanceof SQL.PostgresError ? e.code : '')
        return error(500, 'internal error')
      })
      response.headers.set('cache-control', 'no-store')
      return response
    }
    if (!url.pathname.startsWith('/api/')) return null
    // The agent door has a token and no cookie, so it is answered before the
    // session check, and only here: no other route accepts the token.
    if (req.method === 'POST' && url.pathname === '/api/intake/email') return intake.receive(req)
    if (req.method === 'POST' && url.pathname === '/api/intake/whatsapp') return whatsapp.receive(req)
    if (url.pathname === '/api/mcp') {
      try {
        return await mcp(req)
      } catch {
        console.error('mcp: request failed')
        return error(500, 'internal error')
      }
    }
    if (req.method === 'POST' && (url.pathname === '/api/slack/events' || url.pathname === '/api/slack/interactions')) {
      try {
        return await slack(req)
      } catch {
        console.error('slack: request failed')
        return error(500, 'internal error')
      }
    }
    for (const [method, pattern, handler] of sessionRoutes) {
      if (method !== req.method || !match(url.pathname, pattern)) continue
      return handler(req)
    }
    if (req.method === 'GET' && url.pathname === '/api/health') {
      const health = routes.find(([method, pattern]) => method === 'GET' && pattern === '/api/health')
      if (health) return health[2]({ req, url, params: {}, profile: profileFor('manager')! })
    }
    const profile = await sessionProfile(req)
    const sessionError = (status: number, message: string) => {
      const response = error(status, message)
      if (url.pathname.startsWith('/api/oauth/') || url.pathname.startsWith('/api/connections'))
        response.headers.set('cache-control', 'no-store')
      return response
    }
    if (!profile) return sessionError(401, 'select a profile to continue')
    const selectedProfile = req.headers.get('x-mortar-profile')
    if (selectedProfile && selectedProfile !== profile.id)
      return sessionError(409, 'profile changed in another tab; select your profile again')
    for (const [method, pattern, handler] of routes) {
      if (method !== req.method) continue
      const params = match(url.pathname, pattern)
      if (!params) continue
      try {
        if (pattern === '/api/snapshot') {
          // A burst of page loads for one profile scopes and serializes one snapshot once.
          const version = db.snapshotVersion?.()
          const body = await snapshotBodies(db.snapshot(), profile.id, (snapshot) =>
            JSON.stringify({ ...scopeSnapshot(snapshot, profile), version })
          )
          return new Response(body, { headers: { 'content-type': 'application/json;charset=utf-8' } })
        }
        if (pattern === '/api/messages/:id/extract') {
          const message = await db.getMessage(params.id)
          const booking = message ? await db.getBooking(message.bookingId) : null
          if (!booking || !(await canAccess(booking, profile))) return error(404, 'message not found')
        }
        return await handler({ req, url, params, profile })
      } catch (e) {
        // Connection writes may carry credentials in database error details.
        if (pattern.startsWith('/api/connections') || pattern.startsWith('/api/oauth'))
          console.error('connections: request failed', e instanceof SQL.PostgresError ? e.code : '')
        // A thread holds a person's questions and answers, which a database error's details may repeat.
        else if (pattern.startsWith('/api/assistant/chats'))
          console.error('chats: request failed', e instanceof SQL.PostgresError ? e.code : '')
        else console.error(e)
        if (e instanceof SQL.PostgresError) {
          // SQLSTATE class (the first two digits): 22 is data exception (bad
          // input Postgres itself rejected, e.g. a value out of range), 23 is
          // integrity constraint violation (a foreign key, unique or check
          // failure, including the undo/insert race in `undoImport`).
          const sqlStateClass = e.code.slice(0, 2)
          if (sqlStateClass === '22') return error(400, 'the request has invalid input')
          if (sqlStateClass === '23') return error(409, 'the request conflicts with existing data')
        }
        return error(500, 'internal error')
      }
    }
    return error(404, `no route ${req.method} ${url.pathname}`)
  }

  return {
    async fetch(req) {
      return whatsAppPage(req, await dispatch(req))
    }
  }
}

const WHATSAPP_PAGES: Record<number, string> = {
  401: 'Your sign-in has ended. Sign in again, then reopen the booking.',
  409: 'Your profile changed in another tab. Close this tab and reopen the booking.'
}

/**
 * The Open WhatsApp link is clicked in a browser tab, so a failure there must read as a short page in plain
 * words, not as JSON. Other clients keep the JSON answer. The page holds no phone number and no message.
 */
function whatsAppPage(req: Request, res: Response | null): Response | null {
  if (!res || res.status < 400 || res.status >= 500) return res
  if (req.method !== 'GET' || !match(new URL(req.url).pathname, '/api/bookings/:id/whatsapp')) return res
  if (!(req.headers.get('accept') ?? '').includes('text/html')) return res
  const message =
    WHATSAPP_PAGES[res.status] ?? 'This WhatsApp link cannot open. Close this tab and use Copy Message on the booking.'
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>WhatsApp Link</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem"><p>${message}</p></body></html>`,
    {
      status: res.status,
      headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'private, no-store' }
    }
  )
}
