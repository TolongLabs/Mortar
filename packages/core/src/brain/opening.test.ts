/** What a new booking thread opens on: every line it shows has to be true for that booking. */
import { describe, expect, it } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE, generate } from '../sim'
import { ballInCourt } from '../ball'
import { STORIES } from '../fixtures/stories'
import type { CaseEvent, EventKind, IsoDate, LoanApplication, Snapshot, Task } from '../types'
import { USUAL_PAPERS, usualPapers } from '../usualPapers'
import { bookingOpening, buildAskContext } from './index'

const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
const all: Snapshot = {
  bookings: [...generated.bookings, ...STORIES.map((s) => s.booking)],
  applications: [...generated.applications, ...STORIES.flatMap((s) => s.applications)],
  events: [...generated.events, ...STORIES.flatMap((s) => s.events)],
  messages: [],
  playbooks: [],
  tasks: [],
  extractions: [],
  signals: [],
  nextActions: [],
  meta: { seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, resetAt: null }
}
const context = buildAskContext(all)

const booking = { ...STORIES[0]!.booking, id: 'BK-1', bookingDate: '2026-09-01' as IsoDate }
const event = (kind: EventKind, on: string, more: Partial<CaseEvent> = {}): CaseEvent => ({
  id: `${kind}-${on}-${more.document ?? more.applicationId ?? ''}`,
  bookingId: 'BK-1',
  applicationId: null,
  track: 'sales',
  kind,
  occurredAt: `${on}T09:00:00+08:00`,
  recordedAt: `${on}T09:00:00+08:00`,
  reportedBy: 'Nurul Aina',
  verifiedBy: 'Nurul Aina',
  messageId: null,
  document: null,
  note: null,
  status: 'confirmed',
  source: 'staff',
  ...more
})
const bank = (id: string): LoanApplication => ({ id, bookingId: 'BK-1', bank: `Bank ${id}`, banker: 'Aiman Zulkifli' })
const papers = USUAL_PAPERS.map((document) => event('documents_received', '2026-09-05', { document }))
const booked = event('booked', '2026-09-01')
const sent = (id: string, on = '2026-09-12') => event('loan_submitted', on, { applicationId: id })
/** One booking as it stands on 18 September 2026. */
const open = (events: CaseEvent[], applications: LoanApplication[] = [], tasks: Task[] = []) =>
  bookingOpening(
    buildAskContext({
      ...all,
      bookings: [booking],
      events,
      applications,
      tasks,
      meta: { ...all.meta, referenceDate: '2026-09-18' as IsoDate }
    }),
    'BK-1'
  )
const labels = (opening: ReturnType<typeof open>) => opening.questions.map((q) => q.label)

describe('where a booking stands', () => {
  it.each([
    ['a bank deciding', [booked, ...papers, sent('a')], ['a'], 'With The Bank, 6 Days'],
    ['one day with a bank', [booked, ...papers, sent('a', '2026-09-17')], ['a'], 'With The Bank, 1 Day'],
    ['sent to a bank today', [booked, ...papers, sent('a', '2026-09-18')], ['a'], 'With The Bank'],
    ['two banks deciding', [booked, ...papers, sent('a'), sent('b', '2026-09-15')], ['a', 'b'], 'With 2 Banks, 3 Days'],
    ['no papers yet', [booked], [], 'Collecting Documents'],
    ['every paper in and no bank yet', [booked, ...papers], [], 'Papers Ready To Send, 13 Days'],
    [
      'an approved loan',
      [booked, ...papers, sent('a', '2026-09-08'), event('loan_approved', '2026-09-14', { applicationId: 'a' })],
      ['a'],
      'Loan Approved, 4 Days'
    ],
    // The bank has said no, so the days since it was sent are not days with a bank.
    [
      'the only bank said no',
      [booked, ...papers, sent('a', '2026-09-08'), event('loan_rejected', '2026-09-14', { applicationId: 'a' })],
      ['a'],
      'No Bank Deciding'
    ],
    ['a buyer who left', [booked, event('buyer_withdrew', '2026-09-10')], [], 'Buyer Withdrew'],
    ['a signed SPA', [booked, event('spa_signed', '2026-09-10')], [], 'SPA Signed'],
    ['a cancelled booking', [booked, event('cancelled', '2026-09-10')], [], 'Cancelled']
  ])('%s', (_case, events, banks, stands) => {
    expect(open(events, banks.map(bank)).stands).toBe(stands)
  })

  it('never puts a booking with a bank that is not deciding', () => {
    for (const c of context.cases) {
      const deciding = c.applications.some((a) => a.status === 'submitted' || a.status === 'documents_pending')
      const { stands } = bookingOpening(context, c.bookingId)
      if (/^With /.test(stands)) expect(deciding, c.bookingId).toBe(true)
      if (/^Loan Approved/.test(stands)) expect(c.daysSinceLoIssued, c.bookingId).not.toBeNull()
      if (/^SPA Signed/.test(stands)) expect(c.spaSigned, c.bookingId).toBe(true)
    }
  })
})

