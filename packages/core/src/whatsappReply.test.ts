import { describe, expect, test } from 'vitest'
import { whatsappReply, type WhatsappOutcome } from './whatsappReply'

const base: WhatsappOutcome = {
  files: 0,
  filed: [],
  alreadyOnFile: [],
  held: 0,
  refused: 0,
  needed: [],
  allReceived: false,
  mention: false,
  text: false,
  closed: false
}
const reply = (o: Partial<WhatsappOutcome>) => whatsappReply({ ...base, ...o })

describe('whatsappReply', () => {
  test('one paper filed', () => {
    expect(reply({ files: 1, filed: ['payslip'], needed: ['tax_form'] })).toBe(
      'Got your Payslip. Still needed: Tax Form.'
    )
  })

  test('several filed, every file in the batch', () => {
    expect(reply({ files: 3, filed: ['payslip', 'epf_statement', 'employment_letter'], needed: ['tax_form'] })).toBe(
      'Got all 3: Payslip, EPF Statement, Employment Letter. Still needed: Tax Form.'
    )
  })

  test('several filed with one held does not say all', () => {
    expect(reply({ files: 3, filed: ['payslip', 'tax_form'], held: 1, needed: [] })).toBe(
      'Got 2: Payslip, Tax Form. Our team will check 1 file. Nothing more is needed from you for now.'
    )
  })

  test('already on file', () => {
    expect(reply({ files: 1, alreadyOnFile: ['payslip'], needed: ['tax_form'] })).toBe(
      'I already have your Payslip. Still needed: Tax Form.'
    )
  })

  test('held, plural and singular', () => {
    expect(reply({ files: 1, held: 1, needed: ['tax_form'] })).toBe(
      'Our team will check 1 file. Still needed: Tax Form.'
    )
    expect(reply({ files: 2, held: 2, needed: ['tax_form'] })).toBe(
      'Our team will check 2 files. Still needed: Tax Form.'
    )
  })

  test('a file that is not a PDF, photo or Word file', () => {
    expect(reply({ files: 1, refused: 1, needed: ['tax_form'] })).toBe(
      "I can't open 1 file. Please send a PDF or a photo. Still needed: Tax Form."
    )
  })

  test('none needed after the last paper', () => {
    expect(reply({ files: 1, filed: ['tax_form'], allReceived: true })).toBe(
      'Got your Tax Form. That is all 6 papers. Our loan team takes it from here.'
    )
  })

  test('none needed but one is held', () => {
    expect(reply({ files: 1, held: 1 })).toBe('Our team will check 1 file. Nothing more is needed from you for now.')
  })

  test('a mention asking for anything but papers', () => {
    expect(reply({ mention: true, text: true })).toBe("I can only help with this booking's papers.")
  })

  test('a mention with no file gives the still needed sentence or the all 6 sentence', () => {
    expect(reply({ mention: true, needed: ['payslip', 'tax_form'] })).toBe('Still needed: Payslip, Tax Form.')
    expect(reply({ mention: true, allReceived: true })).toBe('That is all 6 papers. Our loan team takes it from here.')
  })

  test('text with no mention is silent', () => {
    expect(reply({ text: true, needed: ['payslip'] })).toBeNull()
  })

  test('a closed booking is silent', () => {
    expect(reply({ files: 1, filed: ['payslip'], mention: true, closed: true })).toBeNull()
  })

  test('a file with a question and a mention answers both', () => {
    expect(reply({ files: 1, filed: ['payslip'], needed: [], allReceived: true, mention: true, text: true })).toBe(
      "Got your Payslip. That is all 6 papers. Our loan team takes it from here. I can only help with this booking's papers."
    )
  })
})
