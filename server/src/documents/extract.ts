import { extractText as pdfText, getDocumentProxy, renderPageAsImage } from 'unpdf'
import { createWorker } from 'tesseract.js'
import mammoth from 'mammoth'

export type ExtractMethod = 'pdf-text' | 'ocr' | 'docx'

export const MAX_OCR_PAGES = 10
export const EXTRACT_TIMEOUT_MS = 60_000
const MAX_OCR_JOBS = 2
// A PDF page with fewer characters than this is treated as a scan.
const SCANNED_PAGE_CHARS = 20
// Local eng+msa tessdata_fast; never fetched at runtime.
const TESSDATA = new URL('../../tessdata', import.meta.url).pathname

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
        void worker?.terminate()
        rej(new Error('Reading the file took too long.'))
      },
      Math.max(left(), 0)
    )
  })
  const job = slot(async () => {
    if (timedOut) throw new Error('Reading the file took too long.')
    // tesseract.js throws unreadable-image errors uncaught from its message handler unless an errorHandler is set.
    let failImage: (e: unknown) => void = () => {}
    worker = await createWorker(['eng', 'msa'], 1, {
      langPath: TESSDATA,
      gzip: false,
      cachePath: '/tmp/mortar-tess',
      errorHandler: (e) => failImage(e)
    })
    if (timedOut) await worker.terminate()
    const parts: string[] = []
    for (const img of images) {
      const failed = new Promise<never>((_, rej) => (failImage = rej))
      try {
        parts.push((await Promise.race([worker.recognize(Buffer.from(img)), failed])).data.text)
      } catch {
        // Unreadable image: count as no text ("could not read"); the worker may be broken, so replace it.
        if (timedOut) throw new Error('Reading the file took too long.')
        failed.catch(() => {})
        await worker.terminate().catch(() => {})
        worker = await createWorker(['eng', 'msa'], 1, {
          langPath: TESSDATA,
          gzip: false,
          cachePath: '/tmp/mortar-tess',
          errorHandler: (e) => failImage(e)
        })
      }
    }
    return parts.join('\n')
  })
  try {
    return await Promise.race([job, expired])
  } finally {
    clearTimeout(timer)
    void worker?.terminate()
    job.catch(() => {})
  }
}

async function fromPdf(bytes: Uint8Array, deadline: number) {
  const pdf = await getDocumentProxy(new Uint8Array(bytes))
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
  if (mime === 'application/pdf') return fromPdf(bytes, deadline)
  if (mime === 'image/jpeg' || mime === 'image/png') return { text: await ocr([bytes], deadline), method: 'ocr' }
  if (mime === DOCX_MIME) {
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) })
    return { text: value, method: 'docx' }
  }
  throw new Error('This file type cannot be read.')
}
