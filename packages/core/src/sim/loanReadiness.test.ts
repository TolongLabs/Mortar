import { describe, expect, it } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE, STORIES, generate } from '../index'
import { seededLoanReadiness } from './loanReadiness'

const app = (bookingId: string, n: number, bank: string) => ({
  id: `LA-${bookingId.slice(3)}-${n}`,
  bookingId,
  bank,
  banker: 'Sample Banker'
})

describe('seededLoanReadiness', () => {
  it('answers Bank Loan with the first application bank, and cycles Pre-Approval by booking number', () => {
    const apps = [app('BK-0002', 2, 'Crestline Bank'), app('BK-0002', 1, 'Apex Bank')]
    expect(seededLoanReadiness('BK-0002', apps)).toEqual({
      financing: 'bank_loan',
      bankApplied: 'Apex Bank',
      preApproval: 'no'
    })
    expect(seededLoanReadiness('BK-0003', [app('BK-0003', 1, 'Apex Bank')]).preApproval).toBe('yes')
    expect(seededLoanReadiness('BK-0004', [app('BK-0004', 1, 'Apex Bank')]).preApproval).toBe('not_yet')
  })

  it('leaves one booking in five, and any booking with no application, unanswered', () => {
    expect(seededLoanReadiness('BK-0010', [app('BK-0010', 1, 'Apex Bank')])).toEqual({})
    expect(seededLoanReadiness('BK-0011', [])).toEqual({})
  })

  it('answers BK-9001 with Apex Bank, its story bank', () => {
    const story = STORIES.find((s) => s.booking.id === 'BK-9001')!
    expect(seededLoanReadiness('BK-9001', story.applications)).toEqual({
      financing: 'bank_loan',
      bankApplied: story.applications[0]!.bank,
      preApproval: 'not_yet'
    })
  })

  it('answers every generated booking except one in five', () => {
    const data = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
    const blank = data.bookings.filter((b) => !b.financing)
    expect(blank.map((b) => Number(b.id.slice(3)) % 5)).toEqual(blank.map(() => 0))
    expect(data.bookings.length - blank.length).toBe(112)
    const first = data.applications.find((a) => a.bookingId === 'BK-0001')!
    expect(data.bookings.find((b) => b.id === 'BK-0001')?.bankApplied).toBe(first.bank)
  })
})
