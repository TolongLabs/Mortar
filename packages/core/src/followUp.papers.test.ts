import { describe, expect, it } from 'vitest'
import { STORIES, papersRequestDraft, type DocumentKind, type FollowUpLanguage } from './index'

const { booking } = STORIES[0]
const first = booking.buyer.name.trim().split(/\s+/)[0]
/** The message names the buyer by first name, the unit and the project, whatever its wording. */
const greets = (text: string) => [first, booking.unit, booking.project].every((part) => text.includes(part))

// The draft is the existing Draft shape, as followUpDraft returns: the buyer and the text.
function textOf(draft: unknown): string {
  expect(draft).toEqual({ to: 'buyer', text: expect.any(String) })
  return (draft as { text: string }).text
}
const draft = (documents: DocumentKind[], language: FollowUpLanguage) =>
  textOf(papersRequestDraft(booking, documents, language))

describe('papersRequestDraft', () => {
  it.each(['en', 'ms'] as const)('returns null when no paper is missing (%s)', (language) => {
    expect(papersRequestDraft(booking, [], language)).toBeNull()
  })

  it.each(['en', 'ms'] as const)('asks for one last paper in a sentence, with no numbered list (%s)', (language) => {
    const text = draft(['bank_statement'], language)
    expect(greets(text)).toBe(true)
    expect(text).toContain(language === 'en' ? ': Bank Statement.' : ': penyata bank.')
    expect(text).toContain(language === 'en' ? 'last' : 'terakhir')
    expect(text).not.toMatch(/\n|1\./)
  })

  it('asks for two or more papers in one numbered list, one line each', () => {
    const english = draft(['bank_statement', 'tax_form'], 'en').split('\n')
    expect(greets(english[0]!)).toBe(true)
    expect(english[0]).toContain('2 papers')
    expect(english.slice(1, 3)).toEqual(['1. Bank Statement', '2. Tax Form'])
    expect(english).toHaveLength(4)
    const malay = draft(['bank_statement', 'tax_form', 'ic_copy'], 'ms').split('\n')
    expect(greets(malay[0]!)).toBe(true)
    expect(malay[0]).toContain('3 dokumen')
    expect(malay.slice(1, 4)).toEqual(['1. penyata bank', '2. borang cukai', '3. salinan kad pengenalan'])
  })

  it('names every kind in both languages (covers the six Malay names)', () => {
    const all: DocumentKind[] = [
      'payslip',
      'epf_statement',
      'bank_statement',
      'ic_copy',
      'employment_letter',
      'tax_form'
    ]
    const en = ['Payslip', 'EPF Statement', 'Bank Statement', 'IC Copy', 'Employment Letter', 'Tax Form']
    const ms = [
      'slip gaji',
      'penyata KWSP',
      'penyata bank',
      'salinan kad pengenalan',
      'surat pengesahan pekerjaan',
      'borang cukai'
    ]
    all.forEach((kind, i) => {
      expect(draft([kind], 'en')).toContain(`: ${en[i]}.`)
      expect(draft([kind], 'ms')).toContain(`: ${ms[i]}.`)
    })
  })

  it('keeps the order it is given', () => {
    const text = draft(['tax_form', 'payslip'], 'en')
    expect(text.indexOf('1. Tax Form')).toBeGreaterThan(-1)
    expect(text.indexOf('2. Payslip')).toBeGreaterThan(text.indexOf('1. Tax Form'))
  })

  it('uses only the first name, whatever the full name', () => {
    const named = { ...booking, buyer: { ...booking.buyer, name: '  Test Buyer Full Name ' } }
    const text = textOf(papersRequestDraft(named, ['tax_form'], 'en'))
    expect(text).toContain('Test')
    expect(text).not.toMatch(/Buyer|Full|Name/)
  })
})
