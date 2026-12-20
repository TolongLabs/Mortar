/**
 * Booking documents: metadata in `documents`, bytes in `document_files`. Every
 * list query names its columns, so no bytes reach a list, a snapshot or a log.
 * Access is decided by the routes (`server/src/documents/routes.ts`); this
 * module only reads and writes.
 */
import type { SQL } from 'bun'
import type { CaseData, CaseEvent, IsoDateTime } from '@mortar/core'
import { isoDateTime } from './mappers'

type Row = Record<string, unknown>

export interface StoredDocument {
  id: string
  bookingId: string | null
  fileName: string
  mime: string
  size: number
  sha256: string
  uploadedBy: string
  uploadedById: string
  uploadedAt: IsoDateTime
  method: string | null
  docType: string | null
  autoEventId: string | null
  autoAppliedAt: IsoDateTime | null
  undoneAt: IsoDateTime | null
  undoneBy: string | null
  dismissedAt: IsoDateTime | null
  removedAt: IsoDateTime | null
  unlinkedAt: IsoDateTime | null
  /** The waiting proposal that cites this document, if any. */
  proposalEventId: string | null
  /** The confirmed event that links this document without being an automatic update (a manual link, or a confirmed proposal), if any. */
  linkEventId: string | null
  /** The kind of that link event, when the row came from the database (`documents_received` for a receipt). */
  linkEventKind?: string | null
  /** The booking this unlinked paper is kept for until `waitingFor` is recorded. */
  waitingBookingId: string | null
  waitingFor: string | null
}

export type NewDocument = Pick<
  StoredDocument,
  'id' | 'fileName' | 'mime' | 'size' | 'sha256' | 'uploadedBy' | 'uploadedById' | 'uploadedAt'
>

/** Why an undo, link or dismiss could not be done; `message` is plain text for the user. */
export class DocumentStateError extends Error {}

const opt = (v: unknown) => (v == null ? null : isoDateTime(v))
const str = (v: unknown) => (v == null ? null : String(v))

export function rowToDocument(row: Row): StoredDocument {
  return {
    id: String(row.id),
    bookingId: str(row.booking_id),
    fileName: String(row.file_name),
    mime: String(row.mime),
    size: Number(row.size),
    sha256: String(row.sha256),
    uploadedBy: String(row.uploaded_by),
    uploadedById: String(row.uploaded_by_id),
    uploadedAt: isoDateTime(row.uploaded_at),
    method: str(row.method),
    docType: str(row.doc_type),
    autoEventId: str(row.auto_event_id),
    autoAppliedAt: opt(row.auto_applied_at),
    undoneAt: opt(row.undone_at),
    undoneBy: str(row.undone_by),
    dismissedAt: opt(row.dismissed_at),
    removedAt: opt(row.removed_at),
    unlinkedAt: opt(row.unlinked_at),
    proposalEventId: str(row.proposal_event_id),
    linkEventId: str(row.link_event_id),
    linkEventKind: str(row.link_event_kind),
    waitingBookingId: str(row.waiting_booking_id),
    waitingFor: str(row.waiting_for)
  }
}

export interface DocumentStore {
  insertDocument(doc: NewDocument, bytes: Uint8Array): Promise<void>
  /** Metadata only (never the bytes). */
  getDocument(id: string): Promise<StoredDocument | null>
  getDocumentBytes(id: string): Promise<Uint8Array | null>
  /** Linked, not-removed documents holding exactly these bytes, oldest first. */
  linkedDocumentsBySha(sha256: string): Promise<StoredDocument[]>
  documentsForBooking(bookingId: string): Promise<StoredDocument[]>
  setDocumentRead(id: string, method: string, docType: string | null): Promise<void>
  /** Keeps an unlinked paper for `bookingId` until `waitingFor` is recorded or its limit passes (`isPastKeeping`). */
  setDocumentWaiting(id: string, bookingId: string, waitingFor: string): Promise<void>
  /** Unlinked papers kept for this booking, oldest first. */
  waitingDocuments(bookingId: string): Promise<StoredDocument[]>
  /**
   * Records `event` (it carries the booking) and links the document to that booking in
   * one transaction, under the booking's row lock. `autoAt` marks an automatic update.
   * Throws `DocumentStateError` unless the document is still unlinked, not removed and not past its keeping limit.
   * `sourceDocumentId` is written onto the event row. An automatic update is re-judged
   * under the lock: `recheck` sees the case data as it stands now and returns the event to
   * record (the same one, a proposal in its place) or `null` to record nothing and leave the
   * document unlinked. Returns the event recorded, or `null`.
   */
  attachDocumentEvent(
    documentId: string,
    event: CaseEvent,
    autoAt: IsoDateTime | null,
    recheck?: (fresh: CaseData) => CaseEvent | null
  ): Promise<CaseEvent | null>
  /** Stub an unlinked document: delete its bytes, keep the row. `null` when it is linked or already removed. */
  dismissDocument(id: string, now: IsoDateTime): Promise<StoredDocument | null>
  /**
   * Undoes an automatic update: the event becomes `superseded`, `event_reviews` gets
   * the row, the document records who and when. `guard` sees the booking's events and
   * returns a refusal reason (core `canUndo`); it runs under the booking lock.
   */
  undoDocumentEvent(
    documentId: string,
    by: string,
    now: IsoDateTime,
    guard?: (event: CaseEvent, bookingEvents: CaseEvent[], doc: StoredDocument) => string | null
  ): Promise<CaseEvent>
  /**
   * Deletes the bytes of unlinked documents left 72 h with no waiting proposal; returns how many.
   * A paper kept for a missing step goes 90 days after upload, or 72 h after the first run that
   * finds its booking cancelled or lapsed, whichever is first.
   */
  purgeUnlinkedDocuments(now: IsoDateTime): Promise<number>
}

