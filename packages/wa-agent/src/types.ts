/**
 * The contract every safeguard stage of the WhatsApp agent builds against.
 * Epic: the WhatsApp agent sits behind the group bot (#659) and answers a
 * buyer or agent from one booking's data, through four stages:
 *
 * 1. sandbox.ts + gates.ts: every question gets its own throwaway sandbox,
 *    and every tool call the model asks for passes the read gate or the
 *    stricter edit gate first.
 * 2. quarantine.ts: the client's words are wrapped as reading material,
 *    never instructions.
 * 3. identity.ts: a script, never the model, decides whose data is read.
 * 4. outputFilter.ts: every reply is masked before it leaves.
 *
 * agent.ts joins them. Any failure anywhere returns `null`, and the bot then
 * posts Mortar's own ready sentence or nothing.
 */

// ── Stage 3: identity ────────────────────────────────────────────────────

export type Role = 'buyer' | 'agent'

/** One message as the WhatsApp bridge hands it over (see #659, `bridge.js`). */
export interface IncomingMessage {
  messageId: string
  /** WhatsApp group ID, set by WhatsApp, not by the sender. */
  chatId: string
  /** WhatsApp sender ID (a phone JID or a hidden LID), set by WhatsApp. */
  senderId: string
  isGroup: boolean
  /** The sender's own words. Untrusted. */
  body: string
  /** Seconds since 1970. */
  timestamp: number
  /** Files the bridge saved on the local disk for this message. */
  mediaPaths: string[]
}

/** The local, git-ignored config: one group maps to one booking. */
export interface AgentConfig {
  groups: Record<string, { bookingId: string; senders: Record<string, Role> }>
}

/** Decided by `resolveIdentity` only. The model never sees or picks it. */
export interface Identity {
  bookingId: string
  role: Role
}

// ── Stage 2: client words as data ────────────────────────────────────────

export interface QuarantinedText {
  /** The text, cleaned and wrapped in a fenced block the model is told is data. */
  block: string
  /** True when the text looks like it tries to instruct the model. */
  suspicious: boolean
  reasons: string[]
}

// ── Stage 1a: sandbox ────────────────────────────────────────────────────

/** The only tools the model may name. None takes a booking ID. */
export const READ_TOOLS = ['list_files', 'read_file', 'search_text'] as const
export const EDIT_TOOLS = ['propose_edit'] as const
export type ReadToolName = (typeof READ_TOOLS)[number]
export type EditToolName = (typeof EDIT_TOOLS)[number]

export interface ToolCall {
  name: string
  args: Record<string, unknown>
}

/** Read tool arguments. The gate refuses any other key and any value past its cap. */
export interface ReadToolArgs {
  list_files: Record<string, never>
  /** A bare file name from `list_files`, at most 120 characters. */
  read_file: { name: string }
  /** Plain text, at most 200 characters; matching is case-insensitive substring. */
  search_text: { query: string }
}

/** The edit tool's arguments, each a string of at most 200 characters. */
export interface ProposeEditArgs {
  field: string
  newValue: string
  reason: string
}

/** Per question: at most this many tool calls in total, and at most one edit. */
export const MAX_TOOL_CALLS = 8
export const MAX_EDITS = 1
export const MAX_TOOL_ROUNDS = 4
export const QUESTION_TIMEOUT_MS = 20_000
/** Questions running at once, on the whole host and per WhatsApp group. Over it, `answer` returns null. */
export const MAX_CONCURRENT = 2
export const MAX_CONCURRENT_PER_GROUP = 1

export interface ToolResult {
  ok: boolean
  /** Plain text, already cut to the sandbox output cap. */
  output: string
}

export interface SandboxFile {
  /** A bare file name: no slash, no `..`. */
  name: string
  content: string | Uint8Array
}

/** Enforced by a systemd user scope (cgroup v2), a size-capped tmpfs and a wall timer, not by rlimits alone. */
export interface SandboxLimits {
  memoryBytes: number
  maxProcesses: number
  cpuSeconds: number
  wallMs: number
  maxOutputBytes: number
}

export interface Sandbox {
  /** Runs one read tool inside the sandbox. Never throws: a failure is `{ ok: false }`. */
  run(call: ToolCall): Promise<ToolResult>
  /** Kills anything still running and deletes every file. Safe to call twice. */
  destroy(): Promise<void>
}

// ── Stage 1b: gates ──────────────────────────────────────────────────────

/** Edits of more than this many ringgit always wait for a person. */
export const HUMAN_ABOVE_RM = 50

/** What the model asks to change. Every field is untrusted. */
export type EditRequest = ProposeEditArgs

/**
 * How each field the model may name is ruled. A name not in `EDIT_FIELDS` is
 * always `human`. `autoAllowed` lets the fixed rule list say `auto` for an
 * agent (never a buyer) when every other rule passes.
 * shortcut: these names match no Mortar write route yet; map them when one exists.
 */
