/**
 * PR 3 AC7 (decision: re-match at seed). Jev's saved answers are matched by a hash of what they were
 * asked about, and that includes dates. Seeding the demo on another day recomputes the hash of each
 * saved story answer on the moved data, so the 18 story answers (9 buyer signals and 9 next steps)
 * are not marked stale and read exactly as written. Seeding on 2026-09-18 changes nothing. No AI call
 * is made. Real test database. Skipped without `TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { STORIES, reviewBeforeMoreBanks, summarizeCases, type Message, type NextActionSuggestion } from '@mortar/core'
import { QUESTION_VERSION, extractJob, jevInputHash } from '@mortar/jev'
import { join } from 'node:path'
import { createDatabase } from '../index'
import { rowToMessage } from '../mappers'
import { addDemoData, applySchema, deleteDemoData } from '../reset'

setDefaultTimeout(120_000)
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

interface Saved {
  kind: string
  subjectId: string
  inputHash: string
  answer: Record<string, unknown>
}
/** What the snapshot shows for a saved answer: a saved next step passes through the review-before-more-banks rule. */
const expectedText = (e: { kind: string; answer: Record<string, unknown> }) =>
  withoutMeta(
    e.kind === 'next_action'
      ? (reviewBeforeMoreBanks(e.answer as unknown as NextActionSuggestion) as unknown as Record<string, unknown>)
      : e.answer
  )
const withoutMeta = (answer: Record<string, unknown>) => ({ ...answer, meta: undefined })

