import { describe, expect, it } from 'vitest'
import { ballInCourt } from './ball'
import { USUAL_PAPERS } from './usualPapers'
import type { CaseSummary, DocumentKind } from './types'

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

const onFile = (docs: DocumentKind[]) => docs.map((document) => ({ document, receivedOn: '2026-12-01' }))
const SIX = onFile(USUAL_PAPERS)

describe('ballInCourt with every usual paper on file and no bank yet (#629)', () => {
  it('says to submit the papers to a bank, not to collect documents', () => {
    expect(ballInCourt(summary({ papersOnFile: SIX }))).toMatchObject({
      holder: 'developer',
      nextMove: 'send_documents',
      waitingFor: 'The Papers To Be Submitted To A Bank'
    })
  })

  it('still asks for the missing paper when only five are on file', () => {
    expect(ballInCourt(summary({ papersOnFile: onFile(USUAL_PAPERS.slice(1)) })).nextMove).toBe('request_document')
  })

  it('keeps asking the buyer for a document a bank or the case still wants', () => {
    const ball = ballInCourt(summary({ papersOnFile: SIX, outstandingDocuments: ['payslip'] }))
    expect(ball).toMatchObject({ holder: 'buyer', nextMove: 'request_document' })
  })

  it('is unchanged once a bank holds an application', () => {
    const ball = ballInCourt(
      summary({
        stage: 'loan_applied',
        papersOnFile: SIX,
        applications: [{ id: 'A', bank: 'Apex Bank', status: 'submitted' }]
      })
    )
    expect(ball).toMatchObject({ holder: 'bank', nextMove: 'chase_banker' })
  })

  it('is unchanged once every bank has declined', () => {
    const ball = ballInCourt(
      summary({ papersOnFile: SIX, applications: [{ id: 'A', bank: 'Apex Bank', status: 'rejected' }] })
    )
    expect(ball.nextMove).toBe('review_financing')
  })

  it('leaves a withdrawn buyer, a concern and a valuation shortfall ahead of it', () => {
    expect(ballInCourt(summary({ papersOnFile: SIX, buyerWithdrew: true })).nextMove).toBe('review_release')
    expect(ballInCourt(summary({ papersOnFile: SIX, buyerConcern: true })).nextMove).toBe('call_buyer')
    expect(ballInCourt(summary({ papersOnFile: SIX, valuationShortfall: true })).nextMove).toBe('review_financing')
  })

  it('names nobody once the SPA is signed', () => {
    expect(ballInCourt(summary({ papersOnFile: SIX, spaSigned: true })).nextMove).toBeNull()
  })

  it('keeps the old answer for a booking with no papers on file', () => {
    expect(ballInCourt(summary()).nextMove).toBe('request_document')
    expect(ballInCourt(summary({ papersOnFile: [] })).nextMove).toBe('request_document')
  })
})
