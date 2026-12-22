/**
 * Saved Mortar AI chats. A chat belongs to one profile, and every query here filters by it. A turn keeps the
 * ids of the bookings it depends on, which the routes check again at each read and a booking's deletion
 * follows. Not in the snapshot: `createDatabase` nests this store, so its writes leave the cache alone.
 */
import { SQL } from 'bun'
import { maskForAi, type KnownValue } from '../src/documents/mask'
import { jsonb } from './mappers'

export const MAX_CHATS = 100
export const MAX_TURNS = 100
export const MAX_CHAT_TITLE = 80
export const CHAT_UNUSED_DAYS = 90
/** The lock `addDemoData` and `deleteDemoData` take; a save shares it, so it never lands across a reset. */
const DEMO_LOCK = 20_260_917
/** One profile's chats are counted one request at a time. */
const CHAT_CREATE_LOCK = 20_260_924

export interface SavedAction {
  id: string
  bookingId: string
  summary: string
  expiresAt: string
}

export interface TurnInput {
  question: string
  answer: string
  status: 'complete' | 'stopped' | 'cut_short' | 'failed'
  citations: string[]
  /** Every booking the turn depends on. Cited and proposed bookings are added to it. */
  bookingIds: string[]
  actions: SavedAction[]
}

export interface ChatRow {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  bookingIds: string[]
}

export interface TurnRow extends TurnInput {
  id: string
  createdAt: string
}

export interface ChatStore {
  /** Makes the chat, or finds it. False when the id belongs to another profile. */
  create(profileId: string, id: string, now: Date): Promise<boolean>
  /**
   * One turn in one transaction. False, with nothing saved, when the chat or a booking it depends on is gone,
   * the chat is another profile's, or it already holds `MAX_TURNS`.
   */
  saveTurn(profileId: string, chatId: string, turn: TurnInput, now: Date): Promise<boolean>
  list(profileId: string): Promise<ChatRow[]>
  /** The chat and its turns, marked as used now; `null` unless `profileId` owns it. */
  get(profileId: string, id: string, now: Date): Promise<(ChatRow & { turns: TurnRow[] }) | null>
  rename(profileId: string, id: string, title: string, now: Date): Promise<boolean>
  remove(profileId: string, id: string): Promise<boolean>
  /** The status of each of these proposals that `profileId` asked for and that still has a row. */
  actionStatuses(profileId: string, ids: string[]): Promise<Map<string, string>>
  /** Every profile's chats unused for `CHAT_UNUSED_DAYS`. */
  purgeUnused(now: Date): Promise<void>
}

