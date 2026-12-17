import { describe, expect, it } from 'vitest'
import { REFERENCE_DATE, summarizeCases, usualPapers } from './index'
import type { Booking, CaseEvent, CaseSummary, DocumentKind, EventKind, LoanApplication } from './types'

// Canonical order of the six kinds, as listed in types.ts.
const KINDS: DocumentKind[] = ['payslip', 'epf_statement', 'bank_statement', 'ic_copy', 'employment_letter', 'tax_form']

const b: Booking = {
  id: 'BK-T500',
  project: 'Test Project',
  unit: 'A-01-01',
  priceRm: 500000,
  bookingDate: '2026-08-25',
  buyer: {
    name: 'Test Buyer',
    ic: '000000-00-9500',
    phone: '+60 00-000 9500',
    age: 36,
    grossMonthlyIncomeRm: 20000,
    monthlyCommitmentsRm: 0,
    propertiesOwned: 0
  },
  salesOwner: 'Test Agent',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Test Chambers'
}
const A: LoanApplication = { id: 'APP-A', bookingId: b.id, bank: 'Apex Bank', banker: 'Kelvin Teo' }
const B: LoanApplication = { id: 'APP-B', bookingId: b.id, bank: 'Bumi Bank', banker: 'Aida Rahman' }

let seq = 0
function ev(kind: EventKind, on: string, extra: Partial<CaseEvent> = {}): CaseEvent {
  seq += 1
  return {
    id: `EV-U${String(seq).padStart(4, '0')}`,
    bookingId: b.id,
    applicationId: null,
    track: 'loan',
    kind,
    occurredAt: `${on}T12:00:00+08:00`,
    recordedAt: `${on}T18:00:00+08:00`,
    reportedBy: 'Tan Mei Ling',
    verifiedBy: 'Tan Mei Ling',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null,
    ...extra
  }
}
const booked = ev('booked', '2026-08-25', { track: 'sales' })
const submitted = (app: LoanApplication, on: string) => ev('loan_submitted', on, { applicationId: app.id })
const asks = (app: LoanApplication, document: DocumentKind, on: string) =>
  ev('documents_requested', on, { applicationId: app.id, document })
const got = (document: DocumentKind, on: string, extra: Partial<CaseEvent> = {}) =>
  ev('documents_received', on, { document, ...extra })

function summarize(apps: LoanApplication[], events: CaseEvent[], booking: Booking = b): CaseSummary {
  return summarizeCases({ bookings: [booking], applications: apps, events, tasks: [] }, REFERENCE_DATE)[0]
}

/** A live loan case with no paper facts, so each test sets only the fields it is about. */
const base = (): CaseSummary => ({
  ...summarize([A], [booked, submitted(A, '2026-08-27')]),
  outstandingDocuments: [],
  papersOnFile: [],
  papersToSend: []
})
const rowOf = (rows: ReturnType<typeof usualPapers>, document: DocumentKind) =>
  rows.find((r) => r.document === document)

