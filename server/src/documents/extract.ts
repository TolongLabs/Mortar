import { extractText as pdfText, getDocumentProxy, renderPageAsImage } from 'unpdf'
import { createWorker } from 'tesseract.js'
import mammoth from 'mammoth'

export type ExtractMethod = 'pdf-text' | 'ocr' | 'docx' | 'text'

export const MAX_OCR_PAGES = 10
export const EXTRACT_TIMEOUT_MS = 60_000
const MAX_OCR_JOBS = 2
// A PDF page with fewer characters than this is treated as a scan.
const SCANNED_PAGE_CHARS = 20
// Local eng+msa tessdata_fast; never fetched at runtime.
const TESSDATA = new URL('../../tessdata', import.meta.url).pathname

// A DOCX is a zip; refuse one that would unpack past this before mammoth inflates it (zip bomb).
const DOCX_MAX_UNCOMPRESSED = 50 * 1024 * 1024

const tooSlow = () => new Error('Reading the file took too long.')

/** Rejects once `deadline` passes; the work itself cannot be cancelled, only given up on. */
function withDeadline<T>(work: Promise<T>, deadline: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(tooSlow()), Math.max(deadline - Date.now(), 0))
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/** Sum of the uncompressed sizes the zip's central directory claims; throws when it is not a zip. */
function zipUncompressedSize(bytes: Uint8Array): number {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('This file is not a readable Word document.')
  let at = v.getUint32(eocd + 16, true)
  let total = 0
  for (let n = v.getUint16(eocd + 10, true); n > 0; n--) {
    if (at + 46 > bytes.length || v.getUint32(at, true) !== 0x02014b50) {
      throw new Error('This file is not a readable Word document.')
    }
    total += v.getUint32(at + 24, true)
    at += 46 + v.getUint16(at + 28, true) + v.getUint16(at + 30, true) + v.getUint16(at + 32, true)
  }
  return total
}

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

let running = 0
const waiting: Array<() => void> = []
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_OCR_JOBS) await new Promise<void>((r) => waiting.push(r))
  running++
  try {
    return await fn()
  } finally {
    running--
    waiting.shift()?.()
  }
}

// Runs OCR on the images in order, inside the shared 2-job queue; the deadline
// covers queue wait too and kills the worker when it passes.
async function ocr(images: Uint8Array[], deadline: number): Promise<string> {
  const left = () => deadline - Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined
  let timedOut = false
  const expired = new Promise<never>((_, rej) => {
    timer = setTimeout(
      () => {
        timedOut = true
        void worker?.terminate().catch(() => {})
        rej(tooSlow())
      },
      Math.max(left(), 0)
    )
  })
  const job = slot(async () => {
    if (timedOut) throw tooSlow()
    // tesseract.js throws unreadable-image errors uncaught from its message handler unless an errorHandler is set.
    let failImage: (e: unknown) => void = () => {}
    // A worker that finishes starting after the deadline would never be reached by the cleanup below: stop it here.
    const start = async () => {
      const w = await createWorker(['eng', 'msa'], 1, {
        langPath: TESSDATA,
        gzip: false,
        cachePath: '/tmp/mortar-tess',
        errorHandler: (e) => failImage(e)
      })
      if (timedOut) {
        await w.terminate().catch(() => {})
        throw tooSlow()
      }
      worker = w
      return w
    }
    let current = await start()
    const parts: string[] = []
    for (const img of images) {
      const failed = new Promise<never>((_, rej) => (failImage = rej))
      failed.catch(() => {}) // a late errorHandler call after a good page must not be an unhandled rejection
      try {
        parts.push((await Promise.race([current.recognize(Buffer.from(img)), failed])).data.text)
      } catch {
        // Unreadable image: count as no text ("could not read"); the worker may be broken, so replace it.
        if (timedOut) throw tooSlow()
        await current.terminate().catch(() => {})
        current = await start()
      }
    }
    return parts.join('\n')
  })
  try {
    return await Promise.race([job, expired])
  } finally {
    clearTimeout(timer)
    void worker?.terminate().catch(() => {})
    job.catch(() => {})
  }
}

async function fromPdf(bytes: Uint8Array, deadline: number) {
  const pdf = await getDocumentProxy(new Uint8Array(bytes))
  try {
    return await readPdf(pdf, deadline)
  } finally {
    await pdf.loadingTask.destroy().catch(() => {})
  }
}

async function readPdf(pdf: Awaited<ReturnType<typeof getDocumentProxy>>, deadline: number) {
  const { text: pages } = await pdfText(pdf, { mergePages: false })
  const scanned = pages.map((t, i) => (t.trim().length < SCANNED_PAGE_CHARS ? i + 1 : 0)).filter(Boolean)
  if (scanned.length === 0) return { text: pages.join('\n'), method: 'pdf-text' as const }
  const images: Uint8Array[] = []
  for (const n of scanned.slice(0, MAX_OCR_PAGES)) {
    images.push(
      (await renderPageAsImage(pdf, n, { canvasImport: () => import('@napi-rs/canvas'), scale: 2 })) as Uint8Array
    )
  }
  const ocrText = await ocr(images, deadline)
  const typed = pages.filter((t) => t.trim().length >= SCANNED_PAGE_CHARS).join('\n')
  return {
    text: [typed, ocrText].filter(Boolean).join('\n'),
    method: scanned.length === pages.length ? ('ocr' as const) : ('pdf-text' as const)
  }
}

/** Rejects with an Error carrying a plain message when the file cannot be read (callers treat it as "could not read"). */
export async function extractText(bytes: Uint8Array, mime: string): Promise<{ text: string; method: ExtractMethod }> {
  const deadline = Date.now() + EXTRACT_TIMEOUT_MS
  if (mime === 'application/pdf') return withDeadline(fromPdf(bytes, deadline), deadline)
  if (mime === 'image/jpeg' || mime === 'image/png') return { text: await ocr([bytes], deadline), method: 'ocr' }
  if (mime === DOCX_MIME) {
    if (zipUncompressedSize(bytes) > DOCX_MAX_UNCOMPRESSED) throw new Error('This Word document is too large to read.')
    const { value } = await withDeadline(mammoth.extractRawText({ buffer: Buffer.from(bytes) }), deadline)
    return { text: value, method: 'docx' }
  }
  if (mime === 'text/plain') return { text: new TextDecoder().decode(bytes), method: 'text' }
  throw new Error('This file type cannot be read.')
}
