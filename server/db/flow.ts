/**
 * The booking flow's records (`flow_records`) and the buyer's yes. A record is stored as its kind and a
 * small `data` object; `server/src/flow/records.ts` turns it into the core `FlowRecord`. Access is decided
 * by the routes (`server/src/flow/routes.ts`); this module only reads and writes.
 */
import type { SQL } from 'bun'
import type { CaseEvent, EvidenceStatus, IsoDateTime } from '@mortar/core'

export type FlowKind = 'bank_draft' | 'offer' | 'offer_decision' | 'spa_draft_review'

export interface StoredFlowRecord {
  id: string
  bookingId: string
  kind: FlowKind
  data: Record<string, unknown>
  createdAt: string
  createdBy: string
}

/** A confirmed `loan_approved` is already on the booking, so a second yes changes nothing. */
export class YesTakenError extends Error {
  constructor() {
    super('A loan approval is already recorded for this booking.')
  }
}

/** Legal has already reviewed the eSPA draft, so a second review changes nothing. */
export class SpaReviewTakenError extends Error {
  constructor(verdict: 'approved' | 'sent_back') {
    super(
      verdict === 'approved'
        ? 'The eSPA details are already checked.'
        : 'The draft was sent back. Sales has to send it to Legal again first.'
    )
  }
}

/** Legal has not approved the eSPA draft, so no signing date can be set yet. */
export class SpaNotApprovedError extends Error {
  constructor() {
    super('Legal has to check the eSPA details before a signing date is set.')
  }
}

/** A confirmed signing appointment is already on the booking, so a second one changes nothing. */
export class SigningDateTakenError extends Error {
  constructor() {
    super('A signing date is already set for this booking.')
  }
}

export interface YesInput {
  bookingId: string
  /** The open application of the offer's bank. */
  applicationId: string
  /** The confirmed staff `loan_approved` to record. */
  event: CaseEvent
  /** The `offer_decision` row (`kind` and `bookingId` are checked by the caller). */
  record: StoredFlowRecord
  reviewer: string
  at: IsoDateTime
}

export interface FlowStore {
  /** A booking's records, oldest first. */
  list(bookingId: string): Promise<StoredFlowRecord[]>
  insert(record: StoredFlowRecord): Promise<void>
  /**
   * The buyer's yes, in one transaction under the booking's applications lock: refuses with `YesTakenError`
   * when a confirmed `loan_approved` exists, dismisses a waiting Jev or document `loan_approved` for the
   * bank, then records the staff event and the decision.
   */
  decideYes(input: YesInput): Promise<void>
  /**
   * One Legal review of the eSPA draft, in one transaction under the booking's applications lock: the
   * latest verdict is re-read inside the lock and refuses with `SpaReviewTakenError` when it is already
   * `approved` or `sent_back`, so two reviews at once cannot both land.
   */
  spaReview(input: { bookingId: string; record: StoredFlowRecord }): Promise<void>
  /**
   * The confirmed signing appointment, in one transaction under the booking's applications lock: refuses
   * with `SigningDateTakenError` when a confirmed `spa_appointment_set` already exists (re-read inside
   * the lock) and with `SpaNotApprovedError` when Legal has not approved the draft, so a double click
   * records one appointment.
   */
  setSigningDate(input: { bookingId: string; event: CaseEvent }): Promise<void>
  /** Links an unlinked, kept paper to a booking with no event (a revised offer the case already holds). */
  linkDocument(documentId: string, bookingId: string): Promise<void>
}

const toRecord = (row: Record<string, unknown>): StoredFlowRecord => ({
  id: row.id as string,
  bookingId: row.booking_id as string,
  kind: row.kind as FlowKind,
  data: (typeof row.data === 'string' ? JSON.parse(row.data) : row.data) as Record<string, unknown>,
  createdAt: new Date(row.created_at as string).toISOString(),
  createdBy: row.created_by as string
})

