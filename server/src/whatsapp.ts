import { timingSafeEqual } from 'node:crypto'
import { DEMO_PROFILES, DOCUMENT_LABELS, USUAL_PAPERS, isClosed, usualPapers, whatsappReply } from '@mortar/core'
import type { Booking, CaseSummary, DocumentKind } from '@mortar/core'
import type { Database } from '../db/index'
import { DUPLICATE_UPDATE } from './documents/pipeline'
import { MIME, safeFileName, sniff, type documentIntake } from './documents/routes'
import type { MessageInput } from './intake'
import { digestMcpToken as digest } from './mcp'
import { error, isIsoDateTime, isString, json } from './util'

const MAX_FILE = 5 * 1024 * 1024
const MAX_REQUEST = 15 * 1024 * 1024
/** Room for the multipart framing around 15 MiB of files when checking Content-Length. */
const FRAMING = 64 * 1024
const MAX_FILES = 6
const MAX_MESSAGES = 20
const PER_MINUTE = 60
const REMEMBER_MS = 5 * 60 * 1000
const ID = /^[a-f0-9]{64}$/
const BOOKING = /^[\w-]{1,40}$/
const MIN_KEY = 32

type Message = { id: string; role: 'buyer' | 'agent'; sentAt: string; file?: string; text?: string; mention: boolean }
type Answer = {
  reply: string | null
  facts: { filed: string[]; alreadyOnFile: string[]; held: number; refused: number; needed: string[] }
}

const label = (kinds: DocumentKind[]) => kinds.map((k) => DOCUMENT_LABELS[k])
const isPaper = (v: unknown): v is DocumentKind => USUAL_PAPERS.includes(v as DocumentKind)

export interface WhatsappDeps {
  db: Database
  now: () => Date
  /** The store-and-read step the upload route shares. */
  intake: ReturnType<typeof documentIntake>['intake']
  summaryFor(bookingId: string): Promise<CaseSummary | null>
  record: (booking: Booking, input: MessageInput, deliveryId: string) => Promise<Response>
  maxBody: number
  key?: string
  /** Comma-separated booking IDs the route may touch. */
  bookings?: string
}

/**
 * `POST /api/intake/whatsapp`: one linked group's papers and messages, filed by the rules an upload follows.
 * On only with a key of 32 characters or more. It answers with facts and a ready sentence, never a name, an IC,
 * an amount, a file name or why a file was held. A key, a message or a file name never reaches a log or an error.
 */
