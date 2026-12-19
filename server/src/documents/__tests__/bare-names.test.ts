/** #674: names with no title, label or known value. Measured on the set in bare-names.fixture.ts. */
import { describe, expect, test } from 'bun:test'
import { maskForAi } from '../mask'
import { measure } from './bare-names.measure'

describe('bare names', () => {
  test('"this is my wife Siti\'s payslip" masks Siti and maps back on the server only', () => {
    const { masked, placeholders } = maskForAi("this is my wife Siti's payslip")
    expect(masked).toBe("this is my wife [NAME_1]'s payslip")
    expect(placeholders['[NAME_1]']).toBe('Siti')
  })

  test('a lowercase name after a contact cue is masked', () => {
    expect(maskForAi('pls check with ahmad tomorrow').masked).toBe('pls check with [NAME_1] tomorrow')
  })

  test('a repeated name keeps one placeholder', () => {
    expect(maskForAi('Siti paid. Siti signed.').masked).toBe('[NAME_1] paid. [NAME_1] signed.')
  })

  test('family and contact words alone do not mask plain words', () => {
    for (const t of [
      'my wife is working at a bank, payslip attached',
      'my husband has not signed yet',
      'ask the banker whether the margin is 90%',
      'pls check the stamp duty tomorrow',
      "my wife's payslip is attached",
      'Loan from Maybank, 90% margin, tenure 35 years'
    ])
      expect(maskForAi(t).masked).toBe(t)
  })

  test('banks and months are not turned into names', () => {
    const { placeholders } = maskForAi('Public Bank and CIMB approved, SPA before 30 June, loan from Maybank')
    expect(Object.values(placeholders)).toEqual([])
  })

  test('the 105-line set leaks at most 5% of its names', () => {
    const r = measure()
    expect(r.total).toBeGreaterThanOrEqual(120)
    expect(r.leaked / r.total).toBeLessThanOrEqual(0.05)
  })
})
