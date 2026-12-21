/** T2 (AC2, AC3): the reasons decide adds for a loan approval and a kept paper. Made-up data only. */
import { describe, expect, test } from 'vitest'
import { decide, type Reading, type VisibleBooking } from '../index'
import type { Booking, CaseEvent, CaseSummary, LoanApplication, Persona } from '../types'

const IC = '000000-00-9001'
const APPROVAL = 'A person confirms every loan approval.'
const KEPT = 'This paper was kept from earlier, so a person must check it.'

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
const apex: LoanApplication = { id: 'APP-901-1', bookingId: b1.id, bank: 'Apex Bank', banker: 'Kelvin Teo' }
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
  applications: [apex],
  events: [booked],
  summary: {
    bookingId: b1.id,
    stage: 'loan_applied',
    spaSigned: false,
    unknown: false,
    buyerWithdrew: false,
    applications: [{ id: apex.id, bank: apex.bank, status: 'documents_pending' }]
  } as unknown as CaseSummary
}
const read = (docType: Reading['docType'], over: Partial<Reading> = {}): Reading => ({
  ics: [{ value: IC, confidence: 'high' }],
  name: { value: 'Test Buyer One', confidence: 'high' },
  unit: null,
  docType,
  bank: { value: 'Apex Bank', confidence: 'high' },
  dates: [],
  appointmentDate: null,
  ...over
})
const offer = () => read({ value: 'letter_of_offer', confidence: 'high' })
const payslip = () => read({ value: 'payslip', confidence: 'high' })
const ctx = { persona: 'sales-admin' as Persona, ai: false }

describe('AC2: every loan approval waits for a person', () => {
  test('a letter of offer is a proposal with the approval reason', () => {
    const d = decide(offer(), [visible], ctx)
    expect(d.kind).toBe('proposal')
    if (d.kind !== 'proposal') return
    expect(d.event.kind).toBe('loan_approved')
    expect(d.reasons).toContain(APPROVAL)
  })
  test('a payslip is untouched by the rule: still automatic, no approval reason', () => {
    expect(decide(payslip(), [visible], ctx).kind).toBe('auto')
  })
})

describe('AC3: a kept paper waits for a person', () => {
  test('kept true makes an otherwise automatic paper a proposal with the kept reason', () => {
    const d = decide(payslip(), [visible], { ...ctx, kept: true })
    expect(d.kind).toBe('proposal')
    if (d.kind === 'proposal') expect(d.reasons).toContain(KEPT)
  })
  test('kept false or absent adds no kept reason', () => {
    expect(decide(payslip(), [visible], { ...ctx, kept: false }).kind).toBe('auto')
    expect(decide(payslip(), [visible], ctx).kind).toBe('auto')
  })
  test('a kept loan approval carries both reasons', () => {
    const d = decide(offer(), [visible], { ...ctx, kept: true })
    expect(d.kind).toBe('proposal')
    if (d.kind === 'proposal') expect(d.reasons).toEqual(expect.arrayContaining([APPROVAL, KEPT]))
  })
})

describe('a paper that came by WhatsApp', () => {
  const WHATSAPP = 'This came by WhatsApp, so a person must check it.'
  const by = { ...ctx, whatsapp: true }
  test('a usual paper still records itself', () => {
    expect(decide(payslip(), [visible], by).kind).toBe('auto')
  })
  test('a letter of offer is left for a person with the WhatsApp reason', () => {
    const d = decide(offer(), [visible], by)
    expect(d).toEqual({ kind: 'no_match', reasons: [WHATSAPP] })
  })
  test('a signed SPA and a signed loan agreement are left for a person too', () => {
    for (const type of ['signed_spa', 'loan_agreement_signed'] as const) {
      expect(decide(read({ value: type, confidence: 'high' }), [visible], by)).toEqual({
        kind: 'no_match',
        reasons: [WHATSAPP]
      })
    }
  })
  test('an upload keeps its own rules', () => {
    expect(decide(offer(), [visible], ctx).kind).toBe('proposal')
  })
})
