/**
 * B2: text extraction (AC-B3). `extractText(bytes, mime)` -> `{ text, method }`, with no paid
 * external service. The OCR case needs the engine the plan chooses (Q3) to be installed;
 * run.sh checks for it first and fails with a plain message, never skips.
 */
import { describe, expect, test } from 'bun:test'
import { extractText } from '../extract'
import { EXE_BYTES, MIME, PNG_1X1, makeDocx, makePdf } from './files'

const LINES = ['LETTER OF OFFER', 'NRIC No.: 000000-00-4701', 'Unit: T-01-01']

describe('typed documents', () => {
  test('typed PDF -> its text, method pdf-text', async () => {
    const r = await extractText(makePdf(LINES), MIME.pdf)
    expect(r.method).toBe('pdf-text')
    for (const l of LINES) expect(r.text).toContain(l.replace(/ +/g, ' '))
  })

  test('DOCX -> paragraph text, method docx', async () => {
    const r = await extractText(makeDocx(LINES), MIME.docx)
    expect(r.method).toBe('docx')
    expect(r.text).toContain('000000-00-4701')
    expect(r.text).toContain('LETTER OF OFFER')
  })

  test('DOCX text with XML characters is decoded, not left as entities', async () => {
    const r = await extractText(makeDocx(['Khor & Associates <Legal>']), MIME.docx)
    expect(r.text).toContain('Khor & Associates <Legal>')
  })
})

describe('scanned documents and photos (OCR)', () => {
  const sample = Bun.file(new URL('./ocr-sample.png', import.meta.url))

  test('a photo of a page with text is read by OCR (method ocr), IC digits intact', async () => {
    const bytes = new Uint8Array(await sample.arrayBuffer())
    const r = await extractText(bytes, MIME.png)
    expect(r.method).toBe('ocr')
    expect(r.text.replace(/\s+/g, '')).toContain('000000-00-4701')
  })

  test('a scanned PDF (page is a picture, no text layer) falls back to OCR', async () => {
    // Picture-only PDF (no text layer), committed so CI needs no image tool.
    const pdf = new Uint8Array(await Bun.file(new URL('./ocr-sample.pdf', import.meta.url)).arrayBuffer())
    const r = await extractText(pdf, MIME.pdf)
    expect(r.method).toBe('ocr')
    expect(r.text.replace(/\s+/g, '')).toContain('000000-00-4701')
  })

  test('OCR reads at most the first 10 pages of a scanned PDF', async () => {
    const pdf = new Uint8Array(await Bun.file(new URL('./ocr-12pages.pdf', import.meta.url)).arrayBuffer())
    const started = Date.now()
    const r = await extractText(pdf, MIME.pdf)
    expect(Date.now() - started).toBeLessThan(65_000)
    expect(r.method).toBe('ocr')
    expect(r.text).toMatch(/PAGE\s*1\b/)
    expect(r.text).toMatch(/PAGE\s*10/)
    expect(r.text).not.toMatch(/PAGE\s*11/)
    expect(r.text).not.toMatch(/PAGE\s*12/)
  }, 90_000)

  test('two scans at once both finish (jobs are queued, not dropped or crashed)', async () => {
    const png = new Uint8Array(await sample.arrayBuffer())
    const results = await Promise.all([1, 2, 3, 4].map(() => extractText(png, MIME.png)))
    for (const r of results) expect(r.text.replace(/\s+/g, '')).toContain('000000-00-4701')
  }, 90_000)

  test('a blank image gives empty text and no error', async () => {
    const r = await extractText(PNG_1X1, MIME.png)
    expect(r.text.trim()).toBe('')
  })
})

describe('bad input never crashes the request', () => {
  test.each([
    ['a truncated PDF', new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<'), MIME.pdf],
    ['not a zip at all', EXE_BYTES, MIME.docx],
    ['an empty buffer', new Uint8Array(0), MIME.pdf]
  ])('%s -> a plain rejection or empty text, not an unhandled crash', async (_n, bytes, type) => {
    const outcome = await extractText(bytes, type).then(
      (r) => ({ ok: true as const, text: r.text }),
      (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) })
    )
    if (outcome.ok) expect(typeof outcome.text).toBe('string')
    else expect(outcome.message.length).toBeGreaterThan(0)
  })

  test('extraction is bounded in time: a many-page PDF finishes within 20 seconds', async () => {
    const started = Date.now()
    const pages = Array.from({ length: 300 }, (_, i) => `PAGE ${i} PAYSLIP`)
    await extractText(makePdf(pages), MIME.pdf).catch(() => {})
    expect(Date.now() - started).toBeLessThan(20_000)
  }, 30_000)
})
