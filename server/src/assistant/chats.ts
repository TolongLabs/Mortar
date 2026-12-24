/**
 * `/api/assistant/chats`: the saved Today and booking threads of the signed-in profile. A thread that is not
 * theirs, or a booking thread they can no longer open, answers as one that does not exist. A turn that depends
 * on a booking they can no longer open is withheld.
 */
import { canAccessBooking, createAssignmentAccessContext, todayInMalaysia } from '@mortar/core'
import type { Booking, IsoDate, StaffProfile } from '@mortar/core'
import type { ChatRow, ChatStore, TurnInput, TurnRow } from '../../db/chats'
import type { Database } from '../../db/index'
import { error, json } from '../util'

type Handler = (ctx: { req: Request; params: Record<string, string>; profile: StaffProfile }) => Promise<Response>

/** The saved thread of one streamed question. */
export interface OpenThread {
  /** Null when it could not be opened: the booking is gone, or the database did not answer. */
  id: string | null
  /** The turns already saved, oldest first. */
  earlier: TurnRow[]
  /** Whether the turn is in the thread. */
  save(turn: TurnInput): Promise<boolean>
}

/**
 * Chosen when the question starts, so a thread deleted while it is answered is not made again. Nothing here throws:
 * a thread that cannot be read or written never costs the person their answer.
 */
export async function openThread(
  store: ChatStore,
  profileId: string,
  bookingId: string | null,
  now: () => Date
): Promise<OpenThread> {
  let id: string | null = null
  let earlier: TurnRow[] = []
  try {
    const at = now()
    const target = bookingId
      ? ({ kind: 'booking', bookingId } as const)
      : ({ kind: 'day', day: todayInMalaysia(at) } as const)
    id = await store.ensure(profileId, target, at)
    if (id) earlier = (await store.get(profileId, id, at))?.turns ?? []
  } catch {
    // A database error can quote the question, so the line is fixed.
    console.error('chats: could not open the thread')
  }
  return {
    id,
    earlier,
    async save(turn) {
      // The store logs its own failure.
      return id ? store.saveTurn(profileId, id, turn, now()).catch(() => false) : false
    }
  }
}

/** The bookings this person may open now, by id. A deleted one is not among them. */
export async function openBookings(db: Database, profile: StaffProfile, today: IsoDate): Promise<Map<string, Booking>> {
  const data = await db.caseData()
  const context = createAssignmentAccessContext(data, today)
  return new Map(data.bookings.filter((b) => canAccessBooking(b, profile, context)).map((b) => [b.id, b]))
}

/** Reads one thread with live booking access, withholding and proposal states. Null when not found or closed. */
export async function readSavedThread(
  db: Database,
  profile: StaffProfile,
  id: string,
  at: Date,
  today: IsoDate = todayInMalaysia(at)
) {
  const openable = async () => new Set((await openBookings(db, profile, today)).keys())
  const allowed = await openable()
  const chat = await db.chats!.get(profile.id, id, at, allowed)
  if (!chat) return null
  // Read after the turns, so a booking removed or reassigned in between is already out of reach.
  const open = await openable()
  if (chat.bookingId && !open.has(chat.bookingId)) return null
  const statuses = await db.chats!.actionStatuses(
    profile.id,
    chat.turns.flatMap((t) => t.actions.map((a) => a.id))
  )
  const turns = chat.turns.map(({ bookingIds, actions, ...turn }) => {
    if (!bookingIds.every((b) => open.has(b))) return { id: turn.id, createdAt: turn.createdAt, withheld: true }
    return {
      ...turn,
      // A card whose row is gone is not shown; a pending one past its time has expired.
      actions: actions.flatMap((action) => {
        const row = statuses.get(action.id)
        if (!row) return []
        const lapsed = row.status === 'pending' && Date.parse(action.expiresAt) <= at.getTime()
        return [{ ...action, ...row, status: lapsed ? 'expired' : row.status }]
      })
    }
  })
  return { chat, turns }
}

export function chatRoutes(db: Database, now: () => Date, today: () => IsoDate): [string, string, Handler][] {
  const notFound = () => error(404, 'chat not found')
  const off = () => error(503, 'saved threads are not configured on this server')

  const openableBy = async (profile: StaffProfile) => new Set((await openBookings(db, profile, today())).keys())

  const summary = ({ id, day, bookingId, createdAt, updatedAt, usedAt, questionCount }: ChatRow) => ({
    id,
    ...(day ? { day } : { bookingId }),
    createdAt,
    updatedAt,
    usedAt,
    questionCount
  })

  const readThread = (profile: StaffProfile, id: string) => readSavedThread(db, profile, id, now(), today())

  return [
    [
      'GET',
      '/api/assistant/chats',
      async ({ profile }) => {
        if (!db.chats) return off()
        await db.chats.purgeUnused(now())
        const rows = await db.chats.list(profile.id)
        const openable = await openableBy(profile)
        const open = rows.filter((chat) => !chat.bookingId || openable.has(chat.bookingId))
        const todayDay = today()
        const todayRow = open.find((chat) => chat.day === todayDay)
        return json({
          today: todayRow ? summary(todayRow) : null,
          earlierDays: open
            .filter((chat) => chat.day && chat.day !== todayDay)
            .sort((a, b) => b.day!.localeCompare(a.day!))
            .map(summary),
          bookings: open.filter((chat) => chat.bookingId).map(summary)
        })
      }
    ],
    [
      'GET',
      '/api/assistant/chats/:id',
      async ({ profile, params }) => {
        if (!db.chats) return off()
        const read = await readThread(profile, params.id!)
        if (!read) return notFound()
        return json({ ...summary(read.chat), turns: read.turns })
      }
    ],
    [
      'GET',
      '/api/assistant/chats/:id/jsonl',
      async ({ profile, params }) => {
        if (!db.chats) return off()
        const read = await readThread(profile, params.id!)
        if (!read) return notFound()
        const label = (read.chat.day ?? read.chat.bookingId ?? 'chat').replace(/[^A-Za-z0-9_-]/g, '-')
        return new Response(read.turns.map((turn) => JSON.stringify(turn)).join('\n'), {
          headers: {
            'content-type': 'application/x-ndjson; charset=utf-8',
            'content-disposition': `attachment; filename="mortar-chat-${label}.jsonl"`,
            'cache-control': 'private, no-store',
            'x-content-type-options': 'nosniff'
          }
        })
      }
    ],
    [
      'DELETE',
      '/api/assistant/chats/:id',
      async ({ profile, params }) => {
        if (!db.chats) return off()
        const allowed = await openableBy(profile)
        if (!(await db.chats.remove(profile.id, params.id!, allowed))) return notFound()
        return json({ ok: true })
      }
    ]
  ]
}
