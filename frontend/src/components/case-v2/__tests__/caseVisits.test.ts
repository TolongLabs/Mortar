import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isNew, lastLook, markLooked } from '../caseVisits'

const NOW = '2026-12-26T10:00:00+08:00'

describe('caseVisits', () => {
  beforeEach(() => localStorage.clear())
  it('lights only the last day on a first look', () => {
    const since = lastLook('loan', 'BK-1', NOW)
    expect(isNew('2026-12-26T01:31:00+08:00', since)).toBe(true)
    expect(isNew('2026-12-12T14:30:00+08:00', since)).toBe(false)
  })
  it('is plain on the next visit, for that person and that booking only', () => {
    markLooked('loan', 'BK-1', NOW)
    const email = '2026-12-26T01:31:00+08:00'
    expect(isNew(email, lastLook('loan', 'BK-1', NOW))).toBe(false)
    expect(isNew(email, lastLook('sales', 'BK-1', NOW))).toBe(true)
    expect(isNew(email, lastLook('loan', 'BK-2', NOW))).toBe(true)
  })
  it('never moves the mark back, and compares across time zones', () => {
    markLooked('loan', 'BK-1', NOW)
    markLooked('loan', 'BK-1', '2026-12-26T01:00:00Z')
    expect(lastLook('loan', 'BK-1', NOW)).toBe(NOW)
  })
  it('survives blocked or broken storage', () => {
    localStorage.setItem('mortar.caseVisits.loan', 'not json')
    expect(isNew(NOW, lastLook('loan', 'BK-1', NOW))).toBe(true)
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => markLooked('loan', 'BK-1', NOW)).not.toThrow()
    set.mockRestore()
  })
})