export function createFlowStore(
  sql: SQL,
  deps: {
    eventRow: (event: CaseEvent) => Record<string, unknown>
    reviewEventIn: (
      tx: SQL,
      id: string,
      status: EvidenceStatus,
      reviewer: string,
      at: IsoDateTime
    ) => Promise<CaseEvent | null>
    /** First key of the lock `insertApplication` takes; the second hashes the booking id. */
    lock: number
  }
): FlowStore {
  // The booking's `demo_seed` is copied so a demo reset removes the rows with the booking.
  const insertIn = (tx: SQL, r: StoredFlowRecord) =>
    tx`insert into flow_records (id, booking_id, kind, data, created_at, created_by, demo_seed)
      select ${r.id}, b.id, ${r.kind}, ${JSON.stringify(r.data)}::text::jsonb, ${r.createdAt}, ${r.createdBy}, b.demo_seed
      from bookings b where b.id = ${r.bookingId}`

  /** The newest eSPA review verdict on the booking, read inside the caller's transaction. */
  const latestVerdict = async (tx: SQL, bookingId: string): Promise<string | null> => {
    const rows = await tx`select data from flow_records
      where booking_id = ${bookingId} and kind = 'spa_draft_review' order by created_at desc, seq desc limit 1`
    if (rows.length === 0) return null
    const data = typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data
    const verdict = (data as { verdict?: unknown } | null)?.verdict
    return typeof verdict === 'string' ? verdict : null
  }

  return {
    async list(bookingId) {
      const rows = await sql`select id, booking_id, kind, data, created_at, created_by from flow_records
        where booking_id = ${bookingId} order by created_at, seq`
      return rows.map(toRecord)
    },

    async insert(record) {
      await insertIn(sql, record)
    },

    async linkDocument(documentId, bookingId) {
      await sql`update documents set booking_id = ${bookingId}, unlinked_at = null
        where id = ${documentId} and booking_id is null and removed_at is null`
    },

    async decideYes({ bookingId, applicationId, event, record, reviewer, at }) {
      await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(${deps.lock}::int, hashtext(${bookingId}))`
        await tx`select id from bookings where id = ${bookingId} for update`
        const taken = await tx`select 1 from events
          where booking_id = ${bookingId} and kind = 'loan_approved' and status = 'confirmed' limit 1`
        if (taken.length > 0) throw new YesTakenError()
        const waiting = await tx`select id, source_document_id from events
          where booking_id = ${bookingId} and application_id = ${applicationId} and kind = 'loan_approved'
            and source in ('jev', 'document') and status in ('provisional', 'disputed') order by seq`
        for (const row of waiting) {
          await deps.reviewEventIn(tx, row.id as string, 'superseded', reviewer, at)
          // Dismissing a document proposal sends its paper back to unlinked; the offer's letter stays on the booking.
          if (row.source_document_id != null)
            await tx`update documents set booking_id = ${bookingId}, unlinked_at = null
              where id = ${row.source_document_id} and booking_id is null and removed_at is null`
        }
        await tx`insert into events ${tx(deps.eventRow(event))}`
        await insertIn(tx, record)
      })
    },

    async spaReview({ bookingId, record }) {
      await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(${deps.lock}::int, hashtext(${bookingId}))`
        await tx`select id from bookings where id = ${bookingId} for update`
        const verdict = await latestVerdict(tx, bookingId)
        if (verdict === 'approved' || verdict === 'sent_back') throw new SpaReviewTakenError(verdict)
        await insertIn(tx, record)
      })
    },

    async setSigningDate({ bookingId, event }) {
      await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(${deps.lock}::int, hashtext(${bookingId}))`
        await tx`select id from bookings where id = ${bookingId} for update`
        const taken = await tx`select 1 from events
          where booking_id = ${bookingId} and kind = 'spa_appointment_set' and status = 'confirmed' limit 1`
        if (taken.length > 0) throw new SigningDateTakenError()
        const verdict = await latestVerdict(tx, bookingId)
        if (verdict === 'sent_back') throw new SpaReviewTakenError(verdict)
        if (verdict !== 'approved') throw new SpaNotApprovedError()
        await tx`insert into events ${tx(deps.eventRow(event))}`
      })
    }
  }
}
