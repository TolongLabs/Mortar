import { describe, expect, it } from 'vitest'
import { ESPA_DETAIL_LABELS, addWorkingDays, espaMissing, isWorkingDay, spaChecks, workingDaysBetween } from '../index'
import type { Booking, EspaDetailKey, FlowOffer, FlowRecord } from '../index'

const booking: Booking = {
  id: 'BK-ESPA1',
  project: 'Sample Project',
  unit: 'A-01-01',
  priceRm: 500000,
  bookingDate: '2026-11-20',
  buyer: {
    name: 'SAMPLE BUYER',
    ic: '000000-00-4001',
    phone: '+60 00-000 4001',
    age: 36,
    grossMonthlyIncomeRm: 20000,
    monthlyCommitmentsRm: 0,
    propertiesOwned: 0
  },
  salesOwner: 'Test Agent',
  loanOwner: 'Test Loan',
  legalFirm: 'Test Chambers',
  financing: 'bank_loan'
}
const offer: FlowOffer = {
  id: 'OF-1',
  bank: 'Apex Bank',
  amountRm: 450000,
  ratePct: 4.1,
  monthlyRm: 2100,
  acceptBy: '2026-12-31',
  nameUnit: 'match',
  documentId: null,
  aiRead: [],
  source: 'email',
  receivedAt: '2026-12-12T10:00:00+08:00'
}
const BUYER = {
  address: '1 Lorong Syntest 9',
  postcode: '00123',
  city: 'Synville',
  state: 'Synstate',
  country: 'Synland',
  citizenship: 'Syncitizen',
  race: 'Synrace'
}
const WITNESS = { name: 'Testwitness Syn', ic: '000000-00-4901', mobile: '+60 00-000 4902', email: 'w@example.com' }
const rec = (at: string, buyer: object = BUYER, witness: object = WITNESS): FlowRecord =>
  ({ kind: 'espa_details', id: `E-${at}`, createdAt: at, buyer, witness }) as unknown as FlowRecord

const ALL_KEYS: EspaDetailKey[] = [
  'buyer.address',
  'buyer.postcode',
  'buyer.city',
  'buyer.state',
  'buyer.country',
  'buyer.citizenship',
  'buyer.race',
  'witness.name',
  'witness.ic',
  'witness.mobile',
  'witness.email'
]

describe('ESPA_DETAIL_LABELS', () => {
  it('has a plain label for each of the 11 stored details and nothing else', () => {
    expect(Object.keys(ESPA_DETAIL_LABELS).sort()).toEqual([...ALL_KEYS].sort())
    for (const key of ALL_KEYS) {
      const label = ESPA_DETAIL_LABELS[key]
      expect(typeof label).toBe('string')
      expect(label.trim().length).toBeGreaterThan(3)
      expect(label).not.toMatch(/\u2014|\p{Extended_Pictographic}/u)
    }
    expect(new Set(Object.values(ESPA_DETAIL_LABELS)).size).toBe(11)
  })
})

describe('espaMissing', () => {
  it('everything is missing with no record', () => {
    expect([...espaMissing([])].sort()).toEqual([...ALL_KEYS].sort())
  })
  it('nothing is missing when every detail is saved', () => {
    expect(espaMissing([rec('2026-12-14T10:00:00+08:00')])).toEqual([])
  })
  it('null, empty and spaces-only values are missing', () => {
    const r = rec('2026-12-14T10:00:00+08:00', { ...BUYER, postcode: null, city: '', state: '   ' }, WITNESS)
    expect([...espaMissing([r])].sort()).toEqual(['buyer.city', 'buyer.postcode', 'buyer.state'])
  })
  it('the latest record by time is the whole answer, not a merge of records', () => {
    const early = rec('2026-12-14T10:00:00+08:00')
    const late = rec('2026-12-15T10:00:00+08:00', { ...BUYER, race: null }, WITNESS)
    expect(espaMissing([early, late])).toEqual(['buyer.race'])
    expect(espaMissing([late, early])).toEqual(['buyer.race'])
  })
  it('records of other kinds are ignored, and a record with no buyer or witness reads as all null', () => {
    const other = { kind: 'buyer_ready', id: 'r', createdAt: '2026-12-16T10:00:00+08:00', by: 'x' } as FlowRecord
    expect(espaMissing([rec('2026-12-14T10:00:00+08:00'), other])).toEqual([])
    const bare = { kind: 'espa_details', id: 'b', createdAt: '2026-12-16T10:00:00+08:00' } as unknown as FlowRecord
    expect(espaMissing([bare])).toHaveLength(11)
  })
})

