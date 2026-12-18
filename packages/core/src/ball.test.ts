import { describe, expect, it } from 'vitest'
import { ballInCourt } from './ball'
import { DEFAULT_SEED, REFERENCE_DATE, generate, summarizeCases } from './sim'
import { STORIES } from './fixtures/stories'
import { USUAL_PAPERS } from './usualPapers'
import type { CaseSummary } from './types'

const SIX_PAPERS = USUAL_PAPERS.map((document) => ({ document, receivedOn: '2026-08-26' }))

function summary(overrides: Partial<CaseSummary> = {}): CaseSummary {
  return {
    bookingId: 'BK-0001',
    stage: 'booked',
    spaSigned: false,
    unknown: false,
    bookingAgeDays: 4,
    daysSinceEvidence: 1,
    daysSinceLoIssued: null,
    daysSinceSpaSet: null,
    applications: [],
    outstandingDocuments: [],
    buyerWithdrew: false,
    buyerConcern: false,
    valuationShortfall: false,
    risk: { level: 'low', loanRm: 0, instalmentRm: 0, debtServiceRatio: 0.2, marginOfFinancing: 0.9, reasons: [] },
    stallReasons: [],
    openTasks: 0,
    ...overrides
  }
}

describe('ballInCourt', () => {
  it('leaves a fresh booking with the developer to collect loan documents', () => {
    expect(ballInCourt(summary())).toEqual({
      holder: 'developer',
      waitingFor: 'The Loan Documents To Be Collected',
      nextMove: 'request_document',
      stalled: false
    })
  })

  it('puts outstanding documents on the buyer, naming each one', () => {
    const ball = ballInCourt(
      summary({
        stage: 'loan_applied',
        applications: [{ id: 'A', bank: 'Apex Bank', status: 'documents_pending' }],
        outstandingDocuments: ['payslip', 'epf_statement', 'ic_copy'],
        stallReasons: ['Payslip Still Outstanding After 9 Days']
      })
    )
    expect(ball.holder).toBe('buyer')
    expect(ball.waitingFor).toBe('Payslip, EPF Statement And IC Copy From The Buyer')
    expect(ball.nextMove).toBe('request_document')
    expect(ball.stalled).toBe(true)
  })

  it('hands a submitted application to the bank', () => {
    const ball = ballInCourt(
      summary({
        stage: 'loan_applied',
        applications: [{ id: 'A', bank: 'Apex Bank', status: 'submitted' }],
        papersOnFile: SIX_PAPERS
      })
    )
    expect(ball).toMatchObject({
      holder: 'bank',
      waitingFor: 'Apex Bank To Decide On The Loan',
      nextMove: 'chase_banker'
    })
  })

  it('hands an approved loan to the solicitor, to schedule and then to sign', () => {
    const approved = [{ id: 'A', bank: 'Apex Bank', status: 'approved' as const }]
    expect(ballInCourt(summary({ stage: 'lo_issued', applications: approved, daysSinceLoIssued: 3 }))).toMatchObject({
      holder: 'solicitor',
      nextMove: 'schedule_spa'
    })
    expect(
      ballInCourt(summary({ stage: 'lo_issued', applications: approved, daysSinceLoIssued: 9, daysSinceSpaSet: 4 }))
    ).toMatchObject({
      holder: 'solicitor',
      waitingFor: 'The Solicitor To Get The SPA Signed',
      nextMove: 'escalate_legal'
    })
  })

  it('gives a case every bank declined to the loan desk for a financing review, not straight to another bank', () => {
    const ball = ballInCourt(
      summary({ stage: 'loan_applied', applications: [{ id: 'A', bank: 'Apex Bank', status: 'rejected' }] })
    )
    expect(ball).toMatchObject({
      holder: 'developer',
      waitingFor: 'A Financing Review After The Rejection',
      nextMove: 'review_financing'
    })
  })

  it('reviews the financing after a valuation shortfall, even while the bank still holds the application', () => {
    const ball = ballInCourt(
      summary({
        stage: 'loan_applied',
        applications: [{ id: 'A', bank: 'Apex Bank', status: 'submitted' }],
        valuationShortfall: true
      })
    )
    expect(ball).toMatchObject({ holder: 'developer', nextMove: 'review_financing' })
  })

  it('makes a confirmed buyer concern a call to the buyer, ahead of the bank and the solicitor', () => {
    for (const stage of ['loan_applied', 'lo_issued'] as const) {
      const ball = ballInCourt(
        summary({
          stage,
          daysSinceLoIssued: stage === 'lo_issued' ? 3 : null,
          applications: [{ id: 'A', bank: 'Apex Bank', status: stage === 'lo_issued' ? 'approved' : 'submitted' }],
          buyerConcern: true
        })
      )
      expect(ball).toMatchObject({
        holder: 'buyer',
        waitingFor: 'The Buyer To Settle Their Concern',
        nextMove: 'call_buyer'
      })
    }
  })

  it('keeps an approved loan with the buyer while the approving bank still wants a document', () => {
    const ball = ballInCourt(
      summary({
        stage: 'lo_issued',
        daysSinceLoIssued: 2,
        applications: [{ id: 'A', bank: 'Apex Bank', status: 'approved' }],
        outstandingDocuments: ['payslip']
      })
    )
    expect(ball).toMatchObject({ holder: 'buyer', waitingFor: 'Payslip From The Buyer', nextMove: 'request_document' })
  })

  it('gives a withdrawn buyer to the developer to release, ahead of documents they still owe', () => {
    const ball = ballInCourt(
      summary({
        stage: 'loan_applied',
        applications: [{ id: 'A', bank: 'Apex Bank', status: 'withdrawn' }],
        outstandingDocuments: ['payslip'],
        buyerWithdrew: true
      })
    )
    expect(ball).toMatchObject({ holder: 'developer', nextMove: 'review_release' })
  })

  // Issue #2: a bank that already decided never marks its application withdrawn,
  // so the withdrawal must come from the summary's own flag.
  it.each([
    ['approved, LO issued', 'lo_issued', 'approved'],
    ['rejected', 'loan_applied', 'rejected']
  ] as const)('still sees a withdrawn buyer after the bank %s', (_, stage, status) => {
    const ball = ballInCourt(
      summary({ stage, applications: [{ id: 'A', bank: 'Apex Bank', status }], buyerWithdrew: true })
    )
    expect(ball).toMatchObject({ holder: 'developer', nextMove: 'review_release' })
  })

  it('names nobody once the SPA is signed or the booking has closed', () => {
    for (const [stage, spaSigned] of [
      ['spa_signed', true],
      ['disbursed', true],
      ['cancelled', false],
      ['lapsed', false]
    ] as const) {
      expect(ballInCourt(summary({ stage, spaSigned, stallReasons: ['No Update For 30 Days'] }))).toMatchObject({
        holder: null,
        nextMove: null,
        stalled: false
      })
    }
  })

  it('reads the signed SPA itself, never a stage label past it', () => {
    const ball = ballInCourt(summary({ stage: 'disbursed', spaSigned: false, stallReasons: ['No Update For 9 Days'] }))
    expect(ball.waitingFor).not.toBe('Nothing, The SPA Is Signed')
    expect(ball).toMatchObject({ holder: 'developer', stalled: true })
  })

  it('leaves a case with no letter of offer with its bank, whatever its stage says', () => {
    const ball = ballInCourt(
      summary({
        stage: 'lo_issued',
        applications: [{ id: 'A', bank: 'Apex Bank', status: 'submitted' }],
        papersOnFile: SIX_PAPERS,
        daysSinceSpaSet: 3
      })
    )
    expect(ball).toMatchObject({ holder: 'bank', waitingFor: 'Apex Bank To Decide On The Loan' })
  })

  it('names a holder for every open case in the seeded dataset', () => {
    const dataset = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
    const bookings = [...dataset.bookings, ...STORIES.map((s) => s.booking)]
    const applications = [...dataset.applications, ...STORIES.flatMap((s) => s.applications)]
    const events = [...dataset.events, ...STORIES.flatMap((s) => s.events)]
    const summaries = summarizeCases({ bookings, applications, events, tasks: [] }, REFERENCE_DATE)
    const open = summaries.filter(
      (s) => !['spa_signed', 'loan_agreement', 'disbursed', 'cancelled', 'lapsed'].includes(s.stage)
    )
    expect(open.length).toBeGreaterThan(0)
    for (const s of open) expect(ballInCourt(s).holder).not.toBeNull()
    // Every stalled open case must say who to chase.
    for (const s of open.filter((x) => x.stallReasons.length > 0)) expect(ballInCourt(s).nextMove).not.toBeNull()
    // Every open case whose buyer withdrew is the developer's to release (BK-0109, BK-0022, BK-0025).
    const withdrawn = open.filter((s) => s.buyerWithdrew)
    expect(withdrawn.map((s) => s.bookingId)).toEqual(expect.arrayContaining(['BK-0022', 'BK-0025', 'BK-0109']))
    for (const s of withdrawn) expect(ballInCourt(s)).toMatchObject({ holder: 'developer', nextMove: 'review_release' })
  })
})
