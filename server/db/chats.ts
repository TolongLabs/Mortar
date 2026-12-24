/**
 * Saved Mortar AI threads. A thread belongs to one profile (either one Today thread per Malaysian day or one
 * thread per booking), and every query here filters by it. A turn keeps the ids of the bookings it depends on,
 * which the routes check again at each read and a booking's deletion follows. Not in the snapshot:
 * `createDatabase` nests this store, so its writes leave the cache alone.
 */
import type { Booking, IsoDate, ReadTyped } from '@mortar/core'
import { SQL } from 'bun'
import type { AssistantAction } from '../src/assistant/actions'
import type { AnalysisBlock, AssistantBlock } from '../src/assistant/blocks'
import { createTurnMask, TOKEN } from '../src/assistant/mask-turn'
import { jsonb } from './mappers'

export const MAX_CHATS = 100
export const MAX_TURNS = 100
export const CHAT_UNUSED_DAYS = 90
/** The lock `addDemoData` and `deleteDemoData` take; saves and booking-thread creation share it. */
const DEMO_LOCK = 20_260_917
/** One profile's threads are counted one request at a time. */
const CHAT_CREATE_LOCK = 20_260_924

export type ThreadTarget = { kind: 'day'; day: IsoDate } | { kind: 'booking'; bookingId: string }

/** A proposal card as the page drew it. */
export type SavedAction = AssistantAction

export interface TurnInput {
  question: string
  answer: string
  status: 'complete' | 'stopped' | 'cut_short' | 'failed'
  citations: string[]
  /** Every booking the turn depends on. Cited, proposed and thread bookings are added to it. */
  bookingIds: string[]
  actions: SavedAction[]
  /** An analysis comes as its drawing, made here from the names staff typed once those are cleaned. */
  blocks: (Exclude<AssistantBlock, AnalysisBlock> | ((read: ReadTyped) => AnalysisBlock))[]
  /** Up to 3 model-written follow-up questions shown under this answer, scrubbed like the answer. */
  suggestions?: string[]
}

export interface ChatRow {
  id: string
  day: IsoDate | null
  bookingId: string | null
  createdAt: string
  updatedAt: string
  usedAt: string
  questionCount: number
}

export interface TurnRow extends Omit<TurnInput, 'blocks' | 'suggestions'> {
  id: string
  blocks: AssistantBlock[]
  suggestions: string[]
  createdAt: string
}

export interface ChatStore {
  /** Makes or finds the profile's thread for a Malaysian day or a booking. Null when the booking is gone. */
  ensure(profileId: string, target: ThreadTarget, now: Date): Promise<string | null>
  /**
   * One turn in one transaction; at `MAX_TURNS` the oldest makes room. False, with nothing saved, when the thread
   * or a booking it depends on is gone, or the thread is another profile's.
   */
  saveTurn(profileId: string, chatId: string, turn: TurnInput, now: Date): Promise<boolean>
  list(profileId: string): Promise<ChatRow[]>
  /** The newest question in each of the profile's threads, by thread id, with the bookings its turn depends on. */
  lastTurns(profileId: string): Promise<Map<string, { question: string; bookingIds: string[] }>>
  /**
   * The thread and its turns in one transaction, marked as used now when unexpired; `null` unless `profileId`
   * owns it, it is within `CHAT_UNUSED_DAYS`, and (if given) any booking thread is in `allowedBookings`.
   */
  get(
    profileId: string,
    id: string,
    now: Date,
    allowedBookings?: ReadonlySet<string>
  ): Promise<(ChatRow & { turns: TurnRow[] }) | null>
  /** Deletes the thread if owned (and accessible if `allowedBookings` is given). */
  remove(profileId: string, id: string, allowedBookings?: ReadonlySet<string>): Promise<boolean>
  /**
   * The status of each of these proposals that `profileId` asked for and that still has a row, with the due date
   * it holds now: a person can change it after the turn was saved.
   */
  actionStatuses(profileId: string, ids: string[]): Promise<Map<string, { status: string; dueOn?: string }>>
  /** Every profile's threads unused for `CHAT_UNUSED_DAYS`. It never waits: one in use now is left for the next run. */
  purgeUnused(now: Date): Promise<void>
}

/** A `text[]` value from a list, for `booking_ids` and booking access checks. */
const textList = (sql: SQL, values: string[]) =>
  sql`array(select jsonb_array_elements_text(${JSON.stringify(values)}::text::jsonb))`

