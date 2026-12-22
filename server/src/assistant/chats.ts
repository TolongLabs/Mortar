/**
 * `/api/assistant/chats`: the saved Today and booking threads of the signed-in profile. A thread that is not
 * theirs, or a booking thread they can no longer open, answers as one that does not exist. A turn that depends
 * on a booking they can no longer open is withheld.
 */
import { canAccessBooking, createAssignmentAccessContext, todayInMalaysia } from '@mortar/core'
import type { IsoDate, StaffProfile } from '@mortar/core'
import type { ChatRow, ChatStore, TurnInput, TurnRow } from '../../db/chats'
import type { Database } from '../../db/index'
import { error, json } from '../util'

type Handler = (ctx: { req: Request; params: Record<string, string>; profile: StaffProfile }) => Promise<Response>

/** The saved thread of one streamed question. */
export interface OpenThread {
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
    earlier,
    async save(turn) {
      // The store logs its own failure.
      return id ? store.saveTurn(profileId, id, turn, now()).catch(() => false) : false
    }
  }
}

export function chatRoutes(db: Database, now: () => Date, today: () => IsoDate): [string, string, Handler][] {
  const notFound = () => error(404, 'chat not found')
  const off = () => error(503, 'saved threads are not configured on this server')

  /** The bookings this person may open now. A deleted one is not among them. */
  const openableBy = async (profile: StaffProfile) => {
    const data = await db.caseData()
    const context = createAssignmentAccessContext(data, today())
    return new Set(data.bookings.filter((b) => canAccessBooking(b, profile, context)).map((b) => b.id))
  }

  const summary = ({ id, day, bookingId, createdAt, updatedAt, usedAt, questionCount }: ChatRow) => ({
    id,
    ...(day ? { day } : { bookingId }),
    createdAt,
    updatedAt,
    usedAt,
    questionCount
  })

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
        const allowed = await openableBy(profile)
        const chat = await db.chats.get(profile.id, params.id!, now(), allowed)
        if (!chat) return notFound()
        // Read after the turns, so a booking removed or reassigned in between is already out of reach.
        const openable = await openableBy(profile)
        if (chat.bookingId && !openable.has(chat.bookingId)) return notFound()
        const statuses = await db.chats.actionStatuses(
          profile.id,
          chat.turns.flatMap((t) => t.actions.map((a) => a.id))
        )
        const at = now().getTime()
        const turns = chat.turns.map(({ bookingIds, actions, ...turn }) => {
          if (!bookingIds.every((b) => openable.has(b)))
            return { id: turn.id, createdAt: turn.createdAt, withheld: true }
          return {
            ...turn,
            // A card whose row is gone is not shown; a pending one past its time has expired.
            actions: actions.flatMap((action) => {
              const row = statuses.get(action.id)
              if (!row) return []
              const lapsed = row.status === 'pending' && Date.parse(action.expiresAt) <= at
              return [{ ...action, ...row, status: lapsed ? 'expired' : row.status }]
            })
          }
        })
        return json({ ...summary(chat), turns })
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
