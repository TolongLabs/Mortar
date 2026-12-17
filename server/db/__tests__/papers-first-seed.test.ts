/**
 * #642 AC3, AC4, AC5: in the seeded demo, every booking that reached a bank holds its usual papers, dated on or
 * before its first submission, and nobody is told to chase a banker while a usual paper is missing. Real database,
 * the same Add Demo Data as `bun run db:reset`.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { USUAL_PAPERS, ballInCourt, summarizeCases, type CaseSummary } from '@mortar/core'
import type { CaseEvent } from '@mortar/core'
import { createDatabase } from '../index'
import { addDemoData, applySchema, deleteDemoData } from '../reset'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const SEED_DAY = '2026-12-16'
setDefaultTimeout(120_000)

describe.skipIf(!TEST_DATABASE_URL)('the seeded demo puts papers before the banker', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  let summaries: CaseSummary[] = []
  let events: CaseEvent[] = []

  beforeAll(async () => {
    await applySchema(sql)
    await deleteDemoData(sql)
    await addDemoData(sql, SEED_DAY)
    const data = await createDatabase(sql, () => new Date(`${SEED_DAY}T04:00:00Z`)).caseData()
    summaries = summarizeCases(data, SEED_DAY)
    events = data.events
  })
  afterAll(async () => {
    await deleteDemoData(sql)
    await sql.end()
  })

  const firstSubmission = (id: string) =>
    events
      .filter((e) => e.bookingId === id && e.kind === 'loan_submitted' && e.status === 'confirmed')
      .map((e) => e.occurredAt.slice(0, 10))
      .sort()[0]
  // The guided tour tells Lim's story (BK-9004) with his papers still to collect, so the seed leaves him without them.
  const TOUR_STORY = new Set(['BK-9004'])
  const reachedBank = () =>
    summaries.filter(
      (s) =>
        s.stage !== 'cancelled' &&
        s.stage !== 'lapsed' &&
        firstSubmission(s.bookingId) !== undefined &&
        !TOUR_STORY.has(s.bookingId)
    )

  test('the seed is real: many bookings, many at the bank', () => {
    expect(summaries.length).toBeGreaterThan(100)
    expect(reachedBank().length).toBeGreaterThan(40)
  })

  test('AC3: every booking at Loan Submitted or later holds all six usual papers', () => {
    const lacking = reachedBank()
      .map((s) => ({
        id: s.bookingId,
        missing: USUAL_PAPERS.filter((k) => !(s.papersOnFile ?? []).some((p) => p.document === k))
      }))
      .filter((r) => r.missing.length > 0)
    expect(lacking).toEqual([])
  })

  test('AC5: each seeded paper is dated on or before the booking first submission', () => {
    const late: string[] = []
    for (const s of reachedBank()) {
      const sent = firstSubmission(s.bookingId)!
      for (const p of s.papersOnFile ?? [])
        if (p.receivedOn > sent) late.push(`${s.bookingId} ${p.document} ${p.receivedOn} > ${sent}`)
    }
    expect(late).toEqual([])
  })

  test('AC4: no seeded case is told to chase the banker while a usual paper is missing', () => {
    const wrong = summaries
      .filter((s) => ballInCourt(s).nextMove === 'chase_banker')
      .filter((s) => USUAL_PAPERS.some((k) => !(s.papersOnFile ?? []).some((p) => p.document === k)))
      .map((s) => s.bookingId)
    expect(wrong).toEqual([])
  })

  test('AC4: some seeded cases still chase the banker, so the demo keeps its stalled banks', () => {
    expect(summaries.filter((s) => ballInCourt(s).nextMove === 'chase_banker').length).toBeGreaterThan(5)
  })

  test('the tour story BK-9004 asks for papers first, not the banker', () => {
    const s = summaries.find((x) => x.bookingId === 'BK-9004')!
    expect(ballInCourt(s).nextMove).toBe('request_document')
  })

  test('BK-9007 holds its papers and its banker chase is true', () => {
    const s = summaries.find((x) => x.bookingId === 'BK-9007')!
    expect(s).toBeDefined()
    expect(USUAL_PAPERS.every((k) => (s.papersOnFile ?? []).some((p) => p.document === k))).toBe(true)
    const ball = ballInCourt(s)
    expect(ball.nextMove).toBe('chase_banker')
    expect(ball.waitingFor).toContain('Perdana Commercial Bank')
  })

  test('the seed is the same every time it is added', async () => {
    const before = JSON.stringify(summaries.map((s) => [s.bookingId, s.papersOnFile]))
    await deleteDemoData(sql)
    await addDemoData(sql, SEED_DAY)
    const data = await createDatabase(sql, () => new Date(`${SEED_DAY}T04:00:00Z`)).caseData()
    const again = summarizeCases(data, SEED_DAY)
    expect(JSON.stringify(again.map((s) => [s.bookingId, s.papersOnFile]))).toBe(before)
  })
})
