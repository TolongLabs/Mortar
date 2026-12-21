/**
 * What an MCP credential may read. Every credential on `/api/mcp` becomes one
 * `Principal` in `accessFor`; the two agent keys also get a short tool list and
 * a masked answer. No credential here can write.
 */
import { createHash } from 'node:crypto'
import { DOCUMENT_LABELS, scopeSnapshot, usualPapers, type Snapshot, type StaffProfile } from '@mortar/core'
import type { Database } from '../db/index'
import { createTurnMask } from './assistant/mask-turn'
import { casesFor, runTool, TOOL_DECLARATIONS, type ToolInput } from './assistant/tools'

export type Capability = 'read' | 'propose' | 'file_papers'
export interface Principal {
  profile: StaffProfile
  /** When set, the only bookings that exist for this caller. */
  bookings?: ReadonlySet<string>
  capabilities: readonly Capability[]
}

export type Credential =
  /** `AGENT_EXTERNAL_KEY`. */
  | { kind: 'external'; bookings: ReadonlySet<string> }
  /** `AGENT_INTERNAL_KEY`. */
  | { kind: 'internal'; profile: StaffProfile }
  /** `MORTAR_MCP_TOKEN`, the Settings key or a sign-in token. */
  | { kind: 'staff'; profile: StaffProfile }

export interface AgentKey {
  digest: Buffer
  credential: Credential
}

const GET_PAPERS = {
  name: 'get_papers',
  description: 'The usual loan papers of one booking and where each stands: needed, to send or on file.',
  parameters: {
    type: 'object',
    properties: { bookingId: { type: 'string', description: 'The booking id, e.g. BK-0042' } },
    required: ['bookingId']
  }
} as const

const INTERNAL_TOOLS = TOOL_DECLARATIONS.filter((t) => ['find_bookings', 'get_case', 'get_my_queue'].includes(t.name))

/** The external key has no profile of its own: `getPapers` names the booking's sales owner, and until then it sees nothing. */
const EXTERNAL_PROFILE: StaffProfile = { id: 'agent-external', name: '', persona: 'sales-admin' }

export function accessFor(credential: Credential) {
  const principal: Principal =
    credential.kind === 'external'
      ? { profile: EXTERNAL_PROFILE, bookings: credential.bookings, capabilities: ['read'] }
      : { profile: credential.profile, capabilities: ['read'] }
  const tools =
    credential.kind === 'external' ? [GET_PAPERS] : credential.kind === 'internal' ? INTERNAL_TOOLS : TOOL_DECLARATIONS
  return { principal, tools, masked: credential.kind !== 'staff' }
}

const MIN_KEY_CHARS = 32
const BOOKING_ID = /^BK-\d{3,6}$/

/**
 * The agent keys as read at boot. No key means no door for it. A weak or
 * repeated key, a wrong profile or a malformed booking id stops the server. No
 * message repeats a key.
 */
export function readAgentKeys(
  env: Record<string, string | undefined>,
  profileFor: (id: string) => StaffProfile | null
): AgentKey[] {
  const external = env.AGENT_EXTERNAL_KEY?.trim()
  const internal = env.AGENT_INTERNAL_KEY?.trim()
  for (const [name, key] of [
    ['AGENT_EXTERNAL_KEY', external],
    ['AGENT_INTERNAL_KEY', internal]
  ] as const) {
    if (!key) continue
    if (key.length < MIN_KEY_CHARS) throw new Error(`${name} must be at least ${MIN_KEY_CHARS} characters`)
    if (key === env.MORTAR_MCP_TOKEN?.trim()) throw new Error(`${name} must differ from MORTAR_MCP_TOKEN`)
  }
  if (external && external === internal) throw new Error('AGENT_EXTERNAL_KEY and AGENT_INTERNAL_KEY must differ')

  const keys: AgentKey[] = []
  const add = (key: string, credential: Credential) =>
    keys.push({ digest: createHash('sha256').update(key).digest(), credential })
  if (external) {
    const ids = (env.AGENT_EXTERNAL_BOOKINGS ?? '').split(',').map((id) => id.trim())
    if (!ids.every((id) => BOOKING_ID.test(id))) {
      throw new Error('AGENT_EXTERNAL_BOOKINGS must be booking ids like BK-0001, separated by commas')
    }
    add(external, { kind: 'external', bookings: new Set(ids) })
  }
  if (internal) {
    const profile = profileFor(env.AGENT_INTERNAL_PROFILE?.trim() ?? '')
    if (profile?.persona !== 'sales-admin') throw new Error('AGENT_INTERNAL_PROFILE must be a sales-admin profile id')
    add(internal, { kind: 'internal', profile })
  }
  return keys
}

