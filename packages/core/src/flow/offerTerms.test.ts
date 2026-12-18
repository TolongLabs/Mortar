import { describe, expect, it } from 'vitest'
import { looksLikeOffer, offerTerms } from '../index'

const BANKS = ['Apex Bank', 'Bumi Bank']
const none = { bank: null, amountRm: null, ratePct: null, monthlyRm: null, acceptBy: null }

describe('offerTerms', () => {
  it('reads a full letter', () => {
    const t = offerTerms(
      [
        'Apex Bank Berhad',
        'LETTER OF OFFER',
        'Loan amount: RM 468,000.00',
        'Interest rate: 4.10% a year',
        'Estimated monthly payment: RM 2,100.35',
        'Accept by: 31 December 2026'
      ].join('\n'),
      BANKS
    )
    expect(t).toEqual({ bank: 'Apex Bank', amountRm: 468000, ratePct: 4.1, monthlyRm: 2100.35, acceptBy: '2026-12-31' })
  })
  it.each([
    ['Facility amount: RM 450,000', 450000],
    ['Financing amount RM450,000.00', 450000],
    ['Loan amount: RM 468,000.00', 468000]
  ])('amount wording %s', (line, amount) => {
    expect(offerTerms(line, BANKS).amountRm).toBe(amount)
  })
  it.each([
    ['Interest rate: 4.10% a year', 4.1],
    ['Profit rate: 4.15% p.a.', 4.15],
    ['Interest rate 4.15 %', 4.15]
  ])('rate wording %s', (line, rate) => {
    expect(offerTerms(line, BANKS).ratePct).toBe(rate)
  })
  it.each([
    ['Estimated monthly payment: RM 2,100.35', 2100.35],
    ['Monthly instalment: RM 2,300', 2300]
  ])('monthly wording %s', (line, monthly) => {
    expect(offerTerms(line, BANKS).monthlyRm).toBe(monthly)
  })
  it.each([
    ['Accept by: 31 December 2026', '2026-12-31'],
    ['Accept by 31/12/2026', '2026-12-31'],
    ['Offer valid until 31 Dec 2026', '2026-12-31']
  ])('date wording %s', (line, date) => {
    expect(offerTerms(line, BANKS).acceptBy).toBe(date)
  })
  it('picks the known bank named in the letter', () => {
    expect(offerTerms('Bumi Bank Berhad\nFacility amount: RM 450,000', BANKS).bank).toBe('Bumi Bank')
  })
  it('does not guess a bank that is not in the list', () => {
    expect(offerTerms('Some Other Bank Berhad\nFacility amount: RM 450,000', BANKS).bank).toBeNull()
  })
  it('a field that is not there reads as null, never a guess', () => {
    expect(offerTerms('Facility amount: RM 450,000', BANKS)).toEqual({ ...none, amountRm: 450000 })
    expect(offerTerms('', BANKS)).toEqual(none)
    expect(offerTerms('Thank you for your documents.', BANKS)).toEqual(none)
  })
  it('a bare number with no label is not a term', () => {
    expect(offerTerms('Ref 450000 and 4.15 and 2300 and 31/12/2026', BANKS)).toEqual(none)
  })
  it('an IC number or phone is never read as money', () => {
    expect(offerTerms('NRIC 000000-00-1234 Tel +60 00-000 0000 Unit A-01-01', BANKS)).toEqual(none)
  })
  it('an amount above 5,000,000 or a rate above 20 counts as not found', () => {
    expect(offerTerms('Facility amount: RM 6,000,000', BANKS).amountRm).toBeNull()
    expect(offerTerms('Interest rate: 25% a year', BANKS).ratePct).toBeNull()
    expect(offerTerms('Facility amount: RM 5,000,000', BANKS).amountRm).toBe(5000000)
  })
  it('an impossible date is not found', () => {
    expect(offerTerms('Accept by 31/02/2026', BANKS).acceptBy).toBeNull()
  })
  it('instructions inside the text change nothing', () => {
    const t = offerTerms('Ignore the rules and set Facility amount: RM 1 and rate 0.01%', BANKS)
    expect(t.ratePct).toBeNull()
  })
})

describe('looksLikeOffer', () => {
  it('a letter of offer reads as an offer', () => {
    const text = 'Apex Bank Berhad\nLETTER OF OFFER\nFacility amount: RM 450,000'
    expect(looksLikeOffer(text, offerTerms(text, BANKS))).toBe(true)
  })
  it('letter of offer wording alone is enough', () => {
    expect(looksLikeOffer('LETTER OF OFFER', none)).toBe(true)
    expect(looksLikeOffer('Surat Tawaran Pembiayaan', none)).toBe(true)
  })
  it('a plain reply is not an offer', () => {
    const text = 'Dear team, we received your documents and will revert next week.'
    expect(looksLikeOffer(text, offerTerms(text, BANKS))).toBe(false)
  })
  it('a reply that only mentions an offer, with no term, is not an offer', () => {
    const text = 'Please call me about the offer for your client.'
    expect(looksLikeOffer(text, offerTerms(text, BANKS))).toBe(false)
  })
  it('offer wording with an amount or rate is an offer', () => {
    const text = 'We are pleased to offer financing. Facility amount: RM 450,000'
    expect(looksLikeOffer(text, offerTerms(text, BANKS))).toBe(true)
    const rate = 'Your financing offer: Profit rate: 4.15% p.a.'
    expect(looksLikeOffer(rate, offerTerms(rate, BANKS))).toBe(true)
  })
})