describe('usualPapers states', () => {
  it('returns all six kinds, every one needed, when nothing is known (order 4)', () => {
    const rows = usualPapers(b, base(), [])
    expect(rows.map((r) => r.document)).toEqual(KINDS)
    expect(rows.every((r) => r.state === 'needed' && r.banks.length === 0)).toBe(true)
  })

  it('marks a paper in outstandingDocuments needed (order 1)', () => {
    const rows = usualPapers(b, { ...base(), outstandingDocuments: ['payslip'] }, [])
    expect(rowOf(rows, 'payslip')).toEqual({ document: 'payslip', state: 'needed', banks: [] })
  })

  it('marks a paper in papersToSend to_send with those bank names (order 2)', () => {
    const summary: CaseSummary = {
      ...base(),
      papersOnFile: [{ document: 'payslip', receivedOn: '2026-08-26' }],
      papersToSend: [{ applicationId: A.id, bank: A.bank, document: 'payslip' }]
    }
    expect(rowOf(usualPapers(b, summary, []), 'payslip')).toEqual({
      document: 'payslip',
      state: 'to_send',
      banks: ['Apex Bank']
    })
  })

  it('lists every bank a paper still has to go to, in the order of papersToSend', () => {
    const summary: CaseSummary = {
      ...base(),
      papersOnFile: [{ document: 'tax_form', receivedOn: '2026-08-26' }],
      papersToSend: [
        { applicationId: B.id, bank: B.bank, document: 'tax_form' },
        { applicationId: A.id, bank: A.bank, document: 'tax_form' }
      ]
    }
    expect(rowOf(usualPapers(b, summary, []), 'tax_form')?.banks).toEqual(['Bumi Bank', 'Apex Bank'])
  })

  it('marks a paper in papersOnFile on_file with no banks (order 3)', () => {
    const summary: CaseSummary = { ...base(), papersOnFile: [{ document: 'ic_copy', receivedOn: '2026-08-26' }] }
    expect(rowOf(usualPapers(b, summary, []), 'ic_copy')).toEqual({ document: 'ic_copy', state: 'on_file', banks: [] })
  })

  it('marks a paper on_file when a confirmed documents_received names it, though the summary lists none', () => {
    const rows = usualPapers(b, base(), [got('epf_statement', '2026-08-26')])
    expect(rowOf(rows, 'epf_statement')?.state).toBe('on_file')
  })

  it('does not count a received paper that is not confirmed', () => {
    for (const status of ['provisional', 'disputed', 'superseded'] as const) {
      const rows = usualPapers(b, base(), [got('epf_statement', '2026-08-26', { status })])
      expect(rowOf(rows, 'epf_statement')?.state, status).toBe('needed')
    }
  })

  it('does not count a confirmed event of another kind that names the paper', () => {
    const rows = usualPapers(b, base(), [asks(A, 'epf_statement', '2026-08-28')])
    expect(rowOf(rows, 'epf_statement')?.state).toBe('needed')
  })

  it('lets needed win over on file (order 1 before 3)', () => {
    const summary: CaseSummary = {
      ...base(),
      outstandingDocuments: ['payslip'],
      papersOnFile: [{ document: 'payslip', receivedOn: '2026-08-26' }]
    }
    expect(rowOf(usualPapers(b, summary, [got('payslip', '2026-08-26')]), 'payslip')?.state).toBe('needed')
  })

  it('lets to_send win over on file (order 2 before 3)', () => {
    const summary: CaseSummary = {
      ...base(),
      papersOnFile: [{ document: 'payslip', receivedOn: '2026-08-26' }],
      papersToSend: [{ applicationId: A.id, bank: A.bank, document: 'payslip' }]
    }
    expect(rowOf(usualPapers(b, summary, [got('payslip', '2026-08-26')]), 'payslip')?.state).toBe('to_send')
  })

  it('lets needed win over to_send (order 1 before 2)', () => {
    const summary: CaseSummary = {
      ...base(),
      outstandingDocuments: ['payslip'],
      papersToSend: [{ applicationId: A.id, bank: A.bank, document: 'payslip' }]
    }
    expect(rowOf(usualPapers(b, summary, []), 'payslip')).toEqual({ document: 'payslip', state: 'needed', banks: [] })
  })
})

describe('usualPapers empty cases', () => {
  it.each([
    ['the SPA is signed', { spaSigned: true }],
    ['the buyer withdrew', { buyerWithdrew: true }],
    ['the case is cancelled', { stage: 'cancelled' }],
    ['the case has lapsed', { stage: 'lapsed' }]
  ] as const)('returns [] when %s', (_name, patch) => {
    expect(usualPapers(b, { ...base(), outstandingDocuments: ['payslip'], ...patch }, [])).toEqual([])
  })

  it('returns [] for a cash booking with no loan application', () => {
    const cash: Booking = { ...b, financing: 'cash' }
    const summary = { ...summarize([], [booked], cash), outstandingDocuments: [], papersOnFile: [], papersToSend: [] }
    expect(summary.applications).toEqual([])
    expect(usualPapers(cash, summary, [])).toEqual([])
  })

  it('still lists papers for a cash booking that has a loan application', () => {
    const cash: Booking = { ...b, financing: 'cash' }
    expect(usualPapers(cash, base(), [])).toHaveLength(6)
  })

  it('lists papers for a bank-loan booking with no application yet', () => {
    const loan: Booking = { ...b, financing: 'bank_loan' }
    const summary = { ...summarize([], [booked], loan), outstandingDocuments: [], papersOnFile: [], papersToSend: [] }
    expect(usualPapers(loan, summary, [])).toHaveLength(6)
  })
})

