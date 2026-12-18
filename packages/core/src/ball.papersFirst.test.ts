import { describe, expect, it } from 'vitest'
import { ballInCourt } from './ball'
import { USUAL_PAPERS } from './usualPapers'
import type { ApplicationStatus, CaseSummary, DocumentKind } from './types'

// #642: while a usual paper is missing and no loan is approved, the next step is to get the papers; the bank comes after.
function summary(overrides: Partial<CaseSummary> = {}): CaseSummary {
  return {
    bookingId: 'BK-0001',
    stage: 'loan_applied',
    spaSigned: false,
    unknown: false,
    bookingAgeDays: 12,
    daysSinceEvidence: 1,
    daysSinceLoIssued: null,
    daysSinceSpaSet: null,
    applications: [{ id: 'A', bank: 'Apex Bank', status: 'submitted' }],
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
const onFile = (docs: readonly DocumentKind[]) => docs.map((document) => ({ document, receivedOn: '2026-12-01' }))
const SIX = onFile(USUAL_PAPERS)
const apps = (...statuses: ApplicationStatus[]) =>
  statuses.map((status, i) => ({ id: `A${i}`, bank: `Bank ${i}`, status }))

describe('papers before the banker (AC1)', () => {
  it('a submitted bank and missing usual papers: ask for those papers, naming each', () => {
    const ball = ballInCourt(summary({ papersOnFile: onFile(['ic_copy', 'tax_form', 'payslip']) }))
    expect(ball.nextMove).toBe('request_document')
    expect(ball.holder).toBe('buyer')
    for (const label of ['EPF Statement', 'Bank Statement', 'Employment Letter'])
      expect(ball.waitingFor).toContain(label)
    for (const label of ['IC Copy', 'Tax Form', 'Payslip']) expect(ball.waitingFor).not.toContain(label)
    expect(ball.waitingFor).not.toMatch(/Decide|Banker/i)
  })

  it('one paper missing is enough', () => {
    const ball = ballInCourt(summary({ papersOnFile: onFile(USUAL_PAPERS.filter((k) => k !== 'epf_statement')) }))
    expect(ball.nextMove).toBe('request_document')
    expect(ball.waitingFor).toContain('EPF Statement')
  })

  it('no papers on file, and no papersOnFile field at all, both ask for all six', () => {
    for (const s of [summary({ papersOnFile: [] }), summary()]) {
      const ball = ballInCourt(s)
      expect(ball.nextMove).toBe('request_document')
      for (const k of ['Payslip', 'EPF Statement', 'Bank Statement', 'IC Copy', 'Employment Letter', 'Tax Form'])
        expect(ball.waitingFor).toContain(k)
    }
  })

  it('all six on file: the bank chase stays true', () => {
    expect(ballInCourt(summary({ papersOnFile: SIX }))).toMatchObject({ holder: 'bank', nextMove: 'chase_banker' })
  })

  it('applies to a bank that has had the case for a long time', () => {
    const ball = ballInCourt(
      summary({
        applications: [{ id: 'A', bank: 'Perdana Commercial Bank', status: 'submitted', pendingWorkDays: 9 }],
        stallReasons: ['x']
      })
    )
    expect(ball.nextMove).toBe('request_document')
    expect(ball.stalled).toBe(true)
  })

  it('two banks submitted, papers missing: still the papers', () => {
    expect(
      ballInCourt(summary({ applications: apps('submitted', 'submitted'), papersOnFile: onFile(['ic_copy']) })).nextMove
    ).toBe('request_document')
  })

  it('a paper dated after the submission still counts as on file', () => {
    const late = USUAL_PAPERS.map((document) => ({ document, receivedOn: '2026-12-20' }))
    expect(ballInCourt(summary({ papersOnFile: late })).nextMove).toBe('chase_banker')
  })
})

describe('after a confirmed approval the papers rule does not fire (AC2)', () => {
  it('lo_issued with papers missing goes to the solicitor', () => {
    const ball = ballInCourt(
      summary({
        stage: 'lo_issued',
        daysSinceLoIssued: 3,
        applications: apps('approved'),
        papersOnFile: onFile(['ic_copy'])
      })
    )
    expect(ball).toMatchObject({ holder: 'solicitor', nextMove: 'schedule_spa' })
  })

  it('an SPA appointment already set goes to escalate_legal, not papers', () => {
    const ball = ballInCourt(
      summary({
        stage: 'lo_issued',
        daysSinceLoIssued: 8,
        daysSinceSpaSet: 2,
        applications: apps('approved'),
        papersOnFile: []
      })
    )
    expect(ball.nextMove).toBe('escalate_legal')
  })

  it('an approval with another bank still deciding stays with the solicitor', () => {
    const ball = ballInCourt(
      summary({
        stage: 'lo_issued',
        daysSinceLoIssued: 3,
        applications: apps('approved', 'submitted'),
        papersOnFile: []
      })
    )
    expect(ball.holder).toBe('solicitor')
  })
})

describe('the rules above the papers rule keep their place (AC5)', () => {
  const missing = { papersOnFile: onFile(['ic_copy']) }
  it('a closed booking and a signed SPA owe nothing', () => {
    expect(ballInCourt(summary({ ...missing, stage: 'cancelled' })).holder).toBeNull()
    expect(ballInCourt(summary({ ...missing, stage: 'lapsed' })).holder).toBeNull()
    expect(ballInCourt(summary({ ...missing, stage: 'spa_signed', spaSigned: true })).holder).toBeNull()
  })
  it('a buyer who withdrew: release the unit', () => {
    expect(ballInCourt(summary({ ...missing, buyerWithdrew: true })).nextMove).toBe('review_release')
  })
  it('a buyer concern: call the buyer', () => {
    expect(ballInCourt(summary({ ...missing, buyerConcern: true })).nextMove).toBe('call_buyer')
  })
  it('a valuation shortfall: financing review', () => {
    expect(ballInCourt(summary({ ...missing, valuationShortfall: true })).nextMove).toBe('review_financing')
  })
  it('every bank declined: financing review first, not papers', () => {
    expect(ballInCourt(summary({ ...missing, applications: apps('rejected', 'withdrawn') })).nextMove).toBe(
      'review_financing'
    )
  })
  it('a bank asked for its own document: that request wins over the usual papers still missing', () => {
    const ball = ballInCourt(
      summary({
        applications: [{ id: 'A', bank: 'Apex Bank', status: 'documents_pending', outstandingDocuments: ['payslip'] }],
        outstandingDocuments: ['payslip'],
        papersOnFile: onFile(['ic_copy'])
      })
    )
    expect(ball).toMatchObject({ holder: 'buyer', nextMove: 'request_document', waitingFor: 'Payslip From The Buyer' })
    expect(ball.waitingFor).not.toContain('EPF')
    // Take the request away and the usual papers speak instead: this is what the request changes.
    const without = ballInCourt(
      summary({
        applications: [{ id: 'A', bank: 'Apex Bank', status: 'submitted' }],
        outstandingDocuments: [],
        papersOnFile: onFile(['ic_copy'])
      })
    )
    expect(without.waitingFor).toContain('EPF Statement')
    expect(without.waitingFor).not.toBe(ball.waitingFor)
  })
  it('a bank that is waiting on documents holds the case before the usual papers do', () => {
    const ball = ballInCourt(
      summary({
        applications: [{ id: 'A', bank: 'Apex Bank', status: 'documents_pending' }],
        outstandingDocuments: [],
        papersOnFile: onFile(['ic_copy'])
      })
    )
    expect(ball).toMatchObject({
      holder: 'buyer',
      nextMove: 'request_document',
      waitingFor: 'Documents For Apex Bank From The Buyer'
    })
  })
  it('papers on file that a bank still has to be sent go to the bank, as before', () => {
    const ball = ballInCourt(
      summary({ papersOnFile: SIX, papersToSend: [{ applicationId: 'A', bank: 'Apex Bank', document: 'payslip' }] })
    )
    expect(ball).toMatchObject({ holder: 'developer', nextMove: 'send_documents' })
  })
  it('no bank yet: unchanged (papers to collect, or submit to a bank)', () => {
    expect(
      ballInCourt(summary({ applications: [], papersOnFile: onFile(['ic_copy']), stage: 'booked' })).nextMove
    ).toBe('request_document')
    expect(ballInCourt(summary({ applications: [], papersOnFile: SIX, stage: 'booked' }))).toMatchObject({
      nextMove: 'send_documents',
      waitingFor: 'The Papers To Be Submitted To A Bank'
    })
  })
})