/** A saved chat holds no IC, phone, email or account number. Names and amounts stay, or it cannot be read. */
function scrub(text: string, known: KnownValue[] = []): string {
  const { masked, placeholders } = maskForAi(text, known, Infinity)
  return Object.entries(placeholders)
    .reduce(
      (out, [token, real]) => (/^\[(NAME|ADDR|AMOUNT|REF)_/.test(token) ? out.split(token).join(real) : out),
      masked
    )
    .replace(/\[(IC|PHONE|EMAIL|ACCOUNT)_\d+\]/g, '[hidden]')
}

const cutTitle = (title: string, known: KnownValue[] = []) =>
  Array.from(scrub(title, known).trim()).slice(0, MAX_CHAT_TITLE).join('')

/** A `text[]` value from a list, for `booking_ids`. */
const textList = (sql: SQL, values: string[]) =>
  sql`array(select jsonb_array_elements_text(${JSON.stringify(values)}::text::jsonb))`

const iso = (value: unknown) => new Date(value as string).toISOString()

const toChat = (r: Record<string, unknown>): ChatRow => ({
  id: String(r.id),
  title: String(r.title),
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
  bookingIds: jsonb<string[]>(r.booking_ids ?? [])
})

/**
 * Deletes every turn that depends on one of `bookingIds`, and the title of its chat, which was made from a
 * question and may name the booking. The caller's transaction already holds the bookings' row locks.
 */
export async function dropTurnsOf(tx: SQL, bookingIds: string[]): Promise<void> {
  // Chats first and in one order, the order a chat's own deletion takes them in.
  const hit = await tx`select id from assistant_chats where id in
    (select chat_id from assistant_turns where booking_ids && ${textList(tx, bookingIds)}) order by id for update`
  if (hit.length === 0) return
  await tx`delete from assistant_turns where booking_ids && ${textList(tx, bookingIds)}`
  await tx`update assistant_chats set title = '' where id in ${tx(hit.map((r: { id: string }) => r.id))}`
}

export function createChatStore(sql: SQL): ChatStore {
  return {
    async create(profileId, id, now) {
      return sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(${CHAT_CREATE_LOCK}::int, hashtext(${profileId}))`
        const made = await tx`insert into assistant_chats (id, profile_id, created_at, updated_at, used_at)
          values (${id}, ${profileId}, ${now}, ${now}, ${now}) on conflict (id) do nothing returning id`
        if (made.length === 0) {
          return (await tx`select 1 from assistant_chats where id = ${id} and profile_id = ${profileId}`).length > 0
        }
        await tx`delete from assistant_chats where id in (select id from assistant_chats
          where profile_id = ${profileId} and id <> ${id} order by used_at desc, id offset ${MAX_CHATS - 1})`
        return true
      })
    },

    async saveTurn(profileId, chatId, turn, now) {
      const bookingIds = [
        ...new Set([...turn.bookingIds, ...turn.citations, ...turn.actions.map((a) => a.bookingId)])
      ].sort()
      return sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock_shared(${DEMO_LOCK})`
        // Bookings before the chat: a booking's deletion takes them in this order too.
        // The buyers' own IC and phone numbers, which may not have the shape the masker knows.
        const known: KnownValue[] = []
        if (bookingIds.length > 0) {
          const held = await tx`select buyer ->> 'ic' as ic, buyer ->> 'phone' as phone from bookings
            where id in ${tx(bookingIds)} order by id for key share`
          if (held.length !== bookingIds.length) return false
          for (const b of held) known.push({ kind: 'ic', value: b.ic ?? '' }, { kind: 'phone', value: b.phone ?? '' })
        }
        const owned =
          await tx`select id from assistant_chats where id = ${chatId} and profile_id = ${profileId} for update`
        if (owned.length === 0) return false
        const [{ n }] = await tx`select count(*)::int as n from assistant_turns where chat_id = ${chatId}`
        if (n >= MAX_TURNS) return false
        await tx`insert into assistant_turns (chat_id, question, answer, status, citations, booking_ids, actions, created_at)
          values (${chatId}, ${scrub(turn.question, known)}, ${scrub(turn.answer, known)}, ${turn.status},
            ${JSON.stringify(turn.citations)}::text::jsonb, ${textList(tx, bookingIds)},
            ${JSON.stringify(turn.actions.map((a) => ({ ...a, summary: scrub(a.summary, known) })))}::text::jsonb, ${now})`
        // Only a chat's first turn names it, so the title never outlives the turn whose bookings guard it.
        await tx`update assistant_chats set updated_at = ${now}, used_at = ${now},
          title = case when title = '' and ${n === 0} then ${cutTitle(turn.question, known)} else title end
          where id = ${chatId}`
        return true
      })
    },

    async list(profileId) {
      const rows = await sql`select c.*, coalesce((select jsonb_agg(distinct b) from assistant_turns t,
          unnest(t.booking_ids) as b where t.chat_id = c.id), '[]'::jsonb) as booking_ids
        from assistant_chats c where c.profile_id = ${profileId} order by c.updated_at desc, c.id`
      return rows.map(toChat)
    },

    async get(profileId, id, now) {
      const [chat] = await sql`update assistant_chats set used_at = greatest(used_at, ${now})
        where id = ${id} and profile_id = ${profileId} returning *`
      if (!chat) return null
      const rows = await sql`select id::text as id, question, answer, status, citations,
          to_jsonb(booking_ids) as booking_ids, actions, created_at
        from assistant_turns where chat_id = ${id} order by assistant_turns.id`
      const turns: TurnRow[] = rows.map((r: Record<string, unknown>) => ({
        id: String(r.id),
        question: String(r.question),
        answer: String(r.answer),
        status: r.status as TurnRow['status'],
        citations: jsonb<string[]>(r.citations),
        bookingIds: jsonb<string[]>(r.booking_ids),
        actions: jsonb<SavedAction[]>(r.actions),
        createdAt: iso(r.created_at)
      }))
      return { ...toChat(chat), bookingIds: [...new Set(turns.flatMap((t) => t.bookingIds))], turns }
    },

    async rename(profileId, id, title, now) {
      const rows = await sql`update assistant_chats set title = ${cutTitle(title)}, used_at = ${now}
        where id = ${id} and profile_id = ${profileId} returning id`
      return rows.length > 0
    },

    async remove(profileId, id) {
      const rows = await sql`delete from assistant_chats where id = ${id} and profile_id = ${profileId} returning id`
      return rows.length > 0
    },

    async actionStatuses(profileId, ids) {
      if (ids.length === 0) return new Map()
      const rows = await sql`select id, status from assistant_actions
        where requested_by = ${profileId} and id in ${sql(ids)}`
      return new Map(rows.map((r: { id: string; status: string }) => [r.id, r.status]))
    },

    async purgeUnused(now) {
      const cutoff = new Date(now.getTime() - CHAT_UNUSED_DAYS * 86_400_000)
      await sql`delete from assistant_chats where used_at < ${cutoff}`
    }
  }
}
