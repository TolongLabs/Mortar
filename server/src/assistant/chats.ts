/**
 * `/api/assistant/chats`: the saved Today and booking threads of the signed-in profile. A thread that is not
 * theirs, or a booking thread they can no longer open, answers as one that does not exist. A turn that depends
 * on a booking they can no longer open is withheld.
 */
import { canAccessBooking, createAssignmentAccessContext } from '@mortar/core'
import type { IsoDate, StaffProfile } from '@mortar/core'
import type { ChatRow } from '../../db/chats'
import type { Database } from '../../db/index'
import { error, json } from '../util'

type Handler = (ctx: { req: Request; params: Record<string, string>; profile: StaffProfile }) => Promise<Response>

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
              const status = statuses.get(action.id)
              if (!status) return []
              const lapsed = status === 'pending' && Date.parse(action.expiresAt) <= at
              return [{ ...action, status: lapsed ? 'expired' : status }]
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
