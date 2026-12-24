import type { ChannelState, Connections, McpState, SlackState } from './connections'
import { practiceServer } from './practice'
import { activeProfileId, ensureSession, invalidateSession } from './session'

export type { ChannelState, Connections, McpState, SlackState } from './connections'
/**
 * Typed fetchers for the `/api` routes on the Bun server. In dev, Vite proxies
 * `/api` to `localhost:8787`; in production the same origin serves both. Every
 * fetcher throws an `ApiError` on failure: the server's own text for a 4xx
 * refusal (the desk needs to read those), a plain sentence for a 5xx, a
 * network drop or a timeout: never a raw status code or route.
 */
import type { PlanJson } from '@mortar/core/cad'
import type {
  Analysis,
  Brief,
  ProjectSettings,
  Booking,
  BookingDraft,
  BuyerSignals,
  CaseEvent,
  FlowAction,
  FlowCard,
  FlowOffer,
  FlowStep,
  IsoDate,
  IsoDateTime,
  OfferChoice,
  SpaFields,
  DocumentKind,
  PassDesk,
  Extraction,
  JourneyStep,
  LoanApplication,
  Message,
  NextActionSuggestion,
  OwnerRole,
  Persona,
  Projection,
  PlaybookRanking,
  SenderRole,
  SimulationMeta,
  Snapshot,
  Task,
  TellAction,
  UsualPaper,
  WeeklySigning
} from '@mortar/core'

/** Jev-backed routes run a live model call and can take much longer than a plain read or write. */
const JEV_TIMEOUT_MS = 60_000
const DEFAULT_TIMEOUT_MS = 20_000

const TIMEOUT_MESSAGE = 'Took Too Long, Try Again.'
const NETWORK_MESSAGE = 'Could Not Reach The Server. Try Again.'
const SERVER_ERROR_MESSAGE = 'Something Went Wrong. Try Again.'

/**
 * Thrown by every fetcher. `status` carries the server's HTTP status, or
 * `null` for a timeout or a request that never reached the server, so a
 * caller can tell a refusal it should read out (4xx, plain by convention)
 * from one it should not (5xx, network, timeout).
 */
export class ApiError extends Error {
  status: number | null
  constructor(message: string, status: number | null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
  const practice = practiceServer()
  if (practice) return (await practice(path, init)) as T
  const profileId = activeProfileId()
  await ensureSession()
  return requestWithSession<T>(profileId, path, init, timeoutMs)
}

// Consent must check the existing cookie without opening the default profile.
async function requestWithSession<T>(
  profileId: string,
  path: string,
  init?: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T> {
  if (profileId !== activeProfileId()) throw new ApiError('Profile changed. Please try again.', 409)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let res: Response
  try {
    res = await fetch(path, {
      ...init,
      headers: {
        ...(typeof init?.body === 'string' ? { 'content-type': 'application/json' } : {}),
        ...init?.headers,
        'X-Mortar-Profile': profileId
      },
      signal: controller.signal
    })
  } catch (e) {
    throw e instanceof DOMException && e.name === 'AbortError'
      ? new ApiError(TIMEOUT_MESSAGE, null)
      : new ApiError(NETWORK_MESSAGE, null)
  } finally {
    clearTimeout(timer)
  }
  if (profileId !== activeProfileId()) throw new ApiError('Profile changed. Please try again.', 409)
  if (res.status === 401 || res.status === 409) invalidateSession()
  const payload: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const serverMessage =
      payload !== null && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
        ? payload.error
        : null
    // A 4xx is the server refusing this exact request, in words the desk asked for
    // (e.g. a time that has not come yet); a 5xx is our own failure and never
    // reaches the screen in its own words.
    const message = serverMessage !== null && res.status < 500 ? serverMessage : SERVER_ERROR_MESSAGE
    throw new ApiError(message, res.status)
  }
  if (profileId !== activeProfileId()) throw new ApiError('Profile changed. Please try again.', 409)
  return payload as T
}

const post = <T>(path: string, body?: unknown, timeoutMs?: number) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }, timeoutMs)

