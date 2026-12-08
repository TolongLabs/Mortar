/**
 * AC-A36: each application in a case summary carries its own bank clock, its open document requests and
 * the latest decision note (names pinned in the brief check: `pendingWorkDays`, `outstandingDocuments`,
 * `note`), and an undecided stall names its bank.
 */
import { describe, expect, it } from 'vitest'
import type { Booking, CaseEvent, CaseSummary, EventKind, LoanApplication } from './types'
import { REFERENCE_DATE, summarizeCases } from './sim'
import { workDaysBetween } from './sim/dates'

const b: Booking = {
  id: 'BK-T200',
  project: 'Test Project',
  unit: 'A-01-01',
  priceRm: 500000,
  bookingDate: '2026-08-25',
  buyer: {
    name: 'Test Buyer',
    ic: '000000-00-9200',
    phone: '+60 00-000 9200',
    age: 36,
    grossMonthlyIncomeRm: 20000,
    monthlyCommitmentsRm: 0,
    propertiesOwned: 0
  },
  salesOwner: 'Test Agent',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Test Chambers'
}
const app = (id: string, bank: string): LoanApplication => ({ id, bookingId: b.id, bank, banker: 'Demo Banker' })
const ONE = app('APP-1', 'Apex Bank')
const TWO = app('APP-2', 'Bumi Bank')
const THREE = app('APP-3', 'Crest Bank')
const FOUR = app('APP-4', 'Delta Bank')

let seq = 0
function ev(kind: EventKind, on: string, extra: Partial<CaseEvent> = {}): CaseEvent {
  seq += 1
  return {
    id: `EV-T${String(seq).padStart(4, '0')}`,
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
    seq,
    ...extra
  }
}
const booked = ev('booked', '2026-08-25', { track: 'sales' })
const submitted = (a: LoanApplication, on: string) => ev('loan_submitted', on, { applicationId: a.id })
const summarize = (apps: LoanApplication[], events: CaseEvent[]): CaseSummary =>
  summarizeCases({ bookings: [b], applications: apps, events: [booked, ...events], tasks: [] }, REFERENCE_DATE)[0]!
const find = (s: CaseSummary, id: string) => {
  const a = s.applications.find((x) => x.id === id)
  expect(a, id).toBeTruthy()
  return a as CaseSummary['applications'][number] & {
    pendingWorkDays: number | null
    outstandingDocuments: string[]
    note: string | null
  }
}

describe('per-bank facts on the case summary', () => {
  const s = summarize(
    [ONE, TWO, THREE, FOUR],
    [
      submitted(ONE, '2026-08-27'),
      submitted(TWO, '2026-09-08'),
      ev('documents_requested', '2026-09-09', { applicationId: TWO.id, document: 'payslip' }),
      submitted(THREE, '2026-08-28'),
      ev('loan_rejected', '2026-09-16', { applicationId: THREE.id, note: 'DSR above the bank limit' }),
      submitted(FOUR, '2026-09-09'),
      ev('valuation_shortfall', '2026-09-15', { applicationId: FOUR.id, note: 'RM 40,000 short of the price' })
    ]
  )

  it('gives each deciding bank its own working-day wait', () => {
    expect(find(s, 'APP-1').pendingWorkDays).toBe(workDaysBetween('2026-08-27', REFERENCE_DATE))
    expect(find(s, 'APP-4').pendingWorkDays).toBe(workDaysBetween('2026-09-09', REFERENCE_DATE))
  })
  it('has no wait for a bank that cannot act, or has decided', () => {
    expect(find(s, 'APP-2').pendingWorkDays).toBeNull() // documents pending
    expect(find(s, 'APP-3').pendingWorkDays).toBeNull() // rejected
  })
  it('lists the documents each bank is still waiting for, bank by bank', () => {
    expect(find(s, 'APP-2').outstandingDocuments).toEqual(['payslip'])
    expect(find(s, 'APP-1').outstandingDocuments).toEqual([])
    expect(find(s, 'APP-3').outstandingDocuments).toEqual([])
  })
  it('carries the latest rejection or shortfall note, and null when there is none', () => {
    expect(find(s, 'APP-3').note).toBe('DSR above the bank limit')
    expect(find(s, 'APP-4').note).toBe('RM 40,000 short of the price')
    expect(find(s, 'APP-1').note).toBeNull()
  })
  it('keeps the old fields', () => {
    expect(s.applications.map((a) => [a.id, a.bank, a.status])).toEqual([
      ['APP-1', 'Apex Bank', 'submitted'],
      ['APP-2', 'Bumi Bank', 'documents_pending'],
      ['APP-3', 'Crest Bank', 'rejected'],
      ['APP-4', 'Delta Bank', 'submitted']
    ])
  })
})

describe('undecided stall reasons', () => {
  it('name the bank, one reason per bank, even when two banks tie', () => {
    const s = summarize([ONE, TWO], [submitted(ONE, '2026-08-27'), submitted(TWO, '2026-08-27')])
    const days = workDaysBetween('2026-08-27', REFERENCE_DATE)
    expect(s.stallReasons.filter((r) => r.includes('Has Not Decided'))).toEqual([
      `Apex Bank Has Not Decided After ${days} Working Days`,
      `Bumi Bank Has Not Decided After ${days} Working Days`
    ])
  })
})
