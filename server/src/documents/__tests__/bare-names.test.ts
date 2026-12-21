/** #674: names with no title, label or known value. Measured on the set in bare-names.fixture.ts. */
import { describe, expect, test } from 'bun:test'
import { maskForAi } from '../mask'
import { UNSEEN_LINES } from './bare-names.fixture'
import { measure } from './bare-names.measure'

describe('bare names', () => {
  test('"this is my wife Siti\'s payslip" masks Siti and maps back on the server only', () => {
    const { masked, placeholders } = maskForAi("this is my wife Siti's payslip")
    expect(masked).toBe("this is my wife [NAME_1]'s payslip")
    expect(placeholders['[NAME_1]']).toBe('Siti')
  })

  test('a known name that is also a weekday is still masked alone', () => {
    const known = [{ kind: 'name' as const, value: 'Khamis bin Ahmad' }]
    expect(maskForAi('call Khamis tomorrow', known).masked).not.toContain('Khamis')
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

  test('a multi-word name is masked whole, even when one word is also a bank word', () => {
    const { masked } = maskForAi('can you whatsapp Wong Kar Leong')
    expect(masked).not.toMatch(/Wong|Kar|Leong/)
    expect(maskForAi('loan from Hong Leong Bank').masked).toBe('loan from Hong Leong Bank')
  })

  test('a lowercase name after thanks, ok, hi or salam is masked when a comma or verb follows', () => {
    expect(maskForAi('ok noted, haziq will bring the IC').masked).toBe('ok noted, [NAME_1] will bring the IC')
    expect(maskForAi('thanks yusri, received the payslip').masked).toBe('thanks [NAME_1], received the payslip')
    expect(maskForAi('salam hamdan, boleh hantar dokumen?').masked).toBe('salam [NAME_1], boleh hantar dokumen?')
  })

  test('a capitalised word at the start of a sentence before from, says, will or nak is a name', () => {
    expect(maskForAi('Jasmine from Maybank says the valuation is done').masked).toBe(
      '[NAME_1] from Maybank says the valuation is done'
    )
    expect(maskForAi('Karthikeyan nak ambil unit sebelah').masked).toBe('[NAME_1] nak ambil unit sebelah')
  })

  test('plain chat with the same cue words stays readable', () => {
    for (const t of [
      'ok noted, thanks',
      'ok done, will send tomorrow',
      'thanks guys, received',
      'Payment will be made on Friday',
      'Booking will lapse next week',
      'Message from Maybank received'
    ])
      expect(maskForAi(t).masked).toBe(t)
  })

  test('the main set leaks at most 5% of its names and masks no plain line', () => {
    const r = measure()
    expect(r.total).toBeGreaterThanOrEqual(120)
    expect(r.leaked / r.total).toBeLessThanOrEqual(0.05)
    expect(r.plainMasked).toBe(0)
  })

  test('fresh names the lists were not built from leak at most 20%', () => {
    const r = measure(UNSEEN_LINES)
    expect(r.leaked / r.total).toBeLessThanOrEqual(0.2)
  })
})