export interface Health {
  ok: boolean
  db: boolean
  jev: boolean
  /** Whether Ask MortarAI and the document AI backup have a model configured. */
  assistant: boolean
  /** The configured AI provider and model, never its key or address; `null` when none is configured. */
  aiProvider?: { name: 'gemini' | 'anthropic' | 'openai-compatible'; model: string } | null
  /** Stored `jev_answers` rows; `null` when the database is unreachable. */
  jevAnswers: number | null
  /** Whether a team channel is set up for Send Weekly Summary. */
  channelSummary?: boolean
  mcp: boolean
  slackAssistant?: boolean
}

export const fetchHealth = () => request<Health>('/api/health')

export const fetchConnections = () => request<Connections>('/api/connections')
export const saveChannel = (url: string) =>
  request<ChannelState>('/api/connections/channel', { method: 'PUT', body: JSON.stringify({ url }) })
export const turnOffChannel = () => request<ChannelState>('/api/connections/channel', { method: 'DELETE' })
export const testChannel = () => post<{ ok: boolean; error?: string }>('/api/connections/channel/test')
export const createMcpKey = (profileId?: string) =>
  post<{ key: string; mcp: McpState }>('/api/connections/mcp', { profileId })
export const turnOffMcp = () => request<McpState>('/api/connections/mcp', { method: 'DELETE' })
export const testMcp = () => post<{ ok: boolean; tools?: number }>('/api/connections/mcp/test')
export const linkSlack = (memberId: string, profileId: string | null) =>
  request<Record<string, string>>('/api/connections/slack/links', {
    method: 'PUT',
    body: JSON.stringify({ memberId, profileId })
  })
export const saveSlack = (input: { signingSecret: string; botToken: string }) =>
  request<SlackState>('/api/connections/slack', { method: 'PUT', body: JSON.stringify(input) })
export const turnOffSlack = () => request<SlackState>('/api/connections/slack', { method: 'DELETE' })
export const testSlack = () =>
  post<{ ok: true; team: string; bot: string } | { ok: false; message: string }>('/api/connections/slack/test')

/** Posts the weekly summary to the team channel (Manager only). */
export const sendWeeklySummary = () => post<{ sent: true } | { sent: false; error: string }>('/api/admin/summary/send')

export const fetchProjectSettings = () => request<{ settings: ProjectSettings }>('/api/settings')
export const saveProjectSettings = (settings: ProjectSettings) =>
  request<{ settings: ProjectSettings }>('/api/settings', { method: 'PUT', body: JSON.stringify({ settings }) })
export const fetchInventory = () => request<{ held: { project: string; unit: string }[] }>('/api/inventory')

export type EmailSettings = {
  enabled: boolean
  locked: boolean
  webhook?: string
  authorization?: string
  senders: { address: string; name: string; role: SenderRole }[]
  rejects: {
    id: string
    address: string
    receivedAt: string
    held: boolean
    bookingId?: string | null
    fromName?: string | null
    subject: string
    reason: 'too_large' | 'unknown_sender' | 'no_booking' | 'not_read'
  }[]
}

export const fetchEmailIntake = (suffix: string, init: RequestInit) =>
  request<EmailSettings>('/api/connections/email' + suffix, { ...init, cache: 'no-store' })

export const fetchSnapshotVersion = () => request<{ version: string }>('/api/snapshot/version', { cache: 'no-store' })
export const fetchSnapshot = () => request<Snapshot>('/api/snapshot')

/**
 * Logs a pasted message and has Jev read it. `sentAt` is when it was sent (`2026-09-17T21:05:00+08:00`), never
 * later than now nor before the booking date; left out, the server stamps it now.
 */
export const postMessage = (input: {
  bookingId: string
  senderRole: SenderRole
  senderName: string
  body: string
  sentAt?: string
}) =>
  post<{
    message: Message
    extraction: Extraction
    event: CaseEvent | null
    /** Why a loan update went to no bank, as the case stood once the message was read. */
    reason: string | null
  }>('/api/messages', input, JEV_TIMEOUT_MS)

export const extractMessage = (messageId: string) =>
  post<{ extraction: Extraction; event: CaseEvent | null }>(
    `/api/messages/${messageId}/extract`,
    undefined,
    JEV_TIMEOUT_MS
  )

/**
 * Records a confirmed staff update. `applicationId` must be one of the booking's bank applications; `occurredOn`
 * (`YYYY-MM-DD`, between the booking date and today) dates it, else it is dated now. A submission to a bank goes
 * through `postApplication` instead.
 */
