import { describe, expect, it } from 'vitest'
import { espaItems, espaMissing, spaChecks } from './spaChecks'
import type { EspaDetailKey, FlowOffer, FlowRecord } from './types'
import type { Booking } from '../types'

const KEYS: EspaDetailKey[] = [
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
const FULL_B = {
  address: '1 Lorong Syntest 9',
  postcode: '00123',
  city: 'Synville',
  state: 'Synstate',
  country: 'Synland',
  citizenship: 'Syncitizen',
  race: 'Synrace'
}
const FULL_W = { name: 'Testwitness Syn', ic: '000000-00-4901', mobile: '+60 00-000 4902', email: 'w@example.com' }
let n = 0
const at = () => `2026-12-14T10:00:${String(++n).padStart(2, '0')}+08:00`
const details = (buyer: object = FULL_B, witness: object = FULL_W): FlowRecord =>
  ({ kind: 'espa_details', id: `E${++n}`, createdAt: at(), buyer, witness }) as unknown as FlowRecord
const tickRec = (
  key: EspaDetailKey,
  o: { ticked: boolean; by?: 'mortar' | 'person'; documentId?: string | null; requested?: boolean }
): FlowRecord =>
  ({
    kind: 'espa_tick',
    id: `T${++n}`,
    createdAt: at(),
    key,
    by: 'person',
    documentId: null,
    requested: false,
    prev: null,
    prevDetailsId: null,
    ...o
  }) as unknown as FlowRecord
const item = (records: FlowRecord[], key: EspaDetailKey) => espaItems(records).find((i) => i.key === key)!

describe('espaItems: the AC4 / H2 state table', () => {
  it('always returns the 11 keys in declared order with labels', () => {
    const r = espaItems([])
    expect(r.map((i) => i.key)).toEqual(KEYS)
    for (const i of r) expect(i.label.trim().length).toBeGreaterThan(3)
  })
  it('no record at all: every key is not_found, by null, no document', () => {
    for (const i of espaItems([]))
      expect(i).toMatchObject({ value: null, state: 'not_found', by: null, documentId: null })
  })
  it('value, no tick record (saved by the old form): ticked by person', () => {
    expect(item([details()], 'buyer.city')).toMatchObject({ value: 'Synville', state: 'ticked', by: 'person' })
  })
  it('value and latest tick ticked: ticked, with who and which document', () => {
    const r = [details(), tickRec('buyer.city', { ticked: true, by: 'mortar', documentId: 'DOC-1' })]
    expect(item(r, 'buyer.city')).toMatchObject({ state: 'ticked', by: 'mortar', documentId: 'DOC-1' })
  })
  it('value and latest tick unticked: todo, and the document stays so the eye button stays', () => {
    const r = [
      details(),
      tickRec('buyer.city', { ticked: true, by: 'mortar', documentId: 'DOC-1' }),
      tickRec('buyer.city', { ticked: false, by: 'person', documentId: 'DOC-1' })
    ]
    expect(item(r, 'buyer.city')).toMatchObject({ value: 'Synville', state: 'todo', documentId: 'DOC-1' })
  })
  it('no value and requested tick: requested', () => {
    const r = [details({ ...FULL_B, address: null }), tickRec('buyer.address', { ticked: false, requested: true })]
    expect(item(r, 'buyer.address')).toMatchObject({ value: null, state: 'requested' })
  })
  it('no value, not requested: not_found whatever the tick says (even ticked: true)', () => {
    const r = [details({ ...FULL_B, address: null }), tickRec('buyer.address', { ticked: true, by: 'mortar' })]
    expect(item(r, 'buyer.address')).toMatchObject({ value: null, state: 'not_found' })
    const r2 = [details({ ...FULL_B, address: null }), tickRec('buyer.address', { ticked: false })]
    expect(item(r2, 'buyer.address').state).toBe('not_found')
  })
  it('blank or spaces-only value counts as no value', () => {
    expect(item([details({ ...FULL_B, city: '   ' })], 'buyer.city').state).toBe('not_found')
  })
  it('the newest tick per key decides, regardless of array order; other keys are unaffected', () => {
    const a = tickRec('buyer.city', { ticked: false })
    const b = tickRec('buyer.city', { ticked: true, by: 'person' })
    const d = details()
    expect(item([d, b, a], 'buyer.city').state).toBe('ticked')
    expect(item([a, d, b], 'buyer.city').state).toBe('ticked')
    expect(item([d, a], 'buyer.postcode').state).toBe('ticked')
  })
  it('a value that arrived later than a requested tick shows ticked/todo by the tick, not requested', () => {
    const r = [tickRec('buyer.city', { ticked: false, requested: true }), details()]
    expect(item(r, 'buyer.city').state).not.toBe('requested')
  })
})

describe('espaMissing is every key whose state is not ticked', () => {
  it('equals the not-ticked items, in key order', () => {
    const r = [
      details({ ...FULL_B, race: null }),
      tickRec('buyer.city', { ticked: false }),
      tickRec('buyer.address', { ticked: true, by: 'person' })
    ]
    expect(espaMissing(r)).toEqual(['buyer.city', 'buyer.race'])
    expect(espaMissing(r)).toEqual(
      espaItems(r)
        .filter((i) => i.state !== 'ticked')
        .map((i) => i.key)
    )
  })
  it('empty only when all 11 are ticked', () => {
    expect(espaMissing([details()])).toEqual([])
    expect(espaMissing([details(), tickRec('witness.ic', { ticked: false })])).toEqual(['witness.ic'])
  })
  it('requested keys are missing too', () => {
    expect(
      espaMissing([details({ ...FULL_B, address: null }), tickRec('buyer.address', { ticked: false, requested: true })])
    ).toEqual(['buyer.address'])
  })
})

describe('spaChecks carries items', () => {
  const booking = {
    id: 'BK-1',
    project: 'P',
    unit: 'A-1',
    priceRm: 1,
    bookingDate: '2026-11-20',
    buyer: {
      name: 'SAMPLE BUYER',
      ic: '000000-00-4001',
      phone: '+60 00-000 4001',
      age: 30,
      grossMonthlyIncomeRm: 1,
      monthlyCommitmentsRm: 0,
      propertiesOwned: 0
    },
    salesOwner: 'a',
    loanOwner: 'b',
    legalFirm: 'c',
    financing: 'bank_loan'
  } as Booking
  const offer = {
    id: 'O',
    bank: 'Apex Bank',
    amountRm: 1,
    ratePct: 4,
    monthlyRm: 1,
    acceptBy: '2026-12-31',
    nameUnit: 'match',
    documentId: null,
    aiRead: [],
    source: 'email',
    receivedAt: '2026-12-12T10:00:00+08:00'
  } as FlowOffer
  it('items and missing agree', () => {
    const r = [details(), tickRec('buyer.race', { ticked: false })]
    const c = spaChecks({ booking, offer, records: r })
    expect(c.items).toEqual(espaItems(r))
    expect(c.missing).toEqual(['buyer.race'])
  })
})
