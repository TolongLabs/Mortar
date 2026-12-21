/**
 * `/api/documents`: upload, file download, undo, manual link and dismiss, plus
 * the booking's document list. Who may see a document is never decided here by
 * a new rule: a linked document follows `canAccess` on its booking (the same
 * check every booking route uses, evaluated at request time); an unlinked one
 * is for its uploader and Managers only. Anyone else gets the same 404 as for an
 * unknown id.
 */
import { signedSpaProblem, simNow, summarizeCases, todayInMalaysia } from '@mortar/core'
import type {
  CaseData,
  Booking,
  CaseEvent,
  CaseSummary,
  DocumentKind,
  EventKind,
  IsoDate,
  IsoDateTime,
  StaffProfile,
  Track
} from '@mortar/core'
import { isoDateTime } from '../../db/mappers'
import { DocumentStateError, isPastKeeping, type StoredDocument } from '../../db/documents'
import type { Database } from '../../db/index'
import { readWaitingPapers } from './waiting'
import { body, error, isIsoDate, isOneOf, isString, json, newId, tooLong } from '../util'

/** What the pipeline tells the person who uploaded (contract B, `result`). */
export interface UploadResult {
  /** `waiting`: the booking is clear, the step before this paper is not recorded yet, so the file is kept for it. */
  outcome: 'auto' | 'proposal' | 'linked' | 'waiting' | 'no_match'
  bookingId: string | null
  eventId: string | null
  undoUntil: string | null
  message: string
  reasons: string[]
}

export interface PipelineInput {
  doc: StoredDocument
  bytes: Uint8Array
  mime: string
  profile: StaffProfile
  now: Date
  /** True when the paper was kept from an earlier upload: a person must check it. */
  kept?: boolean
  /** Whether a filed letter of offer also writes an offer row for the flow page. Default true; the email route writes its own. */
  offerRow?: boolean
  /** Only this booking may match: a file with any other buyer's IC matches nothing. */
  bookingId?: string
  /** True for a paper that came by WhatsApp: only the six usual papers may record themselves. */
  whatsapp?: boolean
}
export type Pipeline = (input: PipelineInput) => Promise<UploadResult>

export type CanUndo = (args: {
  event: CaseEvent
  laterEvents: CaseEvent[]
  autoAppliedAt: string
  now: Date
  actor: { name: string; persona: StaffProfile['persona'] }
  uploadedBy: string
}) => { ok: true } | { ok: false; reason: string }

/** The staff-update rules the manual link shares with `POST /api/events` (kept in app.ts). */
export interface StaffRules {
  eventKinds: readonly EventKind[]
  documentKinds: readonly DocumentKind[]
  needsApplication: ReadonlySet<EventKind>
  maxName: number
  caseRuleProblem(summary: CaseSummary, kind: EventKind, applicationId: string | null): string | null
  occurredOnProblem(occurredOn: IsoDate, booking: Booking): string | null
  occurredAtFor(occurredOn: IsoDate | null, now: IsoDateTime, onRecord: CaseEvent[]): IsoDateTime
}

export interface DocumentRouteDeps {
  db: Database
  now: () => Date
  canAccess(booking: Booking, profile: StaffProfile): Promise<boolean>
  summaryFor(bookingId: string): Promise<CaseSummary | null>
  pipeline: Pipeline
  canUndo: CanUndo
  rules: StaffRules
}

type Handler = (ctx: {
  req: Request
  url: URL
  params: Record<string, string>
  profile: StaffProfile
}) => Promise<Response>

/** 15 MiB, the file itself. */
export const MAX_FILE_BYTES = 15 * 1024 * 1024
/** Room for the multipart framing around a 15 MiB file when checking Content-Length. */
const FRAMING_BYTES = 64 * 1024
const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000
/** A pasted message longer than this is refused. */
export const MAX_TEXT_CHARS = 20_000
const TEXT_TOO_LONG = 'That message is too long. Paste 20,000 characters or fewer.'
const REFUSED_TYPE = 'Upload a JPG, PNG, PDF or Word file.'

