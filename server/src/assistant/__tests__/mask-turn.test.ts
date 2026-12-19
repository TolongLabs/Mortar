import { describe, expect, test } from 'bun:test'
import type { Booking } from '@mortar/core'
import { createTurnMask } from '../mask-turn'

const BOOKING = {
  buyer: { name: 'Raymond Tan Wei Hong', ic: '000000-00-9001', phone: '+60 00-000 9001' },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling'
} as Booking

describe('createTurnMask', () => {
  test('one person is one token across calls, and comes back as the real value', () => {
    const m = createTurnMask()
    m.learnBooking(BOOKING, [], [])
    const first = m.mask('Buyer Raymond Tan Wei Hong, IC 000000-00-9001.')
    const second = m.mask('Later: Nurul Aina asked about Raymond Tan Wei Hong.')
    expect(first + second).not.toMatch(/Raymond|9001|Nurul/)
    const token = /\[NAME_\d+\]/.exec(first)![0]
    expect(second).toContain(token)
    expect(m.unmask(`${token} owes a payslip`)).toBe('Raymond Tan Wei Hong owes a payslip')
  })

  test('long text is not cut, amounts and project names stay readable', () => {
    const m = createTurnMask(['Aster Heights'])
    m.learnBooking(BOOKING, [], [])
    const line = 'Aster Heights A-12-03 price RM 550,000 for Raymond Tan Wei Hong\n'
    const out = m.mask(line.repeat(200))
    expect(out.split('\n')).toHaveLength(200)
    expect(out).toContain('Aster Heights A-12-03 price RM 550,000')
    expect(out).not.toContain('Raymond')
  })

  test('a token the request never issued is left as written', () => {
    expect(createTurnMask().unmask('[NAME_7] and [IC_1]')).toBe('[NAME_7] and [IC_1]')
  })
})