export const postEvent = (input: {
  bookingId: string
  track: CaseEvent['track']
  kind: Exclude<CaseEvent['kind'], 'loan_submitted'>
  applicationId?: string
  document?: CaseEvent['document']
  occurredOn?: string
  note?: string
  /** The desk a `passed_to` hands the case to. */
  targetDesk?: PassDesk
  /** The message a loan update is recorded from, when Mortar AI could not place it. */
  messageId?: string
  reportedBy: string
}) => post<CaseEvent>('/api/events', input)

/** Records a submission to a bank: the new application and its confirmed `loan_submitted` update, together. */
export const postApplication = (input: {
  bookingId: string
  bank: string
  banker: string
  occurredOn?: string
  note?: string
  reportedBy: string
}) => post<{ application: LoanApplication; event: CaseEvent }>('/api/applications', input)

export const reviewEvent = (
  eventId: string,
  input: { decision: 'confirm' | 'dispute' | 'dismiss'; reviewer: string; appointmentOn?: string }
) => post<CaseEvent>(`/api/events/${eventId}/review`, input)

/** What the server says about one uploaded file (contracts/B.md). */
export interface UploadedDocument {
  id: string
  fileName: string
  mime: string
  size: number
  bookingId: string | null
  uploadedBy: string
  uploadedAt: string
  /** The kind of document the server read, when it read one. */
  docType?: string | null
}
export interface UploadResult {
  outcome: 'auto' | 'proposal' | 'linked' | 'waiting' | 'no_match'
  bookingId: string | null
  eventId: string | null
  undoUntil: string | null
  message: string
  reasons: string[]
}
export interface BookingDocument {
  id: string
  fileName: string
  mime: string
  size: number
  docType: string | null
  uploadedBy: string
  uploadedAt: string
  outcome: 'auto' | 'proposal' | 'linked' | 'removed'
  eventId: string | null
  undoUntil: string | null
  undoneAt: string | null
  canOpen: boolean
}

export const uploadDocument = (file: File) => {
  const body = new FormData()
  body.append('file', file)
  return request<{ document: UploadedDocument; result: UploadResult }>(
    '/api/documents',
    { method: 'POST', body },
    JEV_TIMEOUT_MS
  )
}
/** A pasted message (WhatsApp text): read by the same pipeline as a file. */
export const uploadText = (text: string) =>
  post<{ document: UploadedDocument; result: UploadResult }>('/api/documents/text', { text }, JEV_TIMEOUT_MS)
export const undoDocument = (id: string) => post<{ event: CaseEvent }>(`/api/documents/${id}/undo`)
export const linkDocument = (
  id: string,
  body: { bookingId: string; kind: string; applicationId?: string; document?: string; occurredOn?: string }
) => post<{ document: UploadedDocument; event: CaseEvent }>(`/api/documents/${id}/link`, body)
export const dismissDocument = (id: string) => post<{ document: UploadedDocument }>(`/api/documents/${id}/dismiss`)
export const fetchBookingDocuments = (bookingId: string) =>
  request<{ documents: BookingDocument[] }>(`/api/bookings/${bookingId}/documents`)
/** The plain file route: the browser sends the session cookie with it. */
export const documentFileUrl = (id: string) => `/api/documents/${id}/file`

export const fetchNextAction = (bookingId: string) =>
  post<NextActionSuggestion>(`/api/bookings/${bookingId}/next-action`, undefined, JEV_TIMEOUT_MS)

export const fetchPlaybooks = (bookingId: string, query?: string) =>
  request<PlaybookRanking>(
    `/api/bookings/${bookingId}/playbooks${query ? `?q=${encodeURIComponent(query)}` : ''}`,
    undefined,
    JEV_TIMEOUT_MS
  )

export const fetchSignals = (bookingId: string) =>
  request<BuyerSignals>(`/api/bookings/${bookingId}/signals`, undefined, JEV_TIMEOUT_MS)

export const postTask = (input: {
  bookingId: string
  action: Task['action']
  title: string
  ownerRole: OwnerRole
  ownerName: string
  dueOn: string
  origin: Task['origin']
  managerFlaggedBy?: string
}) => post<Task>('/api/tasks', input)

