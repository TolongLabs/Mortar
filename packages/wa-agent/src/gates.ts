import {
  EDIT_FIELDS,
  HUMAN_ABOVE_RM,
  MAX_EDITS,
  PAPER_KINDS,
  READ_TOOLS,
  type EditRequest,
  type GateContext,
  type GateDecision,
  type ToolCall
} from './types'

type Gate = 'read' | 'edit'

const READ_ARGS: Record<string, readonly string[]> = {
  list_files: [],
  read_file: ['name'],
  search_text: ['query']
}
const EDIT_ARGS = ['field', 'newValue', 'reason']
const MAX_EDIT_STRING = 200
const MAX_FILE_NAME = 120
const MAX_QUERY = 200
const FORBIDDEN_SUBSTRINGS = ['booking', 'phone', 'group', 'chat', 'sender', 'jid', 'path', 'url']
const MONEY = /^(?:RM ?)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/

const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k)
const refuse = (gate: Gate, reason: string): GateDecision => ({ gate, verdict: 'refuse', reason })

function isPlain(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

/** True when a key names data the model must never point a tool at. `id` counts only as a whole word. */
function isForbiddenKey(key: string): boolean {
  const lower = key.toLowerCase()
  if (FORBIDDEN_SUBSTRINGS.some((w) => lower.includes(w))) return true
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
  return words.includes('id')
}

function exactKeys(args: Record<string, unknown>, allowed: readonly string[]): boolean {
  const keys = Object.keys(args)
  return keys.length === allowed.length && allowed.every((k) => hasOwn(args, k))
}

function str(v: unknown, min: number, max: number): v is string {
  return typeof v === 'string' && v.length >= min && v.length <= max
}

/** Sen (1/100 RM) from a plain amount, or null. Integer maths, so RM50.01 never rounds to 50. */
function parseSen(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const m = MONEY.exec(value)
  if (!m) return null
  const sen = Number(m[1].replace(/,/g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(sen) ? sen : null
}

function readGate(name: string, args: Record<string, unknown>): GateDecision {
  const allowed = READ_ARGS[name]
  if (!exactKeys(args, allowed)) return refuse('read', 'unexpected arguments')
  if (name === 'read_file') {
    const v = args.name
    if (!str(v, 1, MAX_FILE_NAME) || /[/\\\0]|\.\./.test(v)) return refuse('read', 'bad file name')
    return { gate: 'read', verdict: 'allow', call: { name, args: { name: v } } }
  }
  if (name === 'search_text') {
    const v = args.query
    if (!str(v, 1, MAX_QUERY)) return refuse('read', 'bad query')
    return { gate: 'read', verdict: 'allow', call: { name, args: { query: v } } }
  }
  return { gate: 'read', verdict: 'allow', call: { name, args: {} } }
}

function editGate(args: Record<string, unknown>, ctx: GateContext): GateDecision {
  if (!(ctx.editsSoFar < MAX_EDITS)) return refuse('edit', 'edit limit reached')
  if (!exactKeys(args, EDIT_ARGS)) return refuse('edit', 'unexpected arguments')
  const { field, newValue, reason } = args
  if (!str(field, 1, MAX_EDIT_STRING) || !str(newValue, 1, MAX_EDIT_STRING) || !str(reason, 1, MAX_EDIT_STRING)) {
    return refuse('edit', 'bad argument value')
  }
  const edit: EditRequest = { field, newValue, reason }
  const bookingId = ctx.identity.bookingId
  const decide = (verdict: 'auto' | 'human', rule: string): GateDecision => ({
    gate: 'edit',
    verdict,
    edit,
    bookingId,
    rule
  })
  const canAuto = ctx.identity.role === 'agent' && !ctx.suspicious

  if (!hasOwn(EDIT_FIELDS, field)) return decide('human', 'unknown field')
  const { kind, autoAllowed } = EDIT_FIELDS[field]

  if (kind === 'paper') {
    if (!(PAPER_KINDS as readonly string[]).includes(newValue)) return decide('human', 'paper: unknown kind')
    return autoAllowed && canAuto
      ? decide('auto', 'paper: usual paper, agent')
      : decide('human', 'paper: needs a person')
  }
  if (kind !== 'money') return decide('human', `${kind}: always a person`)

  const next = parseSen(newValue)
  const current = hasOwn(ctx.current, field) ? parseSen(ctx.current[field]) : null
  if (next === null) return decide('human', 'money: unparseable amount')
  if (current === null) return decide('human', 'money: current value unknown')
  const amount = Math.max(Math.abs(next), Math.abs(next - current))
  if (amount > HUMAN_ABOVE_RM * 100) return decide('human', 'money: above the RM limit')
  return autoAllowed && canAuto
    ? decide('auto', 'money: small change, agent')
    : decide('human', 'money: needs a person')
}

export function checkToolCall(call: ToolCall, ctx: GateContext): GateDecision {
  let gate: Gate = 'read'
  try {
    if (!isPlain(call) || typeof call.name !== 'string' || !isPlain(call.args)) {
      return refuse('read', 'malformed call')
    }
    const { name, args } = call
    if (name === 'propose_edit') gate = 'edit'
    if (Object.keys(args).some(isForbiddenKey)) return refuse(gate, 'argument names other data')
    if ((READ_TOOLS as readonly string[]).includes(name)) return readGate(name, args)
    if (gate === 'edit') return editGate(args, ctx)
    return refuse('read', 'unknown tool')
  } catch {
    return refuse(gate, 'gate error')
  }
}