type Sniffed = 'pdf' | 'jpeg' | 'png' | 'docx'
export const MIME: Record<Sniffed, string> = {
  pdf: 'application/pdf',
  jpeg: 'image/jpeg',
  png: 'image/png',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
}
const EXTENSIONS: Record<Sniffed, string[]> = {
  pdf: ['pdf'],
  jpeg: ['jpg', 'jpeg'],
  png: ['png'],
  docx: ['docx']
}
const INLINE: ReadonlySet<Sniffed> = new Set(['pdf', 'jpeg', 'png'])
const KIND_OF_MIME = Object.fromEntries(Object.entries(MIME).map(([k, v]) => [v, k])) as Record<string, Sniffed>

/** The kind of file, read from its first bytes: never from the name or the browser's content type. */
export function sniff(b: Uint8Array): Sniffed | null {
  const at = (sig: number[]) => sig.every((v, i) => b[i] === v)
  if (at([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'
  if (at([0xff, 0xd8, 0xff])) return 'jpeg'
  if (at([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png'
  if (at([0x50, 0x4b, 3, 4]) && zipHasEntry(b, 'word/document.xml')) return 'docx'
  return null
}

/** Whether the zip's central directory lists `name` (a Word file holds `word/document.xml`). */
function zipHasEntry(b: Uint8Array, name: string): boolean {
  if (b.length < 22) return false
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let eocd = -1
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) return false
  const count = view.getUint16(eocd + 10, true)
  let p = view.getUint32(eocd + 16, true)
  const wanted = new TextEncoder().encode(name)
  for (let n = 0; n < count && n < 10_000; n++) {
    if (p + 46 > b.length || view.getUint32(p, true) !== 0x02014b50) return false
    const nameLen = view.getUint16(p + 28, true)
    const extraLen = view.getUint16(p + 30, true)
    const commentLen = view.getUint16(p + 32, true)
    if (p + 46 + nameLen > b.length) return false
    if (nameLen === wanted.length && wanted.every((v, i) => b[p + 46 + i] === v)) return true
    p += 46 + nameLen + extraLen + commentLen
  }
  return false
}

/** A file name safe to store and to put in a header: no path, no control characters, no quotes. */
export function safeFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? ''
  const clean = [...base]
    .filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127 && c !== '"')
    .join('')
    .replace(/^\.+/, '')
    .trim()
    .slice(-120)
  return clean || 'document'
}

/** `filename="ascii"; filename*=UTF-8''encoded` (RFC 6266 / 5987). */
function dispositionName(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/[\\"]/g, '_')
  return `filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`
}

const LOAN_KINDS: ReadonlySet<EventKind> = new Set([
  'documents_requested',
  'documents_received',
  'valuation_shortfall',
  'loan_approved',
  'loan_rejected',
  'loan_agreement_signed',
  'disbursed'
])
const LEGAL_KINDS: ReadonlySet<EventKind> = new Set(['spa_appointment_set', 'spa_signed'])
const trackOf = (kind: EventKind): Track => (LOAN_KINDS.has(kind) ? 'loan' : LEGAL_KINDS.has(kind) ? 'legal' : 'sales')

/** A manual link the case rules refuse, found under the booking's lock; `status` is the HTTP answer. */
class LinkRefusal extends Error {
  constructor(
    readonly status: 400 | 404 | 409 | 500,
    message: string
  ) {
    super(message)
  }
}

/** What storing and reading one document produced; `existing` when the same file was already on a booking. */
export interface Taken {
  document: Pick<StoredDocument, 'id' | 'fileName' | 'mime' | 'size' | 'bookingId' | 'uploadedBy' | 'uploadedAt'>
  result: UploadResult
  existing: boolean
}

export type IntakeOptions = Pick<PipelineInput, 'bookingId' | 'offerRow' | 'whatsapp'> & {
  /** The name the document shows as its sender, when it is not the profile the file is read as. */
  uploadedBy?: string
}

/** The store-and-read step the upload routes and the WhatsApp route share. */
export function documentIntake(deps: Pick<DocumentRouteDeps, 'db' | 'now' | 'canAccess' | 'pipeline'>) {
  const { db } = deps
  const publicDoc = (d: StoredDocument) => ({
    id: d.id,
    fileName: d.fileName,
    mime: d.mime,
    size: d.size,
    bookingId: d.bookingId,
    uploadedBy: d.uploadedBy,
    uploadedAt: d.uploadedAt
  })

  const undoUntil = (d: StoredDocument): string | null =>
    d.autoEventId && d.autoAppliedAt && !d.undoneAt
      ? isoDateTime(new Date(Date.parse(d.autoAppliedAt) + UNDO_WINDOW_MS))
      : null

  /** The one access rule for a stored document. */
  const mayOpen = async (d: StoredDocument, profile: StaffProfile): Promise<boolean> => {
    if (d.bookingId) {
      const booking = await db.getBooking(d.bookingId)
      return booking !== null && (await deps.canAccess(booking, profile))
    }
    return profile.persona === 'manager' || d.uploadedById === profile.id
  }

  const purge = async () => {
    try {
      await db.purgeUnlinkedDocuments(deps.now().toISOString())
    } catch (e) {
      console.error('document purge failed', e)
    }
  }

  /** Stores one document's bytes and runs the pipeline: shared by the file and the pasted-text routes. */
  const intake = async (
    bytes: Uint8Array,
    mime: string,
    fileName: string,
    profile: StaffProfile,
    { uploadedBy, ...only }: IntakeOptions = {}
  ): Promise<Taken> => {
    await purge()
    const now = deps.now()
    const sha256 = new Bun.CryptoHasher('sha256').update(bytes).digest('hex')
    // The same file already on a booking this person may open: answer with that one, write nothing.
    for (const earlier of await db.linkedDocumentsBySha(sha256)) {
      // An undone update is read afresh: the person wants it applied again.
      if (earlier.undoneAt || !(await mayOpen(earlier, profile))) continue
      if (only.bookingId !== undefined && earlier.bookingId !== only.bookingId) continue
      const live = earlier.autoEventId !== null
      // `proposalEventId` only names a provisional or disputed event (see `columns` in server/db/documents.ts).
      const outcome: UploadResult['outcome'] = live
        ? 'auto'
        : earlier.proposalEventId
          ? 'proposal'
          : earlier.bookingId
            ? 'linked'
            : 'no_match'
      const result: UploadResult = {
        outcome,
        bookingId: earlier.bookingId,
        eventId: earlier.autoEventId ?? earlier.proposalEventId ?? earlier.linkEventId,
        undoUntil: live ? undoUntil(earlier) : null,
        message: `Already uploaded: ${earlier.fileName} is already on this booking, so nothing changed.`,
        reasons: []
      }
      return { document: publicDoc(earlier), result, existing: true }
    }
    const stored = {
      id: newId('DOC'),
      fileName,
      mime,
      size: bytes.length,
      sha256,
      uploadedBy: uploadedBy ?? profile.name,
      uploadedById: profile.id,
      uploadedAt: now.toISOString()
    }
    await db.insertDocument(stored, bytes)
    let result: UploadResult
    try {
      const doc = (await db.getDocument(stored.id))!
      result = await deps.pipeline({ doc, bytes, mime, profile, now, ...only })
    } catch (e) {
      // The error's name only: its message can echo a file name or text from the document.
      console.error('document pipeline failed:', e instanceof Error ? e.name : 'unknown error')
      result = {
        outcome: 'no_match',
        bookingId: null,
        eventId: null,
        undoUntil: null,
        message: 'Mortar could not read this document. Pick the booking yourself.',
        reasons: ['The document could not be read.']
      }
    }
    if (result.outcome === 'auto' && result.bookingId) {
      await readWaitingPapers(db, deps.pipeline, result.bookingId, deps.now)
    }
    const saved = (await db.getDocument(stored.id)) ?? (stored as unknown as StoredDocument)
    return { document: publicDoc(saved), result, existing: false }
  }

  return { publicDoc, undoUntil, mayOpen, purge, intake }
}

export function documentRoutes(deps: DocumentRouteDeps): [string, string, Handler][] {
  const { db, rules } = deps
  const notFound = () => error(404, 'document not found')
  const { publicDoc, undoUntil, mayOpen, purge, intake } = documentIntake(deps)

  const listItem = (d: StoredDocument) => ({
    id: d.id,
    fileName: d.fileName,
    mime: d.mime,
    size: d.size,
    docType: d.docType,
    uploadedBy: d.uploadedBy,
    uploadedAt: d.uploadedAt,
    outcome: d.removedAt
      ? ('removed' as const)
      : d.autoEventId
        ? ('auto' as const)
        : d.proposalEventId
          ? ('proposal' as const)
          : ('linked' as const),
    eventId: d.autoEventId ?? d.proposalEventId ?? d.linkEventId,
    undoUntil: undoUntil(d),
    undoneAt: d.undoneAt,
    canOpen: d.removedAt === null
  })

  /** The document for `id` when `profile` may open it; `null` is answered as 404 either way. */
  const visibleDoc = async (id: string, profile: StaffProfile): Promise<StoredDocument | null> => {
    const d = await db.getDocument(id)
    // A kept paper past its limit is gone for everyone, even when the clean-up has not run or failed.
    if (d?.waitingBookingId && isPastKeeping(d, deps.now())) return null
    return d && (await mayOpen(d, profile)) ? d : null
  }

  const created = ({ document, result }: Taken) => json({ document, result }, 201)

  return [
    [
      'POST',
      '/api/documents',
      async ({ req, profile }) => {
        const length = Number(req.headers.get('content-length'))
        if (Number.isFinite(length) && length > MAX_FILE_BYTES + FRAMING_BYTES) {
          return error(413, 'That file is too big. Upload a file of 15 MB or less.')
        }
        if (!(req.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
          return error(400, 'Send the document as a file upload.')
        }
        let form: Awaited<ReturnType<Request['formData']>>
        try {
          form = await req.formData()
        } catch {
          return error(400, 'Could not read the upload. Choose the file again.')
        }
        const parts = form.getAll('file')
        if (parts.length !== 1 || typeof parts[0] === 'string') return error(400, 'Upload exactly one file.')
        const file = parts[0] as File
        if (file.size > MAX_FILE_BYTES) return error(413, 'That file is too big. Upload a file of 15 MB or less.')
        if (file.size === 0) return error(400, 'That file is empty.')
        const bytes = new Uint8Array(await file.arrayBuffer())
        const kind = sniff(bytes)
        if (!kind) return error(415, REFUSED_TYPE)
        const fileName = safeFileName(file.name)
        const extension = fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : null
        if (extension !== null && !EXTENSIONS[kind].includes(extension)) {
          return error(415, `The file name ends in .${extension} but the file is not that kind. ${REFUSED_TYPE}`)
        }
        return created(await intake(bytes, MIME[kind], fileName, profile))
      }
    ],
    [
      'POST',
      '/api/documents/text',
      async ({ req, profile }) => {
        // The text is never logged or echoed in an error: it may hold personal data.
        const length = Number(req.headers.get('content-length'))
        if (Number.isFinite(length) && length > MAX_TEXT_CHARS * 4 + 1024) return error(413, TEXT_TOO_LONG)
        const text = (await body(req))?.text
        if (typeof text !== 'string' || !text.trim()) return error(400, 'Paste a message first.')
        if (text.length > MAX_TEXT_CHARS) return error(413, TEXT_TOO_LONG)
        const stamp = deps.now().toISOString().slice(0, 16).replace('T', ' ')
        return created(
          await intake(new TextEncoder().encode(text), 'text/plain', `Pasted Message ${stamp}.txt`, profile)
        )
      }
    ],
    [
      'GET',
      '/api/documents/:id/file',
      async ({ params, profile }) => {
        await purge()
        const d = await visibleDoc(params.id, profile)
        if (!d || d.removedAt) return notFound()
        const bytes = await db.getDocumentBytes(d.id)
        if (!bytes) return notFound()
        const kind = KIND_OF_MIME[d.mime] ?? null
        const disposition = kind && INLINE.has(kind) ? 'inline' : 'attachment'
        return new Response(bytes, {
          headers: {
            'content-type': d.mime,
            'content-length': String(bytes.length),
            'content-disposition': `${disposition}; ${dispositionName(d.fileName)}`,
            'x-content-type-options': 'nosniff',
            'content-security-policy': 'sandbox',
            'cache-control': 'private, no-store'
          }
        })
      }
    ],
    [
      'GET',
      '/api/bookings/:id/documents',
      async ({ params, profile }) => {
        await purge()
        const booking = await db.getBooking(params.id)
        if (!booking || !(await deps.canAccess(booking, profile))) return error(404, `booking ${params.id} not found`)
        return json({ documents: (await db.documentsForBooking(booking.id)).map(listItem) })
      }
    ],
    [
      'POST',
      '/api/documents/:id/undo',
      async ({ params, profile }) => {
        await purge()
        const d = await visibleDoc(params.id, profile)
        if (!d || !d.bookingId) return notFound()
        try {
          const event = await db.undoDocumentEvent(
            d.id,
            profile.name,
            deps.now().toISOString(),
            (current, all, doc) => {
              const later = all.filter((e) => e.id !== current.id && (e.seq ?? 0) > (current.seq ?? 0))
              const verdict = deps.canUndo({
                event: current,
                laterEvents: later,
                autoAppliedAt: doc.autoAppliedAt ?? '',
                now: deps.now(),
                actor: { name: profile.name, persona: profile.persona },
                uploadedBy: doc.uploadedBy
              })
              return verdict.ok ? null : verdict.reason
            }
          )
          return json({ event })
        } catch (e) {
          if (e instanceof DocumentStateError) return error(409, e.message)
          throw e
        }
      }
    ],
    [
      'POST',
      '/api/documents/:id/dismiss',
      async ({ params, profile }) => {
        await purge()
        const d = await visibleDoc(params.id, profile)
        if (!d) return notFound()
        if (d.bookingId) {
          return error(409, 'This document is on a booking. Dismiss its proposal, or undo the update, instead.')
        }
        const stub = await db.dismissDocument(d.id, deps.now().toISOString())
        if (!stub) return error(409, 'This document was already removed.')
        return json({ document: listItem(stub) })
      }
    ],
    [
      'POST',
      '/api/documents/:id/link',
      async ({ req, params, profile }) => {
        await purge()
        const d = await visibleDoc(params.id, profile)
        if (!d) return notFound()
        const b = await body(req)
        if (!b) return error(400, 'expected a JSON object body')
        if (!isString(b.bookingId)) return error(400, 'bookingId is required')
        if (!isOneOf(b.kind, rules.eventKinds)) return error(400, `kind must be one of: ${rules.eventKinds.join(', ')}`)
        if (b.kind === 'loan_submitted') {
          return error(400, 'A bank submission is recorded through the bank application form, not from a document.')
        }
        if (b.kind === 'booked') return error(400, 'A booking is recorded by importing it, not as an update.')
        if (b.document != null && !isOneOf(b.document, rules.documentKinds)) {
          return error(400, `document must be one of: ${rules.documentKinds.join(', ')}`)
        }
        if (b.kind === 'documents_received' && b.document == null) {
          return error(400, 'Say which kind of document this is (payslip, EPF statement, and so on).')
        }
        if (b.applicationId != null && !isString(b.applicationId)) {
          return error(400, 'applicationId must be a non-empty string')
        }
        if (b.applicationId == null && rules.needsApplication.has(b.kind)) {
          return error(
            400,
            'A loan approval, rejection or valuation shortfall must say which bank application it is for.'
          )
        }
        if (b.occurredOn != null && !isIsoDate(b.occurredOn)) return error(400, 'occurredOn must be a YYYY-MM-DD date')
        const booking = await db.getBooking(b.bookingId)
        if (!booking || !(await deps.canAccess(booking, profile))) return error(404, `booking ${b.bookingId} not found`)
        if (d.removedAt || d.bookingId) return error(409, 'This document is already linked or was removed.')
        const applicationId = (b.applicationId as string | undefined) ?? null
        const occurredOn = (b.occurredOn as IsoDate | undefined) ?? null
        const build = (onRecord: CaseEvent[]): CaseEvent => {
          const at = deps.now()
          const now = simNow(todayInMalaysia(at), at)
          return {
            id: newId('EV'),
            bookingId: booking.id,
            applicationId,
            track: trackOf(b.kind as EventKind),
            kind: b.kind as EventKind,
            occurredAt: rules.occurredAtFor(occurredOn, now, onRecord),
            recordedAt: now,
            reportedBy: profile.name,
            verifiedBy: profile.name,
            status: 'confirmed',
            source: 'staff',
            messageId: null,
            document: (b.document as DocumentKind | undefined) ?? null,
            note: tooLong('note', `Recorded from ${d.fileName}`, rules.maxName) ? null : `Recorded from ${d.fileName}`
          }
        }
        // The case rules are judged under the booking's row lock, on the case as it is then, so an update that
        // lands meanwhile (a cancellation, a decided application, a signed SPA) cannot be written past them.
        const validate = (fresh: CaseData): CaseEvent => {
          const current = fresh.bookings.find((x) => x.id === booking.id)
          if (!current) throw new LinkRefusal(404, `booking ${booking.id} not found`)
          const mine = fresh.events.filter((e) => e.bookingId === booking.id)
          if (applicationId !== null) {
            const application = fresh.applications.find((a) => a.id === applicationId)
            if (!application || application.bookingId !== booking.id) {
              throw new LinkRefusal(400, `applicationId ${applicationId} is not a loan application on ${booking.id}`)
            }
          }
          const dateProblem = occurredOn === null ? null : rules.occurredOnProblem(occurredOn, current)
          if (dateProblem) throw new LinkRefusal(400, dateProblem)
          const summary = summarizeCases(fresh, todayInMalaysia(deps.now())).find((x) => x.bookingId === booking.id)
          if (!summary) throw new LinkRefusal(500, `no case summary for ${booking.id}`)
          const refused = rules.caseRuleProblem(summary, b.kind as EventKind, applicationId)
          if (refused) throw new LinkRefusal(409, refused)
          const noSpa = signedSpaProblem(b.kind as EventKind, booking.id, fresh.events)
          if (noSpa) throw new LinkRefusal(400, noSpa)
          return build(mine)
        }
        let event: CaseEvent | null
        try {
          event = await db.attachDocumentEvent(d.id, build([]), null, validate)
        } catch (e) {
          if (e instanceof LinkRefusal) return error(e.status, e.message)
          if (e instanceof DocumentStateError) return error(409, e.message)
          throw e
        }
        if (!event) return error(500, 'The update could not be recorded.')
        await readWaitingPapers(db, deps.pipeline, booking.id, deps.now)
        const saved = (await db.getDocument(d.id))!
        return json({ document: publicDoc(saved), event }, 201)
      }
    ]
  ]
}