export function createWhatsappIntake(deps: WhatsappDeps) {
  const { db, now, intake, summaryFor, record, maxBody } = deps
  const store = db.intake
  const key = deps.key?.trim()
  const keyDigest = store && key && key.length >= MIN_KEY ? digest(key) : null
  const allowed = new Set((deps.bookings ?? '').split(',').map((b) => b.trim()))
  const answers = new Map<string, { at: number; answer: Answer }>()
  const pending = new Map<string, Promise<Answer>>()
  let until = 0
  let count = 0

  const empty = (reply: string | null = null, needed: string[] = []): Answer => ({
    reply,
    facts: { filed: [], alreadyOnFile: [], held: 0, refused: 0, needed }
  })

  /** Reads the batch's messages, or says what is wrong with them. */
  function parse(raw: unknown, parts: Map<string, File>): Message[] | 400 | 413 {
    if (!Array.isArray(raw) || raw.length === 0) return 400
    if (raw.length > MAX_MESSAGES) return 413
    const seen = new Set<string>()
    const used = new Set<string>()
    const messages: Message[] = []
    for (const m of raw as Record<string, unknown>[]) {
      if (!m || typeof m !== 'object' || !isString(m.id) || !ID.test(m.id) || seen.has(m.id)) return 400
      if (m.role !== 'buyer' && m.role !== 'agent') return 400
      if (!isIsoDateTime(m.sentAt)) return 400
      if (m.mention !== undefined && typeof m.mention !== 'boolean') return 400
      if (m.file !== undefined && (!isString(m.file) || !parts.has(m.file) || used.has(m.file))) return 400
      if (m.text !== undefined && !isString(m.text)) return 400
      seen.add(m.id)
      if (m.file !== undefined) used.add(m.file as string)
      messages.push({
        id: m.id,
        role: m.role,
        sentAt: m.sentAt,
        file: m.file as string | undefined,
        text: m.text as string | undefined,
        mention: m.mention === true
      })
    }
    return messages
  }

  async function receive(req: Request): Promise<Response> {
    if (!store || !keyDigest) return error(404, 'not found')
    const bearer = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') ?? '')
    if (!bearer || !timingSafeEqual(digest(bearer[1]), keyDigest)) return error(401, 'invalid credentials')
    const time = now().getTime()
    if (time >= until) {
      until = time + 60_000
      count = 0
    }
    if (++count > PER_MINUTE) return error(429, 'too many requests')
    const length = Number(req.headers.get('content-length'))
    if (Number.isFinite(length) && length > MAX_REQUEST + FRAMING) return error(413, 'request too large')
    if (!(req.headers.get('content-type') ?? '').startsWith('multipart/form-data')) return error(400, 'bad request')
    let form: Awaited<ReturnType<Request['formData']>>
    try {
      form = await req.formData()
    } catch {
      return error(400, 'bad request')
    }
    const payload = form.get('payload')
    let data: Record<string, unknown> | null = null
    try {
      const parsed: unknown = typeof payload === 'string' ? JSON.parse(payload) : null
      data = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
    } catch {
      data = null
    }
    if (!data || !isString(data.bookingId) || !BOOKING.test(data.bookingId)) return error(400, 'bad request')
    if (!allowed.has(data.bookingId)) return error(404, 'not found')
    const parts = new Map<string, File>()
    let total = 0
    for (const [name, value] of form.entries()) {
      if (typeof value === 'string') {
        total += Buffer.byteLength(value)
        continue
      }
      if (parts.size >= MAX_FILES) return error(400, 'bad request')
      if (value.size > MAX_FILE) return error(413, 'request too large')
      total += value.size
      parts.set(name, value)
    }
    if (total > MAX_REQUEST) return error(413, 'request too large')
    const messages = parse(data.messages, parts)
    if (typeof messages === 'number') return error(messages, messages === 413 ? 'request too large' : 'bad request')

    const booking = await db.getBooking(data.bookingId)
    // The sales owner's profile decides who may open what the route stores.
    const owner = booking && DEMO_PROFILES.find((p) => p.persona === 'sales-admin' && p.name === booking.salesOwner)
    if (!booking || !owner) return error(404, 'not found')
    const summary = await summaryFor(booking.id)
    if (!summary) return error(404, 'not found')
    if (isClosed(summary) || summary.spaSigned || summary.buyerWithdrew) return json(empty())

    for (const [id, saved] of answers) if (time - saved.at > REMEMBER_MS) answers.delete(id)
    // One booking's batch: the same message IDs sent for another booking are a different batch.
    const batch = digest(
      `${booking.id}:${messages
        .map((m) => m.id)
        .sort()
        .join(',')}`
    ).toString('hex')
    // A retry that arrives while its batch is still being read waits for the same answer.
    const running = pending.get(batch)
    if (running) return json(await running)
    const work = (async (): Promise<Answer> => {
      const fresh: Message[] = []
      for (const m of messages) if (!(await store.delivered(`wa:${m.id}`))) fresh.push(m)
      if (fresh.length === 0) return answers.get(batch)?.answer ?? empty()

      const filed: DocumentKind[] = []
      const onFile: DocumentKind[] = []
      const heldKinds: DocumentKind[] = []
      let files = 0
      let held = 0
      let refused = 0
      /** Keeps the buyer's words under `deliveryId`; a text Mortar refuses is claimed so a retry does not repeat it. */
      const keepText = async (m: Message, deliveryId: string) => {
        const saved = await record(
          booking,
          {
            senderName: booking.buyer.name,
            senderRole: 'buyer',
            body: m.text!.slice(0, maxBody),
            sentAt: m.sentAt,
            channel: 'whatsapp'
          },
          deliveryId
        )
        if (saved.status >= 500) throw new Error('message not stored')
        if (saved.status >= 400) await store.claim(deliveryId)
      }
      for (const m of fresh) {
        const id = `wa:${m.id}`
        if (m.file !== undefined) {
          // The file is stored first and claimed after, so a crash between the two reads it again as already on
          // file on the retry, and never loses it.
          const bytes = new Uint8Array(await parts.get(m.file)!.arrayBuffer())
          const kind = sniff(bytes)
          files++
          if (!kind) refused++
          else {
            const name = safeFileName(parts.get(m.file)!.name)
            const taken = await intake(bytes, MIME[kind], name, owner, {
              uploadedBy:
                m.role === 'buyer' ? `${booking.buyer.name} through WhatsApp` : 'Sales agent through WhatsApp',
              bookingId: booking.id,
              offerRow: false,
              whatsapp: true
            })
            const type = (await db.getDocument(taken.document.id))?.docType
            const paper = isPaper(type) ? type : null
            const { outcome, reasons } = taken.result
            if (outcome === 'auto' && !taken.existing && paper) filed.push(paper)
            else if (paper && ((taken.existing && outcome === 'auto') || reasons.includes(DUPLICATE_UPDATE)))
              onFile.push(paper)
            else {
              held++
              // A paper matched to this booking that waits for a check is not asked for again; a stranger's is.
              if (paper && (outcome === 'proposal' || outcome === 'waiting')) heldKinds.push(paper)
            }
          }
          // A caption is the buyer's words too.
          if (m.role === 'buyer' && m.text?.trim()) await keepText(m, `${id}:text`)
          await store.claim(id)
        } else if (m.role === 'buyer' && m.text?.trim()) await keepText(m, id)
        else await store.claim(id)
      }

      const fresher = (await summaryFor(booking.id)) ?? summary
      const events = await db.eventsForBooking(booking.id)
      const papers = usualPapers(booking, fresher, events)
      // A paper waiting for a person's check is not asked for again.
      const waiting = new Set<DocumentKind>(heldKinds)
      for (const e of events)
        // Only a filed paper counts; a reading of chat text never decides what is still needed.
        if (e.kind === 'documents_received' && e.status === 'provisional' && e.source === 'document' && e.document)
          waiting.add(e.document)
      const needed = papers.filter((p) => p.state === 'needed' && !waiting.has(p.document)).map((p) => p.document)
      const reply = whatsappReply({
        files,
        filed,
        alreadyOnFile: onFile,
        held,
        refused,
        needed,
        allReceived: papers.length === USUAL_PAPERS.length && papers.every((p) => p.state !== 'needed'),
        mention: fresh.some((m) => m.mention),
        text: fresh.some((m) => m.role === 'buyer' && Boolean(m.text?.trim())),
        closed: false
      })
      const answer: Answer = {
        reply,
        facts: { filed: label(filed), alreadyOnFile: label(onFile), held, refused, needed: label(needed) }
      }
      answers.set(batch, { at: time, answer })
      return answer
    })()
    pending.set(batch, work)
    try {
      return json(await work)
    } finally {
      pending.delete(batch)
    }
  }

  return {
    enabled: Boolean(keyDigest),
    receive: (req: Request) =>
      receive(req).catch(() => {
        console.error('whatsapp intake: request failed')
        return error(500, 'internal error')
      })
  }
}
