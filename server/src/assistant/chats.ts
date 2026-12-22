/**
 * `/api/assistant/chats`: the saved chats of the signed-in profile. A chat that is not theirs answers as one
 * that does not exist. A turn that depends on a booking they can no longer open is withheld, and the chat then
 * has no title, so the page shows its date.
 */
import { canAccessBooking, createAssignmentAccessContext } from '@mortar/core'
import type { IsoDate, StaffProfile } from '@mortar/core'
import { MAX_CHAT_TITLE, type ChatRow } from '../../db/chats'
import type { Database } from '../../db/index'
import { body, error, isString, json, tooLong } from '../util'

type Handler = (ctx: { req: Request; params: Record<string, string>; profile: StaffProfile }) => Promise<Response>

export function chatRoutes(db: Database, now: () => Date, today: () => IsoDate): [string, string, Handler][] {
  const notFound = () => error(404, 'chat not found')
  const off = () => error(503, 'saved chats are not configured on this server')

  /** The bookings this person may open now. A deleted one is not among them. */
  const openableBy = async (profile: StaffProfile) => {
    const data = await db.caseData()
    const context = createAssignmentAccessContext(data, today())
    return new Set(data.bookings.filter((b) => canAccessBooking(b, profile, context)).map((b) => b.id))
  }

  const summary = ({ id, title, createdAt, updatedAt, bookingIds }: ChatRow, openable: Set<string>) => ({
    id,
    title: title && bookingIds.every((b) => openable.has(b)) ? title : null,
    createdAt,
    updatedAt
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
        return json({ chats: rows.map((chat) => summary(chat, openable)) })
      }
    ],
    [
      'GET',
      '/api/assistant/chats/:id',
      async ({ profile, params }) => {
        if (!db.chats) return off()
        const chat = await db.chats.get(profile.id, params.id!, now())
        if (!chat) return notFound()
        // Read after the turns, so a booking removed in between is already out of reach.
        const openable = await openableBy(profile)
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
        return json({ ...summary(chat, openable), turns })
      }
    ],
    [
      'PATCH',
      '/api/assistant/chats/:id',
      async ({ req, profile, params }) => {
        if (!db.chats) return off()
        const b = await body(req)
        if (!b || !isString(b.title)) return error(400, 'title is required')
        const title = b.title.trim()
        const long = tooLong('title', title, MAX_CHAT_TITLE)
        if (long) return long
        if (!(await db.chats.rename(profile.id, params.id!, title, now()))) return notFound()
        return json({ ok: true })
      }
    ],
    [
      'DELETE',
      '/api/assistant/chats/:id',
      async ({ profile, params }) => {
        if (!db.chats) return off()
        if (!(await db.chats.remove(profile.id, params.id!))) return notFound()
        return json({ ok: true })
      }
    ]
  ]
}
