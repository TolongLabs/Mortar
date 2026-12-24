import { describe, expect, test } from 'bun:test'
import { composeDocument, DOCUMENT_LIMITS } from '../document'
import { createFigureLedger } from '../figures'

const NAMES: Record<string, string> = { '[NAME_1]': 'Tan Mei Ling' }
const mask = { restore: (token: string) => NAMES[token] ?? null }
const NOW = new Date('2026-09-18T02:00:00Z')

const compose = (args: Record<string, unknown>) =>
  composeDocument(args, createFigureLedger(), mask, new Set(['BK-0042']), NOW)

const EMAIL = {
  form: 'email',
  title: 'Chase For BK-0042',
  to: '[NAME_1]',
  subject: 'Your payslip',
  body: 'Dear [NAME_1],\r\n\r\nWe still need your **payslip** by 30 September.'
}

describe('composeDocument', () => {
  test('restores names through the gate and keeps a number no result gave', () => {
    const { block, text } = compose(EMAIL)
    expect(block).toEqual({
      kind: 'document',
      form: 'email',
      title: 'Chase For BK-0042',
      to: 'Tan Mei Ling',
      subject: 'Your payslip',
      body: 'Dear Tan Mei Ling,\n\nWe still need your **payslip** by 30 September.',
      drawnAt: NOW.toISOString()
    })
    expect(text).not.toContain('payslip')
  })

  test('hides a detail the person may not see and leaves an unreached booking unnamed', () => {
    const { block } = compose({ ...EMAIL, body: 'IC [IC_1], see BK-0777 and [NAME_9].' })
    expect(block!.body).toBe('IC hidden, see [unavailable booking] and someone.')
  })

  test('turns empty optional words into null', () => {
    const { block } = compose({ form: 'memo', title: 'Handover', to: '  ', subject: '', body: 'One thing.' })
    expect(block).toMatchObject({ to: null, subject: null })
  })

  test('takes the shapes an answer may take', () => {
    const body = '### Steps\n\n- [ ] Call (if free)\n  1. Twice\n> Note: 2 < 3\n\n| A |\n|---|\n| 1 |'
    expect(compose({ form: 'procedure', title: 'Steps', body }).block!.body).toBe(body)
  })

  test.each([
    ['an unknown form', { form: 'letter' }],
    ['no title', { title: '  ' }],
    ['no body', { body: undefined }],
    ['a title that is not words', { title: 7 }],
    ['a recipient that is not words', { to: ['a'] }],
    ['an email with no subject', { subject: '' }],
    ['a subject on a memo', { form: 'memo' }],
    ['a recipient on a report', { form: 'report', subject: '' }],
    ['a title that is too long', { title: 'a'.repeat(DOCUMENT_LIMITS.title + 1) }],
    ['a recipient that is too long', { to: 'a'.repeat(DOCUMENT_LIMITS.to + 1) }],
    ['a subject that is too long', { subject: 'a'.repeat(DOCUMENT_LIMITS.subject + 1) }],
    ['a body that is too long', { body: 'a'.repeat(DOCUMENT_LIMITS.body + 1) }],
    ['a new line in the title', { title: 'One\nTwo' }],
    ['a control character in the body', { body: 'a\u0007b' }],
    ['a hidden character in the body', { body: 'a\u202eb' }],
    ['a tag', { body: 'a<br>b' }],
    ['a comment', { body: '<!-- a -->' }],
    ['a Markdown link', { body: '[here](/bookings)' }],
    ['a web address', { body: 'See https://example.com' }],
    ['a bare web address', { body: 'See www.example.com' }],
    ['a code fence', { body: '```\nx\n```' }]
  ])('refuses %s and says why', (_name, change) => {
    const { block, text } = compose({ ...EMAIL, ...change })
    expect(block).toBeNull()
    expect(text.length).toBeGreaterThan(20)
  })
})
