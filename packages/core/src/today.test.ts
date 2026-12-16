import { describe, expect, it } from 'vitest'
import { REFERENCE_DATE, simNow, todayInMalaysia } from './index'

describe('todayInMalaysia', () => {
  it('moves to the next day once it is past midnight in Malaysia', () => {
    expect(todayInMalaysia(new Date('2026-12-15T23:30:00Z'))).toBe('2026-12-16')
    expect(todayInMalaysia(new Date('2026-12-16T00:30:00+08:00'))).toBe('2026-12-16')
  })

  it('stays on the same day just before midnight in Malaysia', () => {
    expect(todayInMalaysia(new Date('2026-12-15T15:59:59Z'))).toBe('2026-12-15')
    expect(todayInMalaysia(new Date('2026-12-15T10:00:00+08:00'))).toBe('2026-12-15')
  })

  it('crosses month and year ends', () => {
    expect(todayInMalaysia(new Date('2026-12-31T16:00:00Z'))).toBe('2027-01-01')
    expect(todayInMalaysia(new Date('2026-02-28T16:00:00Z'))).toBe('2026-03-01')
  })

  it('defaults to the real clock and agrees with simNow for the same instant', () => {
    const today = todayInMalaysia()
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const clock = new Date('2026-12-15T10:00:00+08:00')
    expect(simNow(todayInMalaysia(clock), clock)).toBe('2026-12-15T10:00:00+08:00')
  })

  it('leaves REFERENCE_DATE as the fixtures day', () => {
    expect(REFERENCE_DATE).toBe('2026-09-18')
  })
})