/** What closing a task out records: what happened, and a next date when the chase goes on. */
export type TaskCloseOut = { result: string; followUpOn?: string }

/**
 * Changes a task's status. Completing one with a `closeOut` records its result,
 * and a `followUpOn` date raises the same task again on the same desk for that day.
 */
export const updateTask = (taskId: string, status: Task['status'], closeOut?: TaskCloseOut) =>
  request<Task>(`/api/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify({ status, ...closeOut }) })

/**
 * Stores the rows a person chose from a booking sheet; `source` is the file
 * name, kept on each booked update. `importId` undoes the batch.
 */
export const importBookings = (input: { bookings: BookingDraft[]; reportedBy: string; source?: string }) =>
  post<{ importId: string; bookings: Booking[] }>('/api/bookings/import', input)

/**
 * Removes an import's bookings; refused (409) once any of them has had an update, message or task. The import
 * itself stays on record, stamped with `reportedBy` and the time.
 */
export const undoImport = (importId: string, reportedBy: string) =>
  post<{ removed: string[] }>(`/api/imports/${importId}/undo`, { reportedBy })

/** Removes one untouched booking; the server refuses any booking with progression data. */
export const deleteBooking = (bookingId: string, reportedBy: string) =>
  request<{ removed: string }>(`/api/bookings/${encodeURIComponent(bookingId)}`, {
    method: 'DELETE',
    body: JSON.stringify({ reportedBy })
  })

export const addDemoData = () => post<SimulationMeta>('/api/admin/demo/add')
/** `includeAdded` also removes the bookings people added, so the next import takes the first number again. */
export const deleteDemoData = (includeAdded = false) => post<{ ok: true }>('/api/admin/demo/delete', { includeAdded })

/** A photo of a bank letter, a form or a WhatsApp message, up to 4 MB. */
export interface AssistantImage {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp'
  /** Base64, no data-URL prefix. */
  data: string
}

export type AssistantPage = (
  | { name: 'Case'; bookingId?: string }
  | {
      name:
        | 'Overview'
        | 'Bookings'
        | 'Legal'
        | 'Team'
        | 'Sales Chart'
        | 'Forecast'
        | 'What Works'
        | 'Upload Document'
        | 'Add Bookings'
        | 'Settings'
    }
) & {
  /** Asked in Mortar AI: the page the person was last on, not one on screen. */
  from?: 'dashboard'
}

export type AssistantActionKind = 'propose_add_task' | 'propose_complete_task' | 'propose_review_update'

export interface AssistantAction {
  id: string
  bookingId: string
  summary: string
  expiresAt: string
  /** What the card is headed, from the stored proposal. */
  title: string
  kind?: AssistantActionKind
  /** Whose task it is, and the day it is due. An update to review has neither. */
  owner?: string
  dueOn?: string
}

export const updateAssistantActionDue = (id: string, dueOn: string) =>
  request<{ dueOn: string; summary: string }>(`/api/assistant/actions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ dueOn })
  })

/** `dueOn` is the date on the card, so a task is never made for a day the person did not see. */
export const decideAssistantAction = (id: string, decision: 'approve' | 'cancel', dueOn?: string) =>
  post<unknown>(`/api/assistant/actions/${encodeURIComponent(id)}/${decision}`, dueOn && { dueOn })

export type BuyerMessageBlock = {
  kind: 'buyer_message'
  bookingId: string
  en: string
  ms: string
}

export type BookingProgressBlock = {
  kind: 'booking_progress'
  bookingId: string
  steps: JourneyStep[]
  closed: 'cancelled' | 'lapsed' | null
  papers: UsualPaper[]
  drawnAt: string
}

export type ForecastChartBlock =
  | {
      kind: 'forecast_chart'
      supported: true
      expectedSignings: number
      rangeLow: number
      rangeHigh: number
      weekly: WeeklySigning[]
      drawnAt: string
    }
  | {
      kind: 'forecast_chart'
      supported: false
      drawnAt: string
    }

export type AnalysisBlock = { kind: 'analysis'; drawnAt: string } & Analysis

/** The past pace carried on, as worked out when it was asked. */
export type ProjectionBlock = { kind: 'projection'; drawnAt: string } & Projection

