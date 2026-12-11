/**
 * B6: the synthetic fixture generator (AC-B9). Contract: `scripts/make-document-fixtures.mjs [outDir]`
 * writes every fixture plus `manifest.json` = [{ file, docType, format, ic, name }] into outDir
 * (default `server/src/documents/__tests__/fixtures/`). Deterministic. Made-up data only.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readDocument } from '@mortar/core'
import { extractText } from '../extract'

const ROOT = path.resolve(import.meta.dir, '../../../..')
const SCRIPT = path.join(ROOT, 'scripts/make-document-fixtures.mjs')
const COMMITTED = path.join(import.meta.dir, 'fixtures')

const TYPES = [
  'signed_spa',
  'letter_of_offer',
  'payslip',
  'epf_statement',
  'bank_statement',
  'ic_copy',
  'employment_letter',
  'tax_form',
  'loan_agreement_signed',
  'spa_appointment_letter'
]
const FORMATS = ['typed-pdf', 'scanned-pdf', 'jpg', 'png', 'docx']
const MIMES: Record<string, string> = {
  'typed-pdf': 'application/pdf',
  'scanned-pdf': 'application/pdf',
  jpg: 'image/jpeg',
  png: 'image/png',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
}

interface Entry {
  file: string
  docType: string
  format: string
  ic: string
  name: string
}

const generate = (dir: string) => {
  const p = Bun.spawnSync(['bun', SCRIPT, dir], { cwd: ROOT, stderr: 'pipe', stdout: 'pipe' })
  if (p.exitCode !== 0) throw new Error(`generator failed: ${p.stderr.toString()}`)
  return JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8')) as Entry[]
}
const walk = (dir: string): string[] =>
  readdirSync(dir)
    .filter((f) => f !== 'manifest.json')
    .sort()

describe('the generator', () => {
  const a = mkdtempSync(path.join(tmpdir(), 'b6-a-'))
  const b = mkdtempSync(path.join(tmpdir(), 'b6-b-'))
  const manifest = generate(a)
  generate(b)
  afterAll(() => {
    rmSync(a, { recursive: true, force: true })
    rmSync(b, { recursive: true, force: true })
  })

  test('covers every document type in every format', () => {
    for (const type of TYPES) {
      const formats = new Set(manifest.filter((e) => e.docType === type).map((e) => e.format))
      for (const format of FORMATS) expect(formats.has(format), `${type} in ${format}`).toBe(true)
    }
  })

  test('is deterministic: a second run writes byte-identical files', () => {
    expect(walk(a)).toEqual(walk(b))
    for (const f of walk(a)) {
      expect(readFileSync(path.join(a, f)).equals(readFileSync(path.join(b, f))), f).toBe(true)
    }
  })

  test('the committed fixtures are exactly what the script writes (no hand edits, none stale)', () => {
    expect(walk(COMMITTED)).toEqual(walk(a))
    for (const f of walk(a)) {
      expect(new Uint8Array(readFileSync(path.join(COMMITTED, f))), f).toEqual(
        new Uint8Array(readFileSync(path.join(a, f)))
      )
    }
  })

  test('only made-up identities: obviously fake IC and phone numbers, no other digits that look like either', async () => {
    for (const e of manifest) {
      expect(e.ic).toMatch(/^000000-00-\d{4}$/)
    }
    // OCR is slow: read the text of the typed formats only for this scan.
    for (const e of manifest.filter((e) => e.format === 'typed-pdf' || e.format === 'docx')) {
      const text = (await extractText(new Uint8Array(readFileSync(path.join(a, e.file))), MIMES[e.format]!)).text
      const ics = text.match(/\d{6}[- ]?\d{2}[- ]?\d{4}/g) ?? []
      for (const ic of ics) expect(ic.replace(/[- ]/g, ''), e.file).toMatch(/^00000000\d{4}$/)
      for (const phone of text.match(/\+60[\d -]{8,}/g) ?? []) expect(phone, e.file).toMatch(/^\+60 00-000 \d{4}/)
    }
  })

  test('every file starts with the right magic bytes for its format', () => {
    for (const e of manifest) {
      const head = new Uint8Array(readFileSync(path.join(a, e.file))).slice(0, 4)
      const hex = Array.from(head, (n) => n.toString(16).padStart(2, '0')).join('')
      const expected = {
        'typed-pdf': '25504446',
        'scanned-pdf': '25504446',
        jpg: 'ffd8ffe0|ffd8ffe1|ffd8ffdb|ffd8ffe2',
        png: '89504e47',
        docx: '504b0304'
      }[e.format]!
      expect(hex, e.file).toMatch(new RegExp(`^(${expected})$`))
      expect(statSync(path.join(a, e.file)).size, e.file).toBeLessThan(2 * 1024 * 1024)
    }
  })
})

describe('the fixtures read back correctly through the real pipeline (B2 + B3)', () => {
  const manifest = JSON.parse(readFileSync(path.join(COMMITTED, 'manifest.json'), 'utf8')) as Entry[]

  test.each(manifest.map((e) => [e.file, e] as const))(
    '%s -> its own type and IC',
    async (_f, e) => {
      const bytes = new Uint8Array(readFileSync(path.join(COMMITTED, e.file)))
      const { text } = await extractText(bytes, MIMES[e.format]!)
      const reading = readDocument(text)
      expect(String(reading.docType?.value), `${e.file} text:\n${text.slice(0, 300)}`).toBe(e.docType)
      expect(reading.ics.map((f: { value: string }) => f.value)).toContain(e.ic)
    },
    60_000
  )
})