describe('spaChecks', () => {
  const run = (records: FlowRecord[], b: Booking = booking) => spaChecks({ booking: b, offer, records })
  it('keeps the six fields and the problems as before', () => {
    const r = run([])
    expect(r.fields).toEqual({
      bookingId: 'BK-ESPA1',
      buyerName: 'SAMPLE BUYER',
      unit: 'A-01-01',
      priceRm: 500000,
      bank: 'Apex Bank',
      loanAmountRm: 450000
    })
    expect(r.problems).toEqual([])
    expect(run([], { ...booking, priceRm: 400000 }).problems).toEqual(['amount_over_price'])
  })
  it('the buyer group takes name, phone and IC from the booking and the rest from the saved details', () => {
    const g = run([rec('2026-12-14T10:00:00+08:00')]).groups
    expect(g.buyer).toMatchObject({ name: 'SAMPLE BUYER', phone: '+60 00-000 4001', ic: '000000-00-4001', ...BUYER })
  })
  it('the witness group is the saved witness; an unsaved one is all null', () => {
    expect(run([rec('2026-12-14T10:00:00+08:00')]).groups.witness).toEqual(WITNESS)
    expect(run([]).groups.witness).toEqual({ name: null, ic: null, mobile: null, email: null })
    expect(run([]).groups.buyer.address).toBeNull()
  })
  it('the sale and unit groups come from the booking and the offer', () => {
    const g = run([]).groups
    expect(g.sale).toEqual({ firstNamedBuyer: 'SAMPLE BUYER', financing: 'loan', priceRm: 500000 })
    expect(g.unit).toEqual({ unit: 'A-01-01', project: 'Sample Project' })
    expect(run([], { ...booking, financing: 'cash' }).groups.sale.financing).toBe('cash')
  })
  it('names what comes from the project records, so the page does not ask for it', () => {
    expect(run([]).groups.fromProjectRecords).toEqual(
      expect.arrayContaining(['spaDate', 'developerDiscount', 'pricePerSqm'])
    )
  })
  it('missing lists the stored details that are not there, the same as espaMissing', () => {
    const records = [rec('2026-12-14T10:00:00+08:00', { ...BUYER, address: null }, { ...WITNESS, email: ' ' })]
    expect([...run(records).missing].sort()).toEqual(['buyer.address', 'witness.email'])
    expect(run(records).missing).toEqual(espaMissing(records))
    expect(run([]).missing).toHaveLength(11)
  })
  it('does not change its input', () => {
    const records = [rec('2026-12-14T10:00:00+08:00')]
    const before = JSON.stringify([booking, offer, records])
    run(records)
    expect(JSON.stringify([booking, offer, records])).toBe(before)
  })
})

describe('workingDaysBetween: working days d with from < d <= to', () => {
  it.each([
    ['2026-12-14', '2026-12-17', 3], // Mon to Thu
    ['2026-12-18', '2026-12-22', 2], // Fri to Tue: Mon, Tue
    ['2026-12-19', '2026-12-21', 1], // Sat to Mon
    ['2026-12-19', '2026-12-20', 0], // Sat to Sun
    ['2026-12-24', '2026-12-28', 1], // 25 holiday, 26 and 27 weekend, 28 Monday
    ['2026-09-15', '2026-09-17', 1], // 16 Sep is a holiday
    ['2026-12-14', '2026-12-14', 0],
    ['2026-12-17', '2026-12-14', 0]
  ])('%s to %s is %i', (from, to, n) => {
    expect(workingDaysBetween(from, to)).toBe(n)
  })
})

describe('addWorkingDays', () => {
  it.each([
    ['2026-09-18', 3, '2026-09-23'],
    ['2026-12-23', 3, '2026-12-29'], // 24, then 28 and 29 after the 25th holiday and the weekend
    ['2026-12-18', 1, '2026-12-21'],
    ['2026-12-19', 1, '2026-12-21']
  ])('%s plus %i working days is %s', (from, n, to) => {
    expect(addWorkingDays(from, n)).toBe(to)
  })
  it('lands on a working day with exactly n working days from the start', () => {
    for (const from of ['2026-09-14', '2026-09-15', '2026-09-18', '2026-12-23', '2026-12-31', '2027-01-01']) {
      for (const n of [1, 2, 3, 5, 8]) {
        const to = addWorkingDays(from, n)
        expect(isWorkingDay(to)).toBe(true)
        expect(workingDaysBetween(from, to)).toBe(n)
      }
    }
  })
})