/** Figures the model chose and the server checked. `value` is null for words in a table. */
export type FiguresBlock = {
  kind: 'figures'
  form: 'figures' | 'bars' | 'line' | 'table'
  title: string
  /** A table's headings after the first; empty for the other forms. */
  columns: string[]
  rows: { label: string; values: { text: string; value: number | null }[] }[]
  drawnAt: string
}

/** The past pace, and the change in it asked about, in percent. `changePace` works out the rest. */
export type WhatIfBlock = { kind: 'what_if'; change: number; drawnAt: string } & Projection

export type DiagramNode = {
  id: string
  label: string
  note: string | null
  shape: 'start' | 'step' | 'decision' | 'end'
  state: 'done' | 'current' | 'blocked' | 'to_come' | null
  /** One of the block's `lanes`, for `lanes` only. */
  lane: string | null
  /** A date or a time in words, for `timeline` only. */
  when: string | null
  /** The node it hangs from, for `map` only; null for the one root. */
  parent: string | null
  /** The quadrant, for `matrix` only. */
  x: 'low' | 'high' | null
  y: 'low' | 'high' | null
  /** The booking it opens. */
  bookingId: string | null
}

/** Parts the model chose and the server checked. The page lays them out and draws them. */
export type DiagramBlock = {
  kind: 'diagram'
  form: 'flow' | 'lanes' | 'timeline' | 'map' | 'matrix'
  title: string
  /** What it rests on. */
  basis: 'records' | 'playbooks' | 'plan' | 'general'
  lanes: string[]
  /** For `matrix`: the words at the low and high end of each axis. */
  axes: { x: [string, string]; y: [string, string] } | null
  nodes: DiagramNode[]
  edges: { from: string; to: string; label: string | null }[]
  drawnAt: string
}

/** A piece of writing to use elsewhere. `body` takes the shapes an answer may take. */
export type DocumentBlock = {
  kind: 'document'
  form: 'email' | 'message' | 'memo' | 'report' | 'checklist' | 'agenda' | 'minutes' | 'procedure'
  title: string
  to: string | null
  subject: string | null
  body: string
  drawnAt: string
}

export type ReadingBlock = { kind: 'reading'; bookingId: string; messageId: string; eventId: string; drawnAt: string }
export type BankEmailBlock = { kind: 'bank_email'; bookingId: string; drawnAt: string }
export type NextStepBlock = {
  kind: 'next_step'
  bookingId: string
  /** The dashboard's own action for this booking (`tellAction`), as it stood when asked. */
  why: string
  whyKind: TellAction['whyKind']
  channel: TellAction['channel']
  sentence: string
  say: string | null
  /** Days since the last update, and the days the stall rule allows. `null` when no such rule is running. */
  waited: { days: number; limit: number } | null
  steps: JourneyStep[]
  closed: 'cancelled' | 'lapsed' | null
  drawnAt: string
}

/** A question Today put to a booking's thread. Sent again under the same booking when its answer is in. */
export type ThreadAskBlock = {
  kind: 'thread_ask'
  bookingId: string
  question: string
  answer: string
  status: 'waiting' | 'answered' | 'failed'
  drawnAt: string
}

export type AssistantBlock =
  | BuyerMessageBlock
  | BookingProgressBlock
  | ForecastChartBlock
  | AnalysisBlock
  | ProjectionBlock
  | WhatIfBlock
  | FiguresBlock
  | DiagramBlock
  | DocumentBlock
  | ReadingBlock
  | BankEmailBlock
  | NextStepBlock
  | ThreadAskBlock

/** What a row on the first view is about. The server checks it against what the person may open. */
export type AssistantAbout =
  | { kind: 'reading'; bookingId: string; eventId: string }
  | { kind: 'next_step'; bookingId: string }
  | { kind: 'bank_email'; bookingId: string }

/** One saved thread in the list: a Malaysian day's Today, or a booking's. */
export interface SavedChat {
  id: string
  day?: IsoDate
  bookingId?: string
  updatedAt: string
  questionCount: number
}

export interface SavedChats {
  today: SavedChat | null
  earlierDays: SavedChat[]
  bookings: SavedChat[]
}