/** The name a file came with can hold the buyer's. */
const FILE_NAME = /\b(Updated automatically from|Read from) (?:.*\.(?:pdf|png|jpe?g|docx)\b|.*)/i
/** Who an event names when no person recorded it. */
const NOT_A_PERSON = /^(?:Jev|Mortar)\b/

/** One listed booking, read as its sales owner. Any other id is answered like one that does not exist. */
function getPapers(snapshot: Snapshot, profile: StaffProfile, rawId: unknown): string {
  const id = typeof rawId === 'string' ? rawId.trim().toUpperCase() : ''
  const owner = snapshot.bookings.find((b) => b.id === id)?.salesOwner
  const scoped = owner ? scopeSnapshot(snapshot, { ...profile, name: owner }) : null
  const booking = scoped?.bookings.find((b) => b.id === id)
  const summary = booking && casesFor(scoped!).find((c) => c.bookingId === id)
  if (!summary) return `${BOOKING_ID.test(id) ? id : 'That booking'} is not in Mortar.`
  // `usualPapers` reads every event it is given, so it gets this booking's only.
  const events = scoped!.events.filter((e) => e.bookingId === id)
  const rows = usualPapers(booking, summary, events)
  if (rows.length === 0) return `No papers apply to ${id}.`
  return rows.map((p) => `${DOCUMENT_LABELS[p.document]}: ${p.state.replace('_', ' ')}`).join('\n')
}

/**
 * Runs one tool call the way `accessFor` allows it. An agent key's model gets tokens for the people, ICs and phone
 * numbers on a case: free text is masked whole, then the finished answer passes the same mask.
 */
export async function runFor(
  { principal, masked }: ReturnType<typeof accessFor>,
  name: string,
  args: ToolInput,
  db: Database
): Promise<string> {
  const { profile, bookings } = principal
  if (!masked) return runTool(name, args, profile, db)

  const full = await db.snapshot()
  let snapshot: Snapshot = {
    ...full,
    // A contact typed after the bank's name goes with its brackets, before any search can match it.
    applications: full.applications.map((a) => ({ ...a, bank: a.bank.replace(/\s*\(.*$/, '') }))
  }
  // The external key: everything below, the masker included, sees the listed bookings only.
  if (bookings) {
    snapshot = {
      ...snapshot,
      bookings: snapshot.bookings.filter((b) => bookings.has(b.id)),
      applications: snapshot.applications.filter((a) => bookings.has(a.bookingId))
    }
  }
  const scoped = bookings ? snapshot : scopeSnapshot(snapshot, profile)
  const read = async (from: Snapshot) =>
    bookings
      ? getPapers(from, profile, args.bookingId)
      : runTool(name, args, profile, { snapshot: async () => from } as unknown as Database)

  const mask = createTurnMask([
    ...scoped.bookings.flatMap((b) => [b.project, b.legalFirm]),
    ...scoped.applications.map((a) => a.bank)
  ])
  // Learn the bookings the answer is about, then write it again with their free text masked. An answer can repeat an
  // id the caller typed, so only a booking the caller may read counts.
  const mentioned = bookings ?? new Set((await read(snapshot)).match(/\bBK-\d{3,6}\b/g))
  const about = scoped.bookings.filter((b) => mentioned.has(b.id))
  const named = new Set(about.map((b) => b.id))
  for (const booking of about) {
    mask.learnBooking(
      booking,
      scoped.messages.filter((m) => m.bookingId === booking.id),
      scoped.applications.filter((a) => a.bookingId === booking.id)
    )
  }
  for (const e of snapshot.events)
    if (named.has(e.bookingId) && !NOT_A_PERSON.test(e.reportedBy)) mask.learnName(e.reportedBy)
  for (const t of snapshot.tasks) if (named.has(t.bookingId)) mask.learnName(t.ownerName)
  const answer = await read({
    ...snapshot,
    messages: snapshot.messages.map((m) => (named.has(m.bookingId) ? { ...m, body: mask.mask(m.body) } : m)),
    events: snapshot.events.map((e) =>
      named.has(e.bookingId) && e.note ? { ...e, note: mask.mask(e.note.replace(FILE_NAME, '$1 a file')) } : e
    ),
    tasks: snapshot.tasks.map((t) => (named.has(t.bookingId) ? { ...t, title: mask.mask(t.title) } : t))
  })
  return mask.mask(answer, true)
}