describe.skipIf(!TEST_DATABASE_URL)('real dates: saved story Jev answers still match after a shift (AC7)', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const clock = { now: new Date('2026-12-16T10:00:00+08:00') }
  const storyIds = new Set(STORIES.map((s) => s.booking.id))
  let saved: Saved[] = []

  beforeAll(async () => {
    await applySchema(sql)
    saved = (await Bun.file(join(import.meta.dir, '../../fixtures/jev-cache.json')).json()) as Saved[]
  })
  afterAll(async () => {
    await deleteDemoData(sql)
    await addDemoData(sql)
    await sql.end()
  })

  const story = (kind: string) => saved.filter((e) => e.kind === kind && storyIds.has(e.subjectId))

  test('there are 18 saved story answers to check', () => {
    expect(story('signals')).toHaveLength(9)
    expect(story('next_action')).toHaveLength(9)
  })

  test('seeded on 2026-12-16 the 18 story answers are fresh and their text is unchanged', async () => {
    await deleteDemoData(sql)
    await addDemoData(sql, '2026-12-16')
    const snap = await createDatabase(sql, () => clock.now).snapshot()
    expect(snap.meta.referenceDate).toBe('2026-12-16')
    for (const [kind, shown] of [
      ['signals', snap.signals],
      ['next_action', snap.nextActions]
    ] as const) {
      for (const e of story(kind)) {
        const found = (shown as { bookingId: string; meta: { stale: boolean } }[]).find(
          (x) => x.bookingId === e.subjectId
        )
        expect(found, `${kind} ${e.subjectId} is shown`).toBeDefined()
        expect(found!.meta.stale, `${kind} ${e.subjectId} is stale`).toBe(false)
        expect(withoutMeta(found as unknown as Record<string, unknown>), `${kind} ${e.subjectId} text`).toEqual(
          expectedText(e)
        )
      }
    }
  })

  test('seeded on 2026-12-16 every other saved answer (generated bookings) is fresh too and its text is unchanged', async () => {
    await deleteDemoData(sql)
    await addDemoData(sql, '2026-12-16')
    const snap = await createDatabase(sql, () => clock.now).snapshot()
    const seeded = new Set(snap.bookings.map((b) => b.id))
    const others = saved.filter((e) => (e.kind === 'signals' || e.kind === 'next_action') && !storyIds.has(e.subjectId))
    const present = others.filter((e) => seeded.has(e.subjectId))
    // Most saved answers belong to generated bookings that exist in every seed.
    expect(present.length).toBeGreaterThan(10)
    for (const e of present) {
      const shown = (e.kind === 'signals' ? snap.signals : snap.nextActions) as unknown as {
        bookingId: string
        meta: { stale: boolean }
      }[]
      const found = shown.find((x) => x.bookingId === e.subjectId)
      expect(found, `${e.kind} ${e.subjectId} is shown`).toBeDefined()
      expect(found!.meta.stale, `${e.kind} ${e.subjectId} is stale`).toBe(false)
      expect(withoutMeta(found as unknown as Record<string, unknown>), `${e.kind} ${e.subjectId} text`).toEqual(
        expectedText(e)
      )
    }
  })

  test('seeded on 2026-12-16 the stored hash differs from the saved one (it was recomputed), on 2026-09-18 it is the saved one', async () => {
    const stored = async () =>
      new Map(
        (
          await sql`select kind, subject_id, input_hash from jev_answers where demo_seed and kind in ('signals', 'next_action')`
        ).map((r: { kind: string; subject_id: string; input_hash: string }) => [
          `${r.kind}|${r.subject_id}`,
          r.input_hash
        ])
      )
    await deleteDemoData(sql)
    await addDemoData(sql, '2026-12-16')
    const moved = await stored()
    // Both answers carry dates only through the story's messages, so a story with none (BK-9009) has no date to move.
    const dated = [...story('signals'), ...story('next_action')].filter(
      (e) => STORIES.find((s) => s.booking.id === e.subjectId)!.messages.length > 0
    )
    expect(dated.length).toBeGreaterThan(0)
    for (const e of dated) {
      expect(moved.get(`${e.kind}|${e.subjectId}`), `${e.kind} ${e.subjectId}`).not.toBe(e.inputHash)
    }
    await deleteDemoData(sql)
    await addDemoData(sql, '2026-09-18')
    const same = await stored()
    for (const e of [...story('signals'), ...story('next_action')]) {
      expect(same.get(`${e.kind}|${e.subjectId}`), `${e.kind} ${e.subjectId}`).toBe(e.inputHash)
    }
  })

  test('every saved reading of a message is matched to the moved message', async () => {
    const extracts = saved.filter((e) => e.kind === 'extract')
    const computed = async (day: string) => {
      await deleteDemoData(sql)
      await addDemoData(sql, day)
      const data = await createDatabase(sql, () => clock.now).caseData()
      const summaries = new Map(summarizeCases(data, day).map((s) => [s.bookingId, s]))
      const rows = await sql`select * from messages`
      return new Map(
        rows
          .map(rowToMessage)
          .map((message: Message) => [
            message.id,
            jevInputHash(
              'extract',
              extractJob({ message, summary: summaries.get(message.bookingId)! }).state,
              QUESTION_VERSION.extract
            )
          ])
      )
    }
    const stored = async () =>
      new Map(
        (await sql`select subject_id, input_hash from jev_answers where demo_seed and kind = 'extract'`).map(
          (r: { subject_id: string; input_hash: string }) => [r.subject_id, r.input_hash]
        )
      )
    const written = await computed('2026-09-18')
    expect(extracts.length).toBeGreaterThan(20)
    for (const e of extracts) expect(written.get(e.subjectId), e.subjectId).toBe(e.inputHash)
    const moved = await computed('2026-12-16')
    const now = await stored()
    for (const e of extracts) {
      expect(now.get(e.subjectId), e.subjectId).toBe(moved.get(e.subjectId))
      expect(now.get(e.subjectId), e.subjectId).not.toBe(e.inputHash)
    }
  })

  test('seeded on 2026-09-18 nothing changes: every saved answer keeps its saved hash and the stories are fresh', async () => {
    await deleteDemoData(sql)
    await addDemoData(sql, '2026-09-18')
    const snap = await createDatabase(sql, () => new Date('2026-09-18T10:00:00+08:00')).snapshot()
    const shown = [...snap.signals, ...snap.nextActions] as { bookingId: string; meta: { stale: boolean } }[]
    expect(shown.filter((x) => storyIds.has(x.bookingId) && x.meta.stale)).toEqual([])
    const rows =
      await sql`select kind, subject_id, input_hash from jev_answers where demo_seed and kind in ('signals', 'next_action')`
    const hashes = new Map(
      rows.map((r: { kind: string; subject_id: string; input_hash: string }) => [
        `${r.kind}|${r.subject_id}`,
        r.input_hash
      ])
    )
    for (const e of saved.filter((x) => x.kind === 'signals' || x.kind === 'next_action')) {
      expect(hashes.get(`${e.kind}|${e.subjectId}`), `${e.kind} ${e.subjectId}`).toBe(e.inputHash)
    }
  })
})