export type EditKind = 'money' | 'paper' | 'date' | 'identity' | 'approval' | 'signing' | 'delete' | 'text'
export const EDIT_FIELDS: Readonly<Record<string, { kind: EditKind; autoAllowed: boolean }>> = {
  paper: { kind: 'paper', autoAllowed: true },
  admin_fee_rm: { kind: 'money', autoAllowed: true },
  booking_fee_rm: { kind: 'money', autoAllowed: false },
  price_rm: { kind: 'money', autoAllowed: false },
  loan_amount_rm: { kind: 'money', autoAllowed: false },
  buyer_name: { kind: 'identity', autoAllowed: false },
  buyer_ic: { kind: 'identity', autoAllowed: false },
  buyer_phone: { kind: 'identity', autoAllowed: false },
  loan_approval: { kind: 'approval', autoAllowed: false },
  spa_signing: { kind: 'signing', autoAllowed: false },
  delete: { kind: 'delete', autoAllowed: false },
  next_follow_up_date: { kind: 'date', autoAllowed: false },
  note: { kind: 'text', autoAllowed: false }
}

/** The six usual papers `paper` may name (Mortar's `DocumentKind`). */
export const PAPER_KINDS = [
  'payslip',
  'epf_statement',
  'bank_statement',
  'ic_copy',
  'employment_letter',
  'tax_form'
] as const

export interface GateContext {
  identity: Identity
  /** From stage 2, over the message, the case text and every tool output: true means no automatic edit. */
  suspicious: boolean
  /** Edits already ruled in this question; at `MAX_EDITS` every further edit is `refuse`. */
  editsSoFar: number
  /** Current values on the booking, read by the script, keyed by field. */
  current: Record<string, string>
}

export type GateDecision =
  | { gate: 'read'; verdict: 'allow'; call: ToolCall }
  | { gate: 'read' | 'edit'; verdict: 'refuse'; reason: string }
  | { gate: 'edit'; verdict: 'auto' | 'human'; edit: EditRequest; bookingId: string; rule: string }

/** Where edits go once the gate has ruled. Mortar has no agent write route yet. */
export interface EditSink {
  submit(decision: Extract<GateDecision, { gate: 'edit'; verdict: 'auto' | 'human' }>): Promise<void>
}

// ── Stage 4: output filter ───────────────────────────────────────────────

export interface KnownValue {
  kind: 'name' | 'ic' | 'phone' | 'address' | 'account' | 'email'
  value: string
}

export interface FilteredReply {
  text: string
  /** How many values were masked. */
  masked: number
  /** True when the reply must not be sent at all. */
  blocked: boolean
}

// ── Joining it up ────────────────────────────────────────────────────────

/**
 * Reads Mortar through its MCP server for a booking the script chose.
 * `text` is the MCP `get_case` answer as is. `known` holds every name it
 * carries (buyer, owners, message senders). `current` maps `EDIT_FIELDS`
 * names to today's values; `get_case` gives none yet, so it is empty and
 * every money edit is `human`.
 */
export interface CaseData {
  text: string
  known: KnownValue[]
  current: Record<string, string>
}
export interface MortarReader {
  getCase(bookingId: string): Promise<CaseData>
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  toolCallId?: string
  toolCalls?: (ToolCall & { id: string })[]
}

export interface ModelClient {
  complete(
    messages: ChatMessage[],
    signal: AbortSignal
  ): Promise<{ text: string; toolCalls: (ToolCall & { id: string })[] }>
}

/** Times, booking IDs, counts and verdicts only. Never message text, replies, names, numbers or IDs from WhatsApp. */
export interface AgentLog {
  event(name: string, fields: Record<string, string | number | boolean>): void
}

export interface AgentDeps {
  config: AgentConfig
  mortar: MortarReader
  model: ModelClient
  sink: EditSink
  log: AgentLog
  /** Folder the bridge saves media in; a media path outside it, a symlink or a file over 10 MB is dropped. */
  mediaRoot: string
  limits?: Partial<SandboxLimits>
}

// ── Function signatures each module exports ──────────────────────────────
//
// identity.ts     resolveIdentity(msg: IncomingMessage, config: AgentConfig): Identity | null
//                 loadConfig(path: string): AgentConfig   (throws on any malformed entry)
// quarantine.ts   quarantine(text: string, marker: string): QuarantinedText
//                 detectInjection(text: string): { suspicious: boolean; reasons: string[] }
//                 systemRules(marker: string): string     (marker = the one in that question's blocks)
//                 fenceData(label: string, text: string, marker: string): string
//                 newMarker(): string
// sandbox.ts      createSandbox(files: SandboxFile[], limits?: Partial<SandboxLimits>): Promise<Sandbox>
//                 DEFAULT_LIMITS: SandboxLimits
// gates.ts        checkToolCall(call: ToolCall, ctx: GateContext): GateDecision
// outputFilter.ts maskText(text: string, known: KnownValue[]): { text: string; masked: number }
//                 filterReply(text: string, known: KnownValue[]): FilteredReply
// mcpReader.ts    createMcpReader(url: string, token: string, timeoutMs?: number): MortarReader
// modelClient.ts  createModelClient(env: { baseUrl: string; apiKey: string; model: string }): ModelClient
// agent.ts        answer(msg: IncomingMessage, deps: AgentDeps): Promise<string | null>
