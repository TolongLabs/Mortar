import { describe, expect, it } from 'vitest'
import { bankDraft, missingMessage, nameUnitCheck, spaChecks } from '../index'
import type { Booking, FlowOffer } from '../index'

const booking: Booking = {
  id: 'BK-FLOW1',
  project: 'Sample Project',
  unit: 'A-01-01',
  priceRm: 500000,
  bookingDate: '2026-11-20',
  buyer: {
    name: 'SAMPLE BUYER',
    ic: '000000-00-XXXX',
    phone: '+60 00-000 0000',
    age: 36,
    grossMonthlyIncomeRm: 20000,
    monthlyCommitmentsRm: 0,
    propertiesOwned: 0
  },
  salesOwner: 'Test Agent',
  loanOwner: 'Test Loan',
  legalFirm: 'Test Chambers'
}
const papers = ['ic-copy.pdf', 'payslip-1.pdf']
const offer = (over: Partial<FlowOffer> = {}): FlowOffer => ({
  id: 'OF-1',
  bank: 'Apex Bank',
  amountRm: 450000,
  ratePct: 4.15,
  monthlyRm: 2300,
  acceptBy: '2026-12-31',
  nameUnit: 'match',
  documentId: null,
  aiRead: [],
  source: 'email',
  receivedAt: '2026-12-12T10:00:00+08:00',
  ...over
})

describe('bankDraft', () => {
  const d = bankDraft({
    booking,
    bank: 'Apex Bank',
    bankerName: 'Kelvin Teo',
    bankerEmail: 'kelvin@bank.example',
    senderName: 'Test Agent',
    papers
  })
  it('has the banker address, a subject with booking id, unit and bank, and the paper names', () => {
    expect(d.to).toBe('kelvin@bank.example')
    expect(d.subject).toContain('BK-FLOW1')
    expect(d.subject).toContain('A-01-01')
    expect(d.subject).toContain('Apex Bank')
    expect(d.attachments).toEqual(papers)
  })
  it('the body names the buyer, unit, project and price, and who is writing', () => {
    expect(d.body).toContain('SAMPLE BUYER')
    expect(d.body).toContain('A-01-01')
    expect(d.body).toContain('Sample Project')
    expect(d.body).toMatch(/500,?000/)
    expect(d.body).toContain('Kelvin')
    expect(d.body).toContain('Test Agent')
  })
  it('never holds an IC, phone or account number', () => {
    const all = `${d.to}\n${d.subject}\n${d.body}`
    expect(all).not.toContain('000000-00')
    expect(all).not.toContain('+60')
    expect(all).not.toMatch(/\b\d{9,}\b/)
  })
  it('an unknown banker address gives an empty To', () => {
    const e = bankDraft({
      booking,
      bank: 'Apex Bank',
      bankerName: 'Kelvin Teo',
      bankerEmail: null,
      senderName: 'T',
      papers
    })
    expect(e.to).toBe('')
  })
  it('strips CR and LF from To and Subject', () => {
    const e = bankDraft({
      booking: { ...booking, unit: 'A-01\r\n-01' },
      bank: 'Apex\r\nBank',
      bankerName: 'Kelvin',
      bankerEmail: 'a@b.example\r\nBcc: x@y.example',
      senderName: 'T',
      papers
    })
    expect(e.to).not.toMatch(/[\r\n]/)
    expect(e.subject).not.toMatch(/[\r\n]/)
  })
})

describe('missingMessage', () => {
  const m = missingMessage(booking, ['payslip', 'epf_statement', 'ic_copy'])
  it('is a plain list of what is missing', () => {
    expect(m).toMatch(/payslip/i)
    expect(m).toMatch(/EPF/i)
    expect(m).toMatch(/IC/)
  })
  it('uses the first name only and no personal numbers', () => {
    expect(m).toContain('SAMPLE')
    expect(m).not.toContain('BUYER')
    expect(m).not.toContain('000000-00')
    expect(m).not.toContain('+60')
  })
  it('does not list papers that are not missing', () => {
    expect(m).not.toMatch(/tax/i)
  })
})

describe('nameUnitCheck', () => {
  it('match when name and unit both agree, ignoring case and spacing', () => {
    expect(nameUnitCheck(booking, { name: 'sample  buyer', unit: 'a-01-01' })).toBe('match')
  })
  it('mismatch when either differs', () => {
    expect(nameUnitCheck(booking, { name: 'OTHER PERSON', unit: 'A-01-01' })).toBe('mismatch')
    expect(nameUnitCheck(booking, { name: 'SAMPLE BUYER', unit: 'B-02-02' })).toBe('mismatch')
  })
  it('unverified when nothing was read', () => {
    expect(nameUnitCheck(booking, {})).toBe('unverified')
    expect(nameUnitCheck(booking, { name: null, unit: null })).toBe('unverified')
  })
  it('unverified when only one of the two was read and it agrees', () => {
    expect(nameUnitCheck(booking, { name: 'SAMPLE BUYER' })).toBe('unverified')
  })
})

describe('spaChecks', () => {
  it('takes the fields only from the booking and the accepted offer', () => {
    const r = spaChecks({ booking, offer: offer(), records: [] })
    expect(r.fields).toEqual({
      bookingId: 'BK-FLOW1',
      buyerName: 'SAMPLE BUYER',
      unit: 'A-01-01',
      priceRm: 500000,
      bank: 'Apex Bank',
      loanAmountRm: 450000
    })
    expect(r.problems).toEqual([])
  })
  it('flags a name or unit mismatch', () => {
    expect(spaChecks({ booking, offer: offer({ nameUnit: 'mismatch' }), records: [] }).problems).toEqual(['name_unit'])
  })
  it('does not flag an unverified name or unit', () => {
    expect(spaChecks({ booking, offer: offer({ nameUnit: 'unverified' }), records: [] }).problems).toEqual([])
  })
  it('flags a loan above the price but not one equal to it', () => {
    expect(spaChecks({ booking, offer: offer({ amountRm: 500001 }), records: [] }).problems).toEqual([
      'amount_over_price'
    ])
    expect(spaChecks({ booking, offer: offer({ amountRm: 500000 }), records: [] }).problems).toEqual([])
  })
  it('reports both problems together', () => {
    const r = spaChecks({ booking, offer: offer({ nameUnit: 'mismatch', amountRm: 600000 }), records: [] })
    expect([...r.problems].sort()).toEqual(['amount_over_price', 'name_unit'])
  })
  it('a missing loan amount stays null, so nothing reports it within the price', () => {
    const r = spaChecks({ booking, offer: offer({ amountRm: null }), records: [] })
    expect(r.fields.loanAmountRm).toBeNull()
    expect(r.problems).not.toContain('amount_over_price')
  })
  it('the fields carry no IC or phone', () => {
    // the groups hold the buyer's IC and phone on purpose (HIMS needs them to copy); the six fields never do
    expect(JSON.stringify(spaChecks({ booking, offer: offer(), records: [] }).fields)).not.toMatch(/000000-00|\+60/)
  })
})
