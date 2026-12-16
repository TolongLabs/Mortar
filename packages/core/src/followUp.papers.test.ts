import { describe, expect, it } from 'vitest'
import { STORIES, papersRequestDraft, type DocumentKind, type FollowUpLanguage } from './index'

const { booking } = STORIES[0]
const first = booking.buyer.name.trim().split(/\s+/)[0]
const hello = {
  en: `Hi ${first}, I'm following up on unit ${booking.unit} at ${booking.project}.`,
  ms: `Hai ${first}, saya ingin membuat susulan tentang unit ${booking.unit} di ${booking.project}.`
}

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

  it('asks for one last paper in English, with no numbered list', () => {
    expect(draft(['bank_statement'], 'en')).toBe(
      `${hello.en} For your loan, please send this last paper: Bank Statement. A photo or a PDF is fine. Thank you.`
    )
  })

  it('asks for one last paper in Malay with the Malay name, no numbered list', () => {
    expect(draft(['bank_statement'], 'ms')).toBe(
      `${hello.ms} Untuk pinjaman anda, sila hantar dokumen terakhir ini: penyata bank. Gambar atau PDF boleh diterima. Terima kasih.`
    )
  })

  it('asks for two or more papers in one numbered list in English', () => {
    expect(draft(['bank_statement', 'tax_form'], 'en')).toBe(
      `${hello.en} For your loan, please send these 2 papers in one go:\n1. Bank Statement\n2. Tax Form\nA photo or a PDF is fine, in any order. Thank you.`
    )
  })

  it('asks for two or more papers in one numbered list in Malay', () => {
    expect(draft(['bank_statement', 'tax_form', 'ic_copy'], 'ms')).toBe(
      `${hello.ms} Untuk pinjaman anda, sila hantar 3 dokumen ini sekali gus:\n1. penyata bank\n2. borang cukai\n3. salinan kad pengenalan\nGambar atau PDF boleh diterima, dalam apa-apa susunan. Terima kasih.`
    )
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
    expect(textOf(papersRequestDraft(named, ['tax_form'], 'en')).startsWith("Hi Test, I'm following up")).toBe(true)
  })
})