/** Read as written, whatever digits surround it: a booking ID, a unit, a date, an amount in ringgit. */
const KEPT =
  /\bBK-\d{3,6}\b|\b[A-Z]-\d{1,3}[A-Z]?-\d{1,3}[A-Z]?\b|(?<!\d[/.-])\b(?:19|20)\d{2}[/-]\d{2}[/-]\d{2}\b(?![/.-]\d)|(?<!\d[/.-])\b(?:0?[1-9]|[12]\d|3[01])[/.-](?:0?[1-9]|1[0-2])[/.-](?:19|20)\d{2}\b(?![/.-]\d)|\b(?:RM|MYR) ?(?:\d{1,3}(?:,\d{3})+|\d{1,8})(?:\.\d{1,2})?(?![.,]?\d)/gi
/** Any other run of 8 digits or more, however it is parted. */
const LONG_NUMBER = /\+?\(?\d(?:(?:[ ()./_\u2010-\u2015\u2212-]|,(?=\d))*\d){7,}/g
/** An email address the masker's own rule misses: spaces around the @, or letters outside ASCII. */
const EMAIL = /[^\s@]{1,64} ?@ ?[^\s@]{1,190}\.[^\s@]{1,24}/g
/** A house number and its street, which the masker knows only by some street words. */
const STREET =
  /\b\d{1,4}[A-Z]?,? +(?:(?:kampung|kg|taman|jalan|jln|lorong|persiaran|lebuh|lebuhraya)\b|(?:\p{L}+ ){1,2}(?:road|rd|street|st|avenue|ave|lane)\b(?=\.?\s*(?:,|\d|$)))[^\n]*/gimu
/** The same with its name in capitals, wherever it stands in a sentence. */
const STREET_NAME = /\b\d{1,4}[A-Z]?,? +(?:\p{Lu}[\p{L}'-]* ){1,3}(?:Road|Rd|Street|St|Avenue|Ave|Lane)\b[^\n]*/gu
/** The first private-use character: stands in for a kept piece while the text around it is read. */
const HELD = 0xe000

/**
 * The masker joins spaces, and drops a blank line where it splits a long text. Lines with words match one to one, so
 * each goes back in its place behind the spaces it began with, which tell a nested list.
 */
const keepIndents = (clean: (text: string) => string) => (text: string) => {
  const cleaned = clean(text)
  const lines = text.split('\n')
  const after = cleaned.split('\n').filter((line) => line.trim())
  if (lines.filter((line) => line.trim()).length !== after.length) return cleaned
  return lines.map((line) => (line.trim() ? /^ */.exec(line)![0] + after.shift()!.trimStart() : '')).join('\n')
}

/**
 * What a thread may store: names and amounts come back through mask-turn's `restore`, as on the page, and nothing
 * else does. A saved text outlives its question, so it is also read for numbers and streets the masker cannot tell.
 * `drawn` is for text Mortar wrote from its records: what reads as an address there is the project or the unit.
 */
function scrubWith(mask: ReturnType<typeof createTurnMask>, drawn = false) {
  const streets = (text: string) => text.replace(STREET, '[hidden]').replace(STREET_NAME, '[hidden]')
  const clean = (text: string) => {
    const kept: string[] = []
    const masked = mask.maskAsked(text)
    const readable = drawn ? masked.replace(TOKEN, (t) => (t.startsWith('[ADDR') ? mask.unmask(t) : t)) : masked
    const shown = readable.replace(TOKEN, (t) => mask.restore(t) ?? '[hidden]').replace(EMAIL, '[hidden]')
    return (
      (drawn ? shown : streets(shown))
        .replace(KEPT, (piece) => String.fromCharCode(HELD + kept.push(piece) - 1))
        .replace(LONG_NUMBER, '[hidden]')
        // The masker can take one part of a number and leave the rest.
        .replace(
          /(?:\d{1,20} ?[./_\u2010-\u2015\u2212-] ?){0,8}\[hidden\](?: ?[./_\u2010-\u2015\u2212-] ?\d+)*/g,
          '[hidden]'
        )
        .replace(/[\ue000-\uf8ff]/g, (c) => kept[c.charCodeAt(0) - HELD] ?? '')
    )
  }
  // The masker reads "lot" and what follows as an address. Without a number after it, it is an ordinary word.
  return (text: string) =>
    text
      .split(/(\s?\blots?\b(?! ?(?:no\.? ?)?[A-Z]?-?\d)\s?)/i)
      .map((part, i) => (i % 2 ? part : clean(part)))
      .join('')
}

const cutoffAt = (now: Date) => new Date(now.getTime() - CHAT_UNUSED_DAYS * 86_400_000)

const iso = (value: unknown) => new Date(value as string).toISOString()

const toChat = (r: Record<string, unknown>): ChatRow => ({
  id: String(r.id),
  day: r.day ? (String(r.day).slice(0, 10) as IsoDate) : null,
  bookingId: r.booking_id ? String(r.booking_id) : null,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
  usedAt: iso(r.used_at),
  questionCount: Number(r.question_count ?? 0)
})

const toTurn = (r: Record<string, unknown>): TurnRow => ({
  id: String(r.id),
  question: String(r.question),
  answer: String(r.answer),
  status: r.status as TurnRow['status'],
  citations: jsonb<string[]>(r.citations),
  bookingIds: jsonb<string[]>(r.booking_ids),
  actions: jsonb<SavedAction[]>(r.actions),
  blocks: jsonb<AssistantBlock[]>(r.blocks),
  suggestions: jsonb<string[]>(r.suggestions),
  createdAt: iso(r.created_at)
})

/** Keeps at most `MAX_CHATS` rows per profile, locking victims in ID order so eviction cannot deadlock. */
async function trimProfileThreads(tx: SQL, profileId: string, keepId: string): Promise<void> {
  const old = await tx`select id from assistant_chats where id in (
      select id from assistant_chats where profile_id = ${profileId} and id <> ${keepId}
      order by used_at desc, id offset ${MAX_CHATS - 1}
    ) order by id for update`
  if (old.length === 0) return
  await tx`delete from assistant_chats where id in ${tx(old.map((r: { id: string }) => r.id))}`
}

/**
 * Deletes every thread belonging to one of `bookingIds` and every turn that depends on one. The caller's
 * transaction already holds the bookings' row locks, and threads are locked in ID order.
 */
export async function dropTurnsOf(tx: SQL, bookingIds: string[]): Promise<void> {
  if (bookingIds.length === 0) return
  const hit = await tx`select id from assistant_chats
    where booking_id = any(${textList(tx, bookingIds)})
      or id in (select chat_id from assistant_turns where booking_ids && ${textList(tx, bookingIds)})
    order by id for update`
  if (hit.length === 0) return
  await tx`delete from assistant_turns where booking_ids && ${textList(tx, bookingIds)}`
  await tx`delete from assistant_chats where booking_id = any(${textList(tx, bookingIds)})`
}

export function createChatStore(sql: SQL): ChatStore {
  return {
    async ensure(profileId, target, now) {
      return sql.begin(async (tx) => {
        if (target.kind === 'booking') {
          await tx`select pg_advisory_xact_lock_shared(${DEMO_LOCK})`
          // Booking before thread: matches `deleteBooking` and `undoImport`.
          const held = await tx`select id from bookings where id = ${target.bookingId} for key share`
          if (held.length === 0) return null
        }
        await tx`select pg_advisory_xact_lock(${CHAT_CREATE_LOCK}::int, hashtext(${profileId}))`
        // One past its unused days is gone already, so its old turns never come back with it.
        await tx`delete from assistant_chats where profile_id = ${profileId} and used_at < ${cutoffAt(now)}
          and ${target.kind === 'day' ? tx`day = ${target.day}` : tx`booking_id = ${target.bookingId}`}`
        const id = crypto.randomUUID()
        const made =
          target.kind === 'day'
            ? await tx`insert into assistant_chats (id, profile_id, day, booking_id, created_at, updated_at, used_at)
                values (${id}, ${profileId}, ${target.day}, null, ${now}, ${now}, ${now})
                on conflict (profile_id, day) where day is not null do nothing returning id`
            : await tx`insert into assistant_chats (id, profile_id, day, booking_id, created_at, updated_at, used_at)
                values (${id}, ${profileId}, null, ${target.bookingId}, ${now}, ${now}, ${now})
                on conflict (profile_id, booking_id) where booking_id is not null do nothing returning id`
        if (made.length === 0) {
          const [existing] =
            target.kind === 'day'
              ? await tx`select id from assistant_chats where profile_id = ${profileId} and day = ${target.day}`
              : await tx`select id from assistant_chats where profile_id = ${profileId} and booking_id = ${target.bookingId}`
          return existing ? String(existing.id) : null
        }
        await trimProfileThreads(tx, profileId, id)
        return id
      })
    },

    async saveTurn(profileId, chatId, turn, now) {
      try {
        return await sql.begin(async (tx) => {
          await tx`select pg_advisory_xact_lock_shared(${DEMO_LOCK})`
          // Read the immutable booking link before locking bookings so lock order stays bookings -> threads.
          const [meta] = await tx`select booking_id from assistant_chats
            where id = ${chatId} and profile_id = ${profileId}`
          if (!meta) return false
          const bookingIds = [
            ...new Set([
              ...(meta.booking_id ? [String(meta.booking_id)] : []),
              ...turn.bookingIds,
              ...turn.citations,
              ...turn.actions.map((a) => a.bookingId),
              ...turn.blocks.flatMap((b) => ('bookingId' in b ? [b.bookingId] : []))
            ])
          ].sort()
          const mask = createTurnMask()
          if (bookingIds.length > 0) {
            const held = await tx`select buyer, sales_owner, loan_owner from bookings
              where id in ${tx(bookingIds)} order by id for key share`
            if (held.length !== bookingIds.length) return false
            for (const b of held) {
              mask.learnBooking(
                {
                  buyer: jsonb<Booking['buyer']>(b.buyer),
                  salesOwner: String(b.sales_owner),
                  loanOwner: String(b.loan_owner)
                } as Booking,
                [],
                []
              )
            }
          }
          const owned = await tx`select id from assistant_chats where id = ${chatId} and profile_id = ${profileId}
              and used_at >= ${cutoffAt(now)} for update`
          if (owned.length === 0) return false
          // A full thread makes room by losing its oldest turn.
          await tx`delete from assistant_turns where id in (
            select id from assistant_turns where chat_id = ${chatId} order by id desc offset ${MAX_TURNS - 1})`
          const scrub = keepIndents(scrubWith(mask))
          // Mortar wrote a block's message, so it is kept as drawn: with no name taught, "Hi Test," stays a first name.
          const scrubDrawn = scrubWith(createTurnMask(), true)
          // A bank's, a project's and a unit's name are typed by staff.
          const scrubTyped = scrubWith(createTurnMask())
          await tx`insert into assistant_turns (chat_id, question, answer, status, citations, booking_ids, actions, blocks, suggestions, created_at)
            values (${chatId}, ${scrub(turn.question)}, ${scrub(turn.answer)}, ${turn.status},
              ${JSON.stringify(turn.citations)}::text::jsonb, ${textList(tx, bookingIds)},
              ${JSON.stringify(
                turn.actions.map((a) => ({
                  id: a.id,
                  kind: a.kind,
                  bookingId: a.bookingId,
                  title: scrub(a.title),
                  summary: scrub(a.summary),
                  owner: a.owner && scrub(a.owner),
                  dueOn: a.dueOn,
                  expiresAt: a.expiresAt
                }))
              )}::text::jsonb,
              ${JSON.stringify(
                turn.blocks.map((b) =>
                  typeof b === 'function'
                    ? b(scrubTyped)
                    : b.kind === 'buyer_message'
                      ? { ...b, en: scrubDrawn(b.en), ms: scrubDrawn(b.ms) }
                      : b.kind === 'booking_progress'
                        ? { ...b, papers: b.papers.map((p) => ({ ...p, banks: p.banks.map(scrubTyped) })) }
                        : b.kind === 'figures'
                          ? // Its figures are Mortar's, checked when it was drawn. Its words are the model's, like the answer.
                            {
                              ...b,
                              title: scrub(b.title),
                              columns: b.columns.map(scrub),
                              rows: b.rows.map((row) => ({
                                label: scrub(row.label),
                                values: row.values.map((v) => (v.value === null ? { ...v, text: scrub(v.text) } : v))
                              }))
                            }
                          : b.kind === 'diagram'
                            ? {
                                ...b,
                                title: scrub(b.title),
                                lanes: b.lanes.map(scrub),
                                axes: b.axes && {
                                  x: [scrub(b.axes.x[0]), scrub(b.axes.x[1])],
                                  y: [scrub(b.axes.y[0]), scrub(b.axes.y[1])]
                                },
                                nodes: b.nodes.map((n) => ({
                                  ...n,
                                  label: scrub(n.label),
                                  note: n.note && scrub(n.note),
                                  // The same words as its lane's, so they still match once scrubbed.
                                  lane: n.lane && scrub(n.lane),
                                  when: n.when && scrub(n.when)
                                })),
                                edges: b.edges.map((e) => ({ ...e, label: e.label && scrub(e.label) }))
                              }
                            : b.kind === 'document'
                              ? {
                                  ...b,
                                  title: scrub(b.title),
                                  to: b.to && scrub(b.to),
                                  subject: b.subject && scrub(b.subject),
                                  body: scrub(b.body)
                                }
                              : b.kind === 'next_step'
                                ? {
                                    ...b,
                                    why: scrub(b.why),
                                    sentence: scrub(b.sentence),
                                    say: b.say === null ? null : scrub(b.say)
                                  }
                                : b.kind === 'thread_ask'
                                  ? { ...b, question: scrub(b.question), answer: scrub(b.answer) }
                                  : b
                )
              )}::text::jsonb,
              ${JSON.stringify((turn.suggestions ?? []).map(scrub))}::text::jsonb, ${now})`
          await tx`update assistant_chats set updated_at = ${now}, used_at = ${now} where id = ${chatId}`
          return true
        })
      } catch (e) {
        console.error('chats: save failed', e instanceof SQL.PostgresError ? e.errno || e.code : 'error')
        throw new Error('chat save failed')
      }
    },

    async list(profileId) {
      const rows = await sql`select c.id, c.day::text as day, c.booking_id, c.created_at, c.updated_at, c.used_at,
          (select count(*)::int from assistant_turns t where t.chat_id = c.id) as question_count
        from assistant_chats c where c.profile_id = ${profileId} order by c.used_at desc, c.id`
      return rows.map(toChat)
    },

    async lastTurns(profileId) {
      const rows =
        await sql`select distinct on (t.chat_id) t.chat_id, t.question, to_jsonb(t.booking_ids) as booking_ids
        from assistant_turns t join assistant_chats c on c.id = t.chat_id
        where c.profile_id = ${profileId} order by t.chat_id, t.id desc`
      return new Map(
        rows.map((r: Record<string, unknown>) => [
          String(r.chat_id),
          { question: String(r.question), bookingIds: jsonb<string[]>(r.booking_ids) }
        ])
      )
    },

    async get(profileId, id, now, allowedBookings) {
      return sql.begin(async (tx) => {
        const [chat] = await tx`update assistant_chats set used_at = greatest(used_at, ${now})
          where id = ${id} and profile_id = ${profileId} and used_at >= ${cutoffAt(now)}
            ${allowedBookings ? tx`and (booking_id is null or booking_id = any(${textList(tx, [...allowedBookings])}))` : tx``}
          returning id, day::text as day, booking_id, created_at, updated_at, used_at`
        if (!chat) return null
        const rows = await tx`select id::text as id, question, answer, status, citations,
            to_jsonb(booking_ids) as booking_ids, actions, blocks, suggestions, created_at
          from assistant_turns where chat_id = ${id} order by assistant_turns.id`
        const turns = rows.map(toTurn)
        return { ...toChat({ ...chat, question_count: turns.length }), turns }
      })
    },

    async remove(profileId, id, allowedBookings) {
      const rows = await sql`delete from assistant_chats
        where id = ${id} and profile_id = ${profileId}
          ${allowedBookings ? sql`and (booking_id is null or booking_id = any(${textList(sql, [...allowedBookings])}))` : sql``}
        returning id`
      return rows.length > 0
    },

    async actionStatuses(profileId, ids) {
      if (ids.length === 0) return new Map()
      const rows = await sql`select id, status, args->>'dueOn' as due_on from assistant_actions
        where requested_by = ${profileId} and id in ${sql(ids)}`
      return new Map(
        rows.map((r: { id: string; status: string; due_on: string | null }) => [
          r.id,
          { status: r.status, ...(r.due_on ? { dueOn: r.due_on } : {}) }
        ])
      )
    },

    async purgeUnused(now) {
      await sql`delete from assistant_chats where id in
        (select id from assistant_chats where used_at < ${cutoffAt(now)} for update skip locked)`
    }
  }
}