/** A saved turn, or only its id when it depends on a booking the person may no longer open. */
export type SavedTurn =
  | { id: string; withheld: true }
  | {
      id: string
      withheld?: false
      question: string
      answer: string
      status: 'complete' | 'stopped' | 'cut_short' | 'failed'
      citations: string[]
      blocks: AssistantBlock[]
      actions: (AssistantAction & { status: 'pending' | 'approved' | 'cancelled' | 'expired' | 'failed' })[]
      suggestions: string[]
    }

export const fetchChats = () => request<SavedChats>('/api/assistant/chats')
export const fetchChat = (id: string) =>
  request<{ turns: SavedTurn[] }>(`/api/assistant/chats/${encodeURIComponent(id)}`)
export const deleteChat = (id: string) =>
  request<{ ok: true }>(`/api/assistant/chats/${encodeURIComponent(id)}`, { method: 'DELETE' })

export interface AssistantAnswer {
  actions?: AssistantAction[]
  answer: string
  /** The booking ids the answer named, which the panel renders as links. */
  citations: string[]
}

export type AssistantStreamEvent =
  | { type: 'action'; action: AssistantAction }
  | { type: 'block'; block: AssistantBlock }
  | { type: 'tool_call' | 'tool_result'; label: string }
  /** A piece of the answer being written. The pieces since the last `reset` join to the final answer. */
  | { type: 'delta'; text: string }
  /** Drops every piece shown so far. */
  | { type: 'reset' }
  /** The turn is in its saved thread, so a later read of that thread holds it. */
  | { type: 'saved' }
  | { type: 'answer'; answer: AssistantAnswer }
  /** 1 to 3 short questions the model wrote for this answer. Sent after `answer`, before `saved`; not sent when none passed the checks. */
  | { type: 'suggestions'; questions: string[] }
  | { type: 'error'; message: string }

/**
 * Asks Mortar, the assistant. The server answers from its own bookings; with no
 * model key configured it answers 503 with `fallback: true`, and the caller
 * falls back to the scripted answers. Takes longer than a read because the
 * model runs up to four rounds of tools, and the server allows it 30 seconds,
 * 45 when it asks booking threads.
 */
export const askAssistant = (input: {
  conversation?: string
  question: string
  persona: Persona
  bookingId?: string
  about?: AssistantAbout
  page?: AssistantPage
  /** The last few exchanges, oldest first, so the model can follow a thread. */
  history?: { question: string; answer: string }[]
  image?: AssistantImage
  /** Keeps the turn in the person's thread, which the server then reads in place of `history`. */
  save?: boolean
}) => post<AssistantAnswer>('/api/assistant', input, JEV_TIMEOUT_MS)

export async function askAssistantStream(
  input: Parameters<typeof askAssistant>[0],
  onEvent: (event: AssistantStreamEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const practice = practiceServer()
  if (practice) {
    const events = (await practice('/api/assistant/stream', {
      method: 'POST',
      body: JSON.stringify(input),
      signal
    })) as AssistantStreamEvent[]
    for (const event of events) {
      signal?.throwIfAborted()
      onEvent(event)
    }
    return
  }
  const profileId = activeProfileId()
  await ensureSession()
  if (profileId !== activeProfileId()) throw new ApiError('Profile changed. Please try again.', 409)
  signal?.throwIfAborted()
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(() => controller.abort(), JEV_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch('/api/assistant/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Mortar-Profile': profileId },
      body: JSON.stringify(input),
      signal: controller.signal
    })
  } catch (error) {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
    throw error
  }
  if (!response.ok || !response.body) {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
    if (response.status === 401 || response.status === 409) invalidateSession()
    throw new ApiError('Mortar AI could not check. Try again.', response.status)
  }
  try {
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let pending = ''
    while (true) {
      const { value, done } = await reader.read()
      pending += decoder.decode(value, { stream: !done })
      const events = pending.split('\n\n')
      pending = events.pop() ?? ''
      for (const chunk of events) {
        const line = chunk.split('\n').find((part) => part.startsWith('data: '))
        if (!line) continue
        const event = JSON.parse(line.slice(6)) as AssistantStreamEvent
        if (event.type === 'error') throw new ApiError(event.message, 503)
        if (profileId !== activeProfileId() || controller.signal.aborted)
          throw new DOMException('Profile changed', 'AbortError')
        onEvent(event)
      }
      if (done) break
    }
  } finally {
    controller.abort()
    signal?.removeEventListener('abort', abort)
    clearTimeout(timer)
  }
}

