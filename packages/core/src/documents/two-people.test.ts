/**
 * AC1: a file that may hold more than one person's papers waits for a person.
 * Made-up data only.
 */
import { describe, expect, test } from 'vitest'
import { decide, readDocument, type Reading, type VisibleBooking } from '../index'
import type { Booking, CaseEvent, CaseSummary, Persona } from '../types'

const IC = '000000-00-9001'
const OTHER_IC = '000000-00-9002'
const REASON = "This file may hold more than one person's papers."

const b1: Booking = {
  id: 'BK-901',
  project: 'Aster Heights',
  unit: 'A-12-01',
  priceRm: 550000,
  bookingDate: '2026-09-02',
  buyer: {
    name: 'Test Buyer One',
    ic: IC,
    phone: '+60 00-000 9001',
    age: 31,
    grossMonthlyIncomeRm: 9500,
    monthlyCommitmentsRm: 600,
    propertiesOwned: 0
  },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates'
}
const booked: CaseEvent = {
  id: 'EV-1',
  bookingId: b1.id,
  applicationId: null,
  track: 'sales',
  kind: 'booked',
  occurredAt: '2026-09-02T10:00:00+08:00',
  recordedAt: '2026-09-02T10:00:00+08:00',
  reportedBy: 'Nurul Aina',
  verifiedBy: 'Nurul Aina',
  status: 'confirmed',
  source: 'staff',
  messageId: null,
  document: null,
  note: null
}
const visible: VisibleBooking = {
  booking: b1,
  applications: [],
  events: [booked],
  summary: {
    bookingId: b1.id,
    stage: 'loan_applied',
    spaSigned: false,
    unknown: false,
    buyerWithdrew: false,
    applications: []
  } as unknown as CaseSummary
}
const reading = (over: Partial<Reading> = {}): Reading => ({
  ics: [{ value: IC, confidence: 'high' }],
  name: { value: 'Test Buyer One', confidence: 'high' },
  unit: null,
  docType: { value: 'payslip', confidence: 'high' },
  bank: null,
  dates: [],
  appointmentDate: null,
  ...over
})
const ctx = { persona: 'sales-admin' as Persona, ai: false }
const found = (...values: string[]) => values.map((value) => ({ value, confidence: 'high' as const }))

describe('read: every labelled name is collected', () => {
  test('two labelled names: name is the first, names holds both', () => {
    const r = readDocument(
      `PAYSLIP\nName: Test Buyer One\nNRIC No.: ${IC}\nName: Test Buyer Two\nNRIC No.: ${OTHER_IC}`
    )
    expect(r.name?.value).toBe('Test Buyer One')
    expect(r.names?.map((n) => n.value)).toEqual(['Test Buyer One', 'Test Buyer Two'])
  })
  test('one name gives one entry', () => {
    const r = readDocument(`PAYSLIP\nName: Test Buyer One\nNRIC No.: ${IC}`)
    expect(r.names?.map((n) => n.value)).toEqual(['Test Buyer One'])
  })
})

describe('decide: a second person waits for a person', () => {
  test('control: one IC, one name stays auto', () => {
    expect(decide(reading({ names: found('Test Buyer One') }), [visible], ctx).kind).toBe('auto')
  })

  test('an IC other than the buyer is a proposal with the reason', () => {
    const d = decide(reading({ ics: found(IC, OTHER_IC), names: found('Test Buyer One') }), [visible], ctx)
    expect(d.kind).toBe('proposal')
    if (d.kind === 'proposal') expect(d.reasons).toContain(REASON)
  })

  test('two different names with one readable IC is a proposal', () => {
    const d = decide(reading({ names: found('Test Buyer One', 'Test Buyer Two') }), [visible], ctx)
    expect(d.kind).toBe('proposal')
    if (d.kind === 'proposal') expect(d.reasons).toContain(REASON)
  })

  test('one person named twice (Buyer Name and Name, same value) stays auto', () => {
    const d = decide(reading({ names: found('Test Buyer One', 'test  buyer one') }), [visible], ctx)
    expect(d.kind).toBe('auto')
  })

  test('the reason never holds an IC or a name', () => {
    const d = decide(
      reading({ ics: found(IC, OTHER_IC), names: found('Test Buyer One', 'Zaitun Second Person') }),
      [visible],
      ctx
    )
    expect(d.kind).toBe('proposal')
    if (d.kind !== 'proposal') return
    const text = d.reasons.join(' | ')
    for (const secret of [OTHER_IC, '9002', 'Zaitun', 'Second Person']) expect(text).not.toContain(secret)
  })

  test('end to end from text: two payslips for two people are a proposal', () => {
    const text = `PAYSLIP\nName: Test Buyer One\nNRIC No.: ${IC}\nName: Test Buyer Two\nNRIC No.: ${OTHER_IC}`
    const d = decide(readDocument(text), [visible], ctx)
    expect(d.kind).toBe('proposal')
  })

  test('end to end from text: one person, label repeated, stays auto', () => {
    const text = `PAYSLIP\nBuyer Name: Test Buyer One\nName: Test Buyer One\nNRIC No.: ${IC}`
    expect(decide(readDocument(text), [visible], ctx).kind).toBe('auto')
  })
})
