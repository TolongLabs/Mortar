/**
 * #642 AC3, AC4, AC5: in the seeded demo, every booking that reached a bank holds its usual papers, dated before
 * its first submission, and nobody is told to chase a banker while a usual paper is missing. Real database,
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

  /** The demo's own bookings only: other test files leave their made-up bookings behind in this database. */
  const demoCaseData = async () => {
    const all = await createDatabase(sql, () => new Date(`${SEED_DAY}T04:00:00Z`)).caseData()
    const ids = new Set(((await sql`select id from bookings where demo_seed`) as { id: string }[]).map((r) => r.id))
    return {
      ...all,
      bookings: all.bookings.filter((b) => ids.has(b.id)),
      applications: all.applications.filter((a) => ids.has(a.bookingId)),
      events: all.events.filter((e) => ids.has(e.bookingId)),
      tasks: all.tasks.filter((t) => ids.has(t.bookingId))
    }
  }
  beforeAll(async () => {
    await applySchema(sql)
    await deleteDemoData(sql)
    await addDemoData(sql, SEED_DAY)
    const data = await demoCaseData()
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
      .map((e) => e.occurredAt)
      .sort()[0]
  const reachedBank = () =>
    summaries.filter(
      (s) => s.stage !== 'cancelled' && s.stage !== 'lapsed' && firstSubmission(s.bookingId) !== undefined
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

  test('AC5: each seeded paper is before the first confirmed submission', () => {
    const seeded = events.filter(
      (e) => e.id.startsWith('EV-P') && e.kind === 'documents_received' && e.status === 'confirmed'
    )
    expect(seeded.length).toBeGreaterThan(0)
    const late: string[] = []
    for (const paper of seeded) {
      const sent = firstSubmission(paper.bookingId)
      if (!sent || paper.occurredAt >= sent)
        late.push(`${paper.bookingId} ${paper.document} ${paper.occurredAt} !< ${sent}`)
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

  test('AC4 can fail: take one usual paper off any seeded case at a bank and it reads get the papers, not the banker', () => {
    const chasing = summaries.filter((s) => ballInCourt(s).nextMove === 'chase_banker')
    expect(chasing.length).toBeGreaterThan(5)
    for (const s of chasing) {
      const gone = USUAL_PAPERS[3]
      const ball = ballInCourt({ ...s, papersOnFile: (s.papersOnFile ?? []).filter((p) => p.document !== gone) })
      expect({ id: s.bookingId, move: ball.nextMove }).toEqual({ id: s.bookingId, move: 'request_document' })
      expect(ball.holder).toBe('buyer')
      expect(ball.waitingFor).toContain('IC Copy')
    }
  })

  test('an unconfirmed loan_submitted gets no papers, and no booking has two receipts of one paper from the seed', () => {
    const confirmedSubmission = new Set(
      events.filter((e) => e.kind === 'loan_submitted' && e.status === 'confirmed').map((e) => e.bookingId)
    )
    const seeded = events.filter((e) => e.id.startsWith('EV-P') && e.kind === 'documents_received')
    expect(seeded.length).toBeGreaterThan(100)
    for (const e of seeded) expect(confirmedSubmission.has(e.bookingId), `${e.id} on ${e.bookingId}`).toBe(true)
    const keys = seeded.map((e) => `${e.bookingId}:${e.document}`)
    expect(new Set(keys).size).toBe(keys.length)
    // A paper the case already holds from a general receipt or a read document is not given a second time
    // (a receipt tied to one bank is that bank's own, so the case's papers are still given).
    const earlier = new Set(
      events
        .filter(
          (e) =>
            !e.id.startsWith('EV-P') &&
            e.kind === 'documents_received' &&
            e.status === 'confirmed' &&
            (e.applicationId === null || e.source === 'document')
        )
        .map((e) => `${e.bookingId}:${e.document}`)
    )
    expect(keys.filter((k) => earlier.has(k))).toEqual([])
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
    const data = await demoCaseData()
    const again = summarizeCases(data, SEED_DAY)
    expect(JSON.stringify(again.map((s) => [s.bookingId, s.papersOnFile]))).toBe(before)
  })
})