// ---- Walk-in interiors: layouts (C2)

export interface LayoutRule {
  block: string
  from: string
  to: string
  layout: string
}
export interface LayoutPlanInfo {
  name: string
  filename: string
  uploadedAt: string
  rooms: number
}
export interface LayoutsOverview {
  plans: LayoutPlanInfo[]
  rules: LayoutRule[]
  siteUnits: number
}
export interface UnitLayout {
  layout: string | null
  source: 'settings' | 'site-plan' | null
  plan: PlanJson | null
}

export const fetchLayouts = () => request<LayoutsOverview>('/api/layouts')
export const fetchUnitLayout = (unit: string) => request<UnitLayout>(`/api/layouts/unit/${encodeURIComponent(unit)}`)
export const saveLayoutRules = (rules: LayoutRule[]) =>
  request<{ rules: LayoutRule[] }>('/api/layouts/mapping', { method: 'PUT', body: JSON.stringify({ rules }) })

const uploadDxf = <T>(path: string, file: File) => {
  const form = new FormData()
  form.append('file', file)
  return request<T>(path, { method: 'POST', body: form }, 60_000)
}
export const uploadLayoutPlan = (name: string, file: File) =>
  uploadDxf<{ name: string; rooms: number; warnings: string[] }>(`/api/layouts/${encodeURIComponent(name)}/plan`, file)
export const uploadSitePlan = (file: File) =>
  uploadDxf<{ found: number; kept: number; warnings: string[] }>('/api/layouts/site-plan', file)

// ---- Walk-in interiors: renovation packages (C4)

export type { RenovationPackage } from '@mortar/core/cad'
export const fetchRenovationPackages = () =>
  request<{ packages: import('@mortar/core/cad').RenovationPackage[] }>('/api/renovation-packages').then(
    (r) => r.packages
  )
export const saveRenovationPackages = (packages: import('@mortar/core/cad').RenovationPackage[]) =>
  request<{ packages: import('@mortar/core/cad').RenovationPackage[] }>('/api/renovation-packages', {
    method: 'PUT',
    body: JSON.stringify({ packages })
  }).then((r) => r.packages)
export const setBookingRenovation = (bookingId: string, packageId: string | null) =>
  request<{ id: string; renovationPackageId: string | null }>(
    `/api/bookings/${encodeURIComponent(bookingId)}/renovation`,
    { method: 'PUT', body: JSON.stringify({ packageId }) }
  )

export interface ConnectedApp {
  id: string
  clientName: string
  profileId: string
  profileName: string
  connectedAt: string
  lastUsedAt: string | null
}

export interface ConsentRequest {
  clientName: string
  redirectHost: string
  profile: { id: string; name: string; persona: Persona }
  expiresAt: string
}

export const setMcpSignIn = (on: boolean) =>
  request<McpState>('/api/connections/mcp/sign-in', { method: on ? 'POST' : 'DELETE' })
export const fetchConnectedApps = () => request<{ apps: ConnectedApp[] }>('/api/oauth/apps')
export const revokeApp = (id: string) =>
  request<{ ok: true }>(`/api/oauth/apps/${encodeURIComponent(id)}`, { method: 'DELETE' })
const consentPath = (id: string) => `/api/oauth/requests/${encodeURIComponent(id)}`
export const fetchConsent = (id: string) => requestWithSession<ConsentRequest>(activeProfileId(), consentPath(id))
export const decideConsent = (id: string, decision: 'allow' | 'deny') =>
  requestWithSession<{ redirectTo: string }>(activeProfileId(), consentPath(id) + '/decision', {
    method: 'POST',
    body: JSON.stringify({ decision })
  })

/** The simple booking flow (contracts/FROZEN.md): the server decides the card and which actions this person may take. */
export type FlowActionId =
  | FlowAction
  | 'save_drafts'
  | 'copy_message'
  | 'download_papers'
  | 'edit_offer'
  | 'better_rate'
  | 'says_no'
  | 'wait'
  | 'send_back'