const PURGE_AFTER_MS = 72 * 60 * 60 * 1000
/** How long a paper is kept for a step that has not come. */
export const KEEP_DAYS = 90
const KEEP_MS = KEEP_DAYS * 24 * 60 * 60 * 1000
/** True once a kept paper is past its limit, whether or not the clean-up has run. */
export const isPastKeeping = (doc: StoredDocument, now: Date): boolean =>
  now.getTime() - Date.parse(doc.uploadedAt) >= KEEP_MS ||
  (doc.unlinkedAt !== null && now.getTime() - Date.parse(doc.unlinkedAt) >= PURGE_AFTER_MS)

export const columns = (sql: SQL) => sql`d.id, d.booking_id, d.file_name, d.mime, d.size, d.sha256, d.uploaded_by,
  d.uploaded_by_id, d.uploaded_at, d.method, d.doc_type, d.auto_event_id, d.auto_applied_at, d.undone_at,
  d.undone_by, d.dismissed_at, d.removed_at, d.unlinked_at, d.waiting_booking_id, d.waiting_for,
  (select e.id from events e where e.source_document_id = d.id and e.status in ('provisional', 'disputed')
    order by e.seq limit 1) as proposal_event_id,
  (select e.id from events e where e.source_document_id = d.id
    and (e.source = 'staff' or (e.source = 'document' and e.status = 'confirmed'))
    order by e.seq limit 1) as link_event_id,
  (select e.kind from events e where e.source_document_id = d.id
    and (e.source = 'staff' or (e.source = 'document' and e.status = 'confirmed'))
    order by e.seq limit 1) as link_event_kind`

