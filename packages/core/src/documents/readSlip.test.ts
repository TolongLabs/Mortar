import { describe, expect, it } from 'vitest'
import { readSlip } from '../index'

describe('readSlip', () => {
  it.each([
    ['Amount: RM 12,000.00', 1_200_000],
    ['Amount RM12,000', 1_200_000],
    ['Paid RM 1,234.50 by transfer', 123_450],
    ['rm 99.9', 9_990],
    ['RM 0.01', 1],
    ['Jumlah: RM25,000.01', 2_500_001]
  ])('reads %s as %i sen', (text, sen) => {
    expect(readSlip(`DEPOSIT SLIP\n${text}`).amountSen).toBe(sen)
  })

  it('the same amount twice is one amount', () => {
    expect(readSlip('Amount: RM 5,000.00\nTotal paid RM 5,000.00').amountSen).toBe(500_000)
  })

  it('two different amounts are not guessed', () => {
    expect(readSlip('Amount: RM 5,000.00\nPaid: RM 6,000.00').amountSen).toBeNull()
  })

  it('amounts labelled fee, charge, balance or baki are left out', () => {
    expect(
      readSlip(
        'Amount: RM 7,000.00\nService charge: RM 5.00\nProcessing fee RM 2.00\nBalance: RM 20,000.00\nBaki: RM 3.00'
      ).amountSen
    ).toBe(700_000)
  })

  it('no amount, a zero amount and no RM sign give null', () => {
    expect(readSlip('DEPOSIT SLIP\nno money here').amountSen).toBeNull()
    expect(readSlip('Amount: RM 0.00').amountSen).toBeNull()
    expect(readSlip('Amount: 5,000.00').amountSen).toBeNull()
    expect(readSlip('').amountSen).toBeNull()
  })

  it.each([
    ['Date: 2026-12-18', '2026-12-18'],
    ['Date: 18/12/2026', '2026-12-18'],
    ['Tarikh: 5 Oct 2026', '2026-10-05'],
    ['Paid on 18 December 2026', '2026-12-18']
  ])('reads the date in %s', (text, date) => {
    expect(readSlip(text).date).toBe(date)
  })

  it('with two different dates the first one in the text wins; no real date gives null', () => {
    expect(readSlip('Printed 2026-12-20\nPaid 2026-12-18').date).toBe('2026-12-20')
    expect(readSlip('Date: 2026-02-30').date).toBeNull()
    expect(readSlip('nothing').date).toBeNull()
  })

  it.each([
    ['Ref: SYN-0001', 'SYN-0001'],
    ['Reference: SYN-0002', 'SYN-0002'],
    ['Ref No: SYN-0003', 'SYN-0003'],
    ['Rujukan: SYN-0004', 'SYN-0004'],
    ['Ref No. SYN 0005  ', 'SYN 0005']
  ])('reads the reference in %s', (text, ref) => {
    expect(readSlip(`DEPOSIT SLIP\n${text}\nAmount: RM 1.00`).reference).toBe(ref)
  })

  it('no reference gives null, and the reference stops at the end of its line', () => {
    expect(readSlip('Amount: RM 1.00').reference).toBeNull()
    expect(readSlip('Ref: SYN-9\nAmount: RM 1.00').reference).toBe('SYN-9')
  })

  it('never throws and always gives all three fields', () => {
    for (const text of ['', '\u0000\u0000', 'RM', 'RM ,,,', 'Ref:', 'x'.repeat(100_000)]) {
      const r = readSlip(text)
      expect(Object.keys(r).sort()).toEqual(['amountSen', 'date', 'reference'])
    }
  })
})