export interface FlowView {
  card: FlowCard
  actions: { id: FlowActionId; label: string; main: boolean }[]
  progressStep: FlowStep
  didThis: { at: IsoDateTime; text: string }[]
  offers: FlowOffer[]
  banks: { bank: string; banker: string; status: string; bankerEmail?: string | null }[]
  papers: { document: DocumentKind; label: string; onFile: boolean; hasFile: boolean }[]
  spaDraft?: {
    fields: SpaFields
    problems: string[]
    accepted: { nameUnit: 'match' | 'mismatch' | 'unverified'; documentId: string | null } | null
  }
}

export interface FlowDraft {
  bank: string
  to: string
  subject: string
  body: string
  attachments: string[]
}

const flowPath = (bookingId: string, rest = '') => `/api/bookings/${encodeURIComponent(bookingId)}/flow${rest}`
const put = <T>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body) })

/** Drafts can be written only when there is a bank and each one has its banker. */
export const everyBankerNamed = (banks: { banker: string }[]) =>
  banks.length > 0 && banks.every((bank) => bank.banker.trim() !== '')
export const fetchFlowView = (bookingId: string) => request<FlowView>(flowPath(bookingId))
export const saveFlowDrafts = (bookingId: string, banks: { bank: string; banker: string; bankerEmail?: string }[]) =>
  put<{ drafts: FlowDraft[] }>(flowPath(bookingId, '/drafts'), { banks })
export const markFlowSent = (bookingId: string, banks: { bank: string; banker: string }[]) =>
  post<{ results: { bank: string; status: 'recorded' | 'already_open' }[] }>(flowPath(bookingId, '/mark-sent'), {
    banks
  })
export const editFlowOffer = (
  bookingId: string,
  offerId: string,
  fields: { bank?: string; amountRm?: number; ratePct?: number; monthlyRm?: number; acceptBy?: IsoDate }
) => put<FlowOffer>(flowPath(bookingId, `/offers/${encodeURIComponent(offerId)}`), fields)
export const decideFlow = (
  bookingId: string,
  body: { offerId?: string; choice: OfferChoice; until?: IsoDate; note?: string }
) => post<FlowView>(flowPath(bookingId, '/decision'), body)
export const reviewFlowSpa = (bookingId: string, body: { decision: 'approve' | 'send_back'; note?: string }) =>
  post<FlowView>(flowPath(bookingId, '/spa-review'), body)
export const resendFlowSpa = (bookingId: string) => post<FlowView>(flowPath(bookingId, '/spa-resend'), {})
export const setFlowSigningDate = (bookingId: string, date: IsoDate) =>
  post<FlowView>(flowPath(bookingId, '/signing-date'), { date })
/** Plain links: the browser sends the session cookie with them. */
export const flowDraftEmlUrl = (bookingId: string, bank: string) =>
  flowPath(bookingId, `/drafts/${encodeURIComponent(bank)}/eml`)
export const flowPapersZipUrl = (bookingId: string) => flowPath(bookingId, '/papers.zip')

/** What to say on the call, in plain words. `source: 'ai'` only when Mortar AI reworded the rule line. */
export type SayLine = { say: string | null; source: 'ai' | 'rules' }
export const fetchSay = (bookingId: string) =>
  post<SayLine>(`/api/bookings/${encodeURIComponent(bookingId)}/say`, undefined, JEV_TIMEOUT_MS)

/** Mortar AI's read of a note before it is saved: a clearer note and a follow-up. Nothing is saved by this call. */
export type UpdateAssist = {
  rewrite: string | null
  followUp: { title: string; action: Task['action']; dueOn: IsoDate; reason: string } | null
  nextSentence: string | null
  source: 'ai' | 'rules'
}
export const postUpdateAssist = (bookingId: string, note: string) =>
  post<UpdateAssist>(`/api/bookings/${encodeURIComponent(bookingId)}/update-assist`, { note }, JEV_TIMEOUT_MS)

/** The loan offers (with their accept-by day) and bankers the plain next action reads; only bookings this person can open. */
export interface TellContext {
  offers: Record<string, { bank: string; acceptBy: IsoDate | null }[]>
  /** Per booking: the banker on its own application to each bank. */
  bankers: Record<string, Record<string, string>>
}
export const fetchTellContext = () => request<TellContext>('/api/tell-context')

/** What changed on the person's bookings. `peek` reads it again without counting a visit. */
export const fetchBrief = (peek: boolean) => request<Brief>(peek ? '/api/brief?peek' : '/api/brief')