describe('what a new booking thread offers', () => {
  it('offers each only when it is true of that booking', () => {
    const offered = { papers: 0, followUp: 0, changed: 0 }
    for (const c of context.cases) {
      const it = all.bookings.find((b) => b.id === c.bookingId)!
      const needed = usualPapers(
        it,
        c,
        all.events.filter((e) => e.bookingId === it.id)
      ).filter((p) => p.state === 'needed').length
      const ids = bookingOpening(context, c.bookingId).questions.map((q) => q.id)
      expect(ids.includes('BOOKING-PAPERS'), c.bookingId).toBe(needed > 0)
      expect(ids.includes('BOOKING-FOLLOW-UP'), c.bookingId).toBe(ballInCourt(c).nextMove !== null)
      expect(ids.includes('BOOKING-CHANGED'), c.bookingId).toBe(c.daysSinceEvidence < 10)
      offered.papers += Number(ids.includes('BOOKING-PAPERS'))
      offered.followUp += Number(ids.includes('BOOKING-FOLLOW-UP'))
      offered.changed += Number(ids.includes('BOOKING-CHANGED'))
    }
    // The records hold bookings on both sides of each rule, so none of the three checks passes by being empty.
    for (const count of Object.values(offered)) {
      expect(count).toBeGreaterThan(0)
      expect(count).toBeLessThan(context.cases.length)
    }
  })

  it('counts the missing papers and names who the follow-up is with', () => {
    expect(labels(open([booked, ...papers.slice(1), sent('a')], [bank('a')]))).toEqual([
      'Write A Message For The Missing Paper',
      'Add A Follow-Up With The Buyer For Tomorrow',
      'What Changed Recently?'
    ])
    expect(labels(open([booked, ...papers.slice(2), sent('a')], [bank('a')]))[0]).toBe(
      'Write A Message For 2 Missing Papers'
    )
    expect(labels(open([booked, ...papers, sent('a')], [bank('a')]))).toEqual([
      'Add A Follow-Up With The Bank For Tomorrow',
      'What Changed Recently?'
    ])
  })

  it('offers no second follow-up for a day that has one', () => {
    const task = (dueOn: string, status: Task['status'] = 'open') => [
      { id: 'T', bookingId: 'BK-1', dueOn, status } as Task
    ]
    const ids = (tasks: Task[]) =>
      open([booked, ...papers, sent('a')], [bank('a')], tasks).questions.map((question) => question.id)
    expect(ids(task('2026-09-19'))).not.toContain('BOOKING-FOLLOW-UP')
    expect(ids(task('2026-09-19', 'done'))).toContain('BOOKING-FOLLOW-UP')
    expect(ids(task('2026-09-20'))).toContain('BOOKING-FOLLOW-UP')
  })

  it('offers nothing on a booking that closed a while ago', () => {
    expect(open([booked, event('cancelled', '2026-09-03')]).questions).toEqual([])
  })
})