describe('usualPapers after a bank approved', () => {
  const approvedSummary = (): CaseSummary => {
    const open = base()
    return {
      ...open,
      applications: open.applications.map((a) => ({ ...a, status: 'approved' as const })),
      outstandingDocuments: ['bank_statement'],
      papersOnFile: [{ document: 'payslip', receivedOn: '2026-08-26' }],
      papersToSend: [{ applicationId: A.id, bank: A.bank, document: 'epf_statement' }]
    }
  }

  it('returns only needed and to_send rows, none on file and none from order 4', () => {
    const rows = usualPapers(b, approvedSummary(), [got('ic_copy', '2026-08-26')])
    expect(rows.map((r) => [r.document, r.state])).toEqual([
      ['bank_statement', 'needed'],
      ['epf_statement', 'to_send']
    ])
  })

  it('returns [] when the approving bank asks for nothing', () => {
    const summary = { ...approvedSummary(), outstandingDocuments: [], papersToSend: [] }
    expect(usualPapers(b, summary, [])).toEqual([])
  })

  it('keeps all six rows while no bank has approved (rejected and pending banks do not count)', () => {
    const open = base()
    const summary: CaseSummary = {
      ...open,
      applications: [
        { ...open.applications[0]!, status: 'rejected' },
        { ...open.applications[0]!, id: 'APP-B', status: 'documents_pending' }
      ]
    }
    expect(usualPapers(b, summary, [])).toHaveLength(6)
  })
})

describe('usualPapers result order', () => {
  it('orders needed, then to send, then on file, each in the canonical kind order', () => {
    const summary: CaseSummary = {
      ...base(),
      outstandingDocuments: ['tax_form', 'epf_statement'],
      papersToSend: [
        { applicationId: A.id, bank: A.bank, document: 'employment_letter' },
        { applicationId: A.id, bank: A.bank, document: 'payslip' }
      ],
      papersOnFile: [
        { document: 'payslip', receivedOn: '2026-08-26' },
        { document: 'employment_letter', receivedOn: '2026-08-26' },
        { document: 'ic_copy', receivedOn: '2026-08-26' },
        { document: 'bank_statement', receivedOn: '2026-08-26' }
      ]
    }
    expect(usualPapers(b, summary, []).map((r) => `${r.state}:${r.document}`)).toEqual([
      'needed:epf_statement',
      'needed:tax_form',
      'to_send:payslip',
      'to_send:employment_letter',
      'on_file:bank_statement',
      'on_file:ic_copy'
    ])
  })
})

describe('usualPapers from the real case rules', () => {
  const asksAgain = (events: CaseEvent[]) => usualPapers(b, summarize([A, B], events), events)

  it('keeps a paper the buyer gave first, owed to the bank that asked later (to_send, never needed)', () => {
    const events = [booked, got('payslip', '2026-08-26'), submitted(A, '2026-08-27'), asks(A, 'payslip', '2026-08-28')]
    expect(rowOf(asksAgain(events), 'payslip')).toEqual({ document: 'payslip', state: 'to_send', banks: ['Apex Bank'] })
  })

  it('makes a paper needed when a bank that already had it asks for a newer copy, although an old one is on file', () => {
    const events = [
      booked,
      got('payslip', '2026-08-26'),
      submitted(A, '2026-08-27'),
      got('payslip', '2026-08-28', { applicationId: A.id }),
      asks(A, 'payslip', '2026-09-02')
    ]
    const summary = summarize([A, B], events)
    expect(summary.papersOnFile?.map((p) => p.document)).toContain('payslip')
    expect(rowOf(usualPapers(b, summary, events), 'payslip')).toEqual({
      document: 'payslip',
      state: 'needed',
      banks: []
    })
  })

  it('shows a received paper as on file', () => {
    const events = [booked, submitted(A, '2026-08-27'), got('tax_form', '2026-08-30')]
    expect(rowOf(asksAgain(events), 'tax_form')?.state).toBe('on_file')
  })
})