export function documentMethods(
  sql: SQL,
  deps: {
    eventRow: (event: CaseEvent) => Record<string, unknown>
    rowToEvent: (row: Row) => CaseEvent
    caseData: (q: SQL) => Promise<CaseData>
    clock: () => Date
  }
): DocumentStore {
  return {
    async insertDocument(doc, bytes) {
      await sql.begin(async (tx) => {
        await tx`insert into documents ${tx({
          id: doc.id,
          file_name: doc.fileName,
          mime: doc.mime,
          size: doc.size,
          sha256: doc.sha256,
          uploaded_by: doc.uploadedBy,
          uploaded_by_id: doc.uploadedById,
          uploaded_at: doc.uploadedAt
        })}`
        await tx`insert into document_files (document_id, bytes) values (${doc.id}, ${bytes})`
      })
    },

    async getDocument(id) {
      const rows = await sql`select ${columns(sql)} from documents d where d.id = ${id}`
      return rows.length ? rowToDocument(rows[0]) : null
    },

    async getDocumentBytes(id) {
      const rows = await sql`select bytes from document_files where document_id = ${id}`
      return rows.length ? new Uint8Array(rows[0].bytes as ArrayBufferLike) : null
    },

    async linkedDocumentsBySha(sha256) {
      const rows = await sql`select ${columns(sql)} from documents d
        where d.sha256 = ${sha256} and d.booking_id is not null and d.removed_at is null
        order by d.uploaded_at, d.id`
      return rows.map(rowToDocument)
    },

    async documentsForBooking(bookingId) {
      const rows = await sql`select ${columns(sql)} from documents d
        where d.booking_id = ${bookingId} order by d.uploaded_at, d.id`
      return rows.map(rowToDocument)
    },

    async setDocumentRead(id, method, docType) {
      await sql`update documents set method = ${method}, doc_type = ${docType} where id = ${id}`
    },

    async setDocumentWaiting(id, bookingId, waitingFor) {
      await sql`update documents set waiting_booking_id = ${bookingId}, waiting_for = ${waitingFor}
        where id = ${id} and booking_id is null and removed_at is null`
    },

    async waitingDocuments(bookingId) {
      const rows = await sql`select ${columns(sql)} from documents d
        where d.waiting_booking_id = ${bookingId} and d.booking_id is null and d.removed_at is null
        order by d.uploaded_at, d.id`
      return rows.map(rowToDocument)
    },

    async attachDocumentEvent(documentId, event, autoAt, recheck) {
      return sql.begin(async (tx) => {
        await tx`select id from bookings where id = ${event.bookingId} for update`
        const docs = await tx`select ${columns(tx)} from documents d where d.id = ${documentId}
          and d.booking_id is null and d.removed_at is null for update of d`
        // A kept paper can pass its limit while this waits for the lock.
        const doc = docs.length > 0 ? rowToDocument(docs[0]) : null
        if (!doc || (doc.waitingBookingId && isPastKeeping(doc, deps.clock())))
          throw new DocumentStateError('This document is already linked or was removed.')
        let recorded: CaseEvent | null = event
        if (recheck) recorded = recheck(await deps.caseData(tx))
        if (!recorded || recorded.bookingId !== event.bookingId) return null
        const auto = autoAt !== null && recorded.status === 'confirmed' ? autoAt : null
        await tx`insert into events ${tx({ ...deps.eventRow(recorded), source_document_id: documentId })}`
        await tx`update documents set booking_id = ${event.bookingId}, unlinked_at = null,
          waiting_booking_id = null, waiting_for = null,
          auto_event_id = ${auto ? recorded.id : null}, auto_applied_at = ${auto} where id = ${documentId}`
        return recorded
      })
    },

    async dismissDocument(id, now) {
      return sql.begin(async (tx) => {
        const rows = await tx`update documents set removed_at = ${now}, dismissed_at = ${now}
          where id = ${id} and booking_id is null and removed_at is null returning id`
        if (rows.length === 0) return null
        await tx`delete from document_files where document_id = ${id}`
        const out = await tx`select ${columns(tx)} from documents d where d.id = ${id}`
        return rowToDocument(out[0])
      })
    },

    async undoDocumentEvent(documentId, by, now, guard) {
      return sql.begin(async (tx) => {
        const first = await tx`select booking_id from documents where id = ${documentId}`
        if (first.length === 0 || first[0].booking_id == null)
          throw new DocumentStateError('Nothing to undo for this document.')
        await tx`select id from bookings where id = ${first[0].booking_id} for update`
        const docs = await tx`select ${columns(tx)} from documents d where d.id = ${documentId} for update of d`
        if (docs.length === 0) throw new DocumentStateError('Nothing to undo for this document.')
        const doc = rowToDocument(docs[0])
        if (doc.undoneAt) throw new DocumentStateError('This update was already undone.')
        if (!doc.autoEventId) throw new DocumentStateError('Only an automatic update can be undone.')
        const events = await tx`select * from events where id = ${doc.autoEventId} for update`
        const current = events.length ? deps.rowToEvent(events[0]) : null
        if (!current || current.status !== 'confirmed') throw new DocumentStateError('This update was already undone.')
        const booking = await tx`select * from events where booking_id = ${current.bookingId} order by occurred_at, seq`
        const refusal = guard?.(current, booking.map(deps.rowToEvent), doc) ?? null
        if (refusal) throw new DocumentStateError(refusal)
        const updated = await tx`update events set status = 'superseded' where id = ${current.id} returning *`
        await tx`insert into event_reviews ${tx({
          event_id: current.id,
          from_status: 'confirmed',
          to_status: 'superseded',
          reviewer: by,
          at: now
        })}`
        await tx`update documents set undone_at = ${now}, undone_by = ${by} where id = ${documentId}`
        return deps.rowToEvent(updated[0])
      })
    },

    async purgeUnlinkedDocuments(now) {
      const cutoff = new Date(new Date(now).getTime() - PURGE_AFTER_MS).toISOString()
      const keptCutoff = new Date(new Date(now).getTime() - KEEP_MS).toISOString()
      return sql.begin(async (tx) => {
        // An event can be dated before the day it was recorded, so the 72 h start when a run first sees the booking closed.
        await tx`update documents d set unlinked_at = ${now}
          where d.waiting_booking_id is not null and d.booking_id is null and d.removed_at is null
            and d.unlinked_at is null and exists (select 1 from events e where e.booking_id = d.waiting_booking_id
              and e.status = 'confirmed' and e.kind in ('cancelled', 'lapsed'))`
        const rows = await tx`update documents d set removed_at = ${now}
          where d.booking_id is null and d.removed_at is null
            and case when d.waiting_booking_id is null
              then greatest(d.uploaded_at, coalesce(d.unlinked_at, d.uploaded_at)) <= ${cutoff}
              else d.uploaded_at <= ${keptCutoff} or d.unlinked_at <= ${cutoff} end
            and not exists (select 1 from events e where e.source_document_id = d.id
              and e.status in ('provisional', 'disputed'))
          returning d.id`
        if (rows.length > 0) {
          await tx`delete from document_files where document_id in ${tx(rows.map((r: Row) => String(r.id)))}`
        }
        return rows.length
      })
    }
  }
}
