import type { AgentScope } from './scope.js'

export interface BookingSummary {
  id: string
  unit?: string
  stage?: string
  /** Asked for one booking at a time. */
  missing?: string[]
}

export interface BookingsResult {
  /** How many match. Mortar lists the 12 of largest value. */
  total: number
  bookings: BookingSummary[]
}

export interface BookingsQuery {
  id?: string
  stage?: string
}

export interface BookingsReaderOptions {
  scope: AgentScope
  booking: string
  callTool: (tool: string, args: Record<string, unknown>) => Promise<string>
  cacheMs?: number
  now?: () => number
}

/** Mortar allows each key a few calls a minute, and the bot answers its group from the same allowance. */
const DEFAULT_CACHE_MS = 5 * 60_000
const FIND_LIMIT = 12
const BOOKING_ID = /^BK-\d{3,6}$/
const UNIT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9./ -]{0,31}$/
const BLOCKED_UNIT = /^(?:buyer|stage|rm\b|booked\b|no update|waiting|next step|stalled)/i
const STAGE_KEYS = [
  'booked',
  'loan_applied',
  'lo_issued',
  'spa_signed',
  'loan_agreement',
  'disbursed',
  'cancelled',
  'lapsed'
] as const
const KNOWN_STAGES = new Set(STAGE_KEYS.map((stage) => stage.replaceAll('_', ' ')))
const PAPER_LABELS = new Map<string, string>([
  ['payslip', 'Payslip'],
  ['epf statement', 'EPF Statement'],
  ['bank statement', 'Bank Statement'],
  ['ic copy', 'IC Copy'],
  ['employment letter', 'Employment Letter'],
  ['tax form', 'Tax Form']
])

function safeUnit(segment: string): string | undefined {
  const unit = segment.split(' (', 1)[0]?.trim() ?? ''
  if (!unit || BLOCKED_UNIT.test(unit) || /\d{6}/.test(unit) || !UNIT_PATTERN.test(unit)) return undefined
  return unit
}

function safeStage(segments: string[]): string | undefined {
  for (const segment of segments) {
    const match = /^stage\s+([a-z][a-z_ ]{1,30})$/i.exec(segment)
    if (!match?.[1]) continue
    const normalized = match[1].toLowerCase().replaceAll('_', ' ').replace(/\s+/g, ' ').trim()
    if (KNOWN_STAGES.has(normalized)) return normalized
  }
  return undefined
}

function uniquePapers(values: string[]): string[] {
  const out: string[] = []
  for (const raw of values) {
    const label = PAPER_LABELS.get(raw.trim().toLowerCase())
    if (label && !out.includes(label)) out.push(label)
  }
  return out
}

function parseNeededLines(text: string): string[] {
  const found: string[] = []
  for (const line of text.split(/\r?\n/)) {
    const match = /^([^:\n]{1,48}):\s*needed$/i.exec(line.trim())
    if (match?.[1]) found.push(match[1])
  }
  return uniquePapers(found)
}

function parseCaseMissing(text: string): string[] {
  for (const line of text.split(/\r?\n/)) {
    const match = /^documents still outstanding:\s*(.+)$/i.exec(line.trim())
    if (!match?.[1]) continue
    const rest = match[1].trim()
    if (rest.toLowerCase() === 'none') return []
    return uniquePapers(rest.split(','))
  }
  return parseNeededLines(text)
}

function parseFindBookings(text: string): { total: number; rows: Omit<BookingSummary, 'missing'>[] } {
  const totalMatch = /^(\d+)\s+booking\(s\)\s+match\b/im.exec(text)
  const total = totalMatch?.[1] ? Number(totalMatch[1]) : 0
  const rows: Omit<BookingSummary, 'missing'>[] = []
  for (const line of text.split(/\r?\n/)) {
    const match = /^(BK-\d{3,6}):\s+(.+)$/.exec(line.trim())
    if (!match?.[1] || !match[2]) continue
    const segments = match[2].split(';').map((part) => part.trim())
    const unit = safeUnit(segments[0] ?? '')
    const stage = safeStage(segments)
    rows.push({
      id: match[1],
      ...(unit !== undefined ? { unit } : {}),
      ...(stage !== undefined ? { stage } : {})
    })
  }
  return { total, rows }
}

/** Reads only booking id, unit, stage and missing papers. Each query is one call to Mortar. */
export function createBookingsReader(
  options: BookingsReaderOptions
): (query?: BookingsQuery) => Promise<BookingsResult> {
  const cacheMs = options.cacheMs ?? DEFAULT_CACHE_MS
  const now = options.now ?? Date.now
  const cache = new Map<string, { at: number; value: Promise<BookingsResult> }>()

  const papers = async (id: string): Promise<BookingsResult> => {
    const external = options.scope === 'external'
    const text = await options.callTool(external ? 'get_papers' : 'get_case', { bookingId: id })
    if (/is not in mortar/i.test(text)) return { total: 0, bookings: [] }
    return { total: 1, bookings: [{ id, missing: external ? parseNeededLines(text) : parseCaseMissing(text) }] }
  }
  const list = async (stage?: string): Promise<BookingsResult> => {
    const text = await options.callTool('find_bookings', { limit: FIND_LIMIT, ...(stage ? { stage } : {}) })
    const { total, rows } = parseFindBookings(text)
    return { total, bookings: rows }
  }

  return (query = {}) => {
    // The buyer's group has one booking, whatever is asked.
    const id = options.scope === 'external' ? options.booking : query.id
    const key = id ?? query.stage ?? ''
    const known = cache.get(key)
    if (known && now() - known.at < cacheMs) return known.value
    const value = id === undefined ? list(query.stage) : papers(id)
    cache.set(key, { at: now(), value })
    value.catch(() => cache.delete(key))
    return value
  }
}

/** The query of a request, or undefined when it is not one booking or one stage. */
export function bookingsQuery(params: URLSearchParams): BookingsQuery | undefined {
  const { id, stage, ...rest } = Object.fromEntries(params)
  if (Object.keys(rest).length > 0 || (id !== undefined && stage !== undefined)) return undefined
  if (id !== undefined) return BOOKING_ID.test(id) ? { id } : undefined
  if (stage !== undefined) return (STAGE_KEYS as readonly string[]).includes(stage) ? { stage } : undefined
  return {}
}
