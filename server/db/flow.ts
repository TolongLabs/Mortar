/**
 * The booking flow's records (`flow_records`) and the buyer's yes. A record is stored as its kind and a
 * small `data` object; `server/src/flow/records.ts` turns it into the core `FlowRecord`. Access is decided
 * by the routes (`server/src/flow/routes.ts`); this module only reads and writes.
 */
import type { SQL } from 'bun'
import type { CaseEvent, EvidenceStatus, IsoDateTime, Task } from '@mortar/core'
import { columns, rowToDocument, type StoredDocument } from './documents'
import { isoDateTime } from './mappers'

export type FlowKind =
  | 'bank_draft'
  | 'offer'
  | 'offer_decision'
  | 'spa_draft_review'
  | 'espa_details'
  | 'espa_tick'
  | 'buyer_ready'
  | 'signer_signed'
  | 'signer_unticked'
  | 'option'
  | 'option_confirmed'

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

/** The offer named in the yes is no longer the current offer of its bank, re-read inside the lock. */
export class OfferChangedError extends Error {
  constructor() {
    super('That offer changed. Check it again.')
  }
}

/** The booking reached a terminal outcome, re-read inside the lock, so a yes on it changes nothing. */
export class CaseClosedError extends Error {
  constructor() {
    super('This booking is closed.')
  }
}

/** The application's bank has answered or the buyer withdrew, re-read inside the lock. */
export class ApplicationNotOpenError extends Error {
  constructor() {
    super('That loan application is no longer open.')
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

/** Legal has not approved the eSPA draft, so it cannot be keyed into HIMS yet. */
export class SpaNotApprovedError extends Error {
  constructor() {
    super('Legal has to check the eSPA details before they are keyed into HIMS.')
  }
}

/** The booking is already marked as keyed into HIMS (a confirmed `spa_appointment_set`), so a second click changes nothing. */
export class SigningDateTakenError extends Error {
  constructor() {
    super('This booking is already keyed into HIMS.')
  }
}

/** A signing-step write that the booking's state, re-read inside the lock, no longer allows. The message is fixed text, never a typed value. */
export class FlowRefusedError extends Error {}

export interface YesInput {
  bookingId: string
  /** The open application of the offer's bank. */
  applicationId: string
  /** The offer the buyer said yes to; it must still be its bank's current offer inside the lock. */
  offerId: string
  /** The confirmed staff `loan_approved` to record. */
  event: CaseEvent
  /** The `offer_decision` row (`kind` and `bookingId` are checked by the caller). */
  record: StoredFlowRecord
  reviewer: string
  at: IsoDateTime
}

/** What an option write sees inside the lock. */
export interface OptionState {
  /** The newest `option` row, or null. */
  latest: StoredFlowRecord | null
  /** The newest `option_confirmed` row, or null. */
  confirmedRow: StoredFlowRecord | null
  /** A confirmed `spa_signed` event or a signed record exists. */
  signed: boolean
  priceRm: number
  /** The file hashes of the latest option's slips, so the same slip cannot be added twice. */
  slipShas: string[]
}

export interface FlowStore {
  /** A booking's records, oldest first. */
  list(bookingId: string): Promise<StoredFlowRecord[]>
  insert(record: StoredFlowRecord): Promise<void>
  /** The records of all these bookings in one read, oldest first; the Mortar Needs page builds many cards at once. */
  listForBookings(bookingIds: string[]): Promise<StoredFlowRecord[]>
  /** The documents of all these bookings in one read (metadata only, never bytes), oldest first. */
  documentsForBookings(bookingIds: string[]): Promise<StoredDocument[]>
  /** Every booking's offer rows, oldest first: what the Today queue and the Bookings list read dates from. */
  listOffers(): Promise<StoredFlowRecord[]>
  /**
   * The buyer's yes, in one transaction under the booking's applications lock: refuses with `YesTakenError`
   * when a confirmed `loan_approved` exists, with `CaseClosedError` or `ApplicationNotOpenError` when the
   * booking or its application closed while the page was open, and with `OfferChangedError` when the named
   * offer is no longer its bank's current offer; then dismisses a waiting Jev or document `loan_approved`
   * for the bank, and records the staff event and the decision.
   */
  decideYes(input: YesInput): Promise<void>
  /**
   * One Legal review of the eSPA draft, in one transaction under the booking's applications lock: the
   * latest verdict is re-read inside the lock and refuses with `SpaReviewTakenError` when it is already
   * `approved` or `sent_back`, so two reviews at once cannot both land.
   */
  spaReview(input: {
    bookingId: string
    record: StoredFlowRecord
    /** Given the booking's stored `espa_details` and `espa_tick` rows, oldest first, says whether any Buyer or Witness detail is missing. */
    detailsMissing: (details: StoredFlowRecord[]) => boolean
  }): Promise<void>
  /**
   * Keyed into HIMS (the confirmed `spa_appointment_set`, whose kind keeps its old name), in one transaction
   * under the booking's applications lock: refuses with `SigningDateTakenError` when a confirmed one already
   * exists (re-read inside the lock), with `CaseClosedError` when the booking has a confirmed cancellation or
   * lapse (also re-read inside the lock) and with `SpaNotApprovedError` when Legal has not approved the
   * draft, so a double click records one event. The reminder is written in the same transaction, cancelling
   * only the reminder recorded on the approved review, and its task id is recorded there in turn.
   */
  setSigningDate(input: { bookingId: string; event: CaseEvent; task: Task; at: IsoDateTime }): Promise<void>
  /**
   * Every write to the eSPA details checklist (an `espa_details` row, `espa_tick` rows, or both), in one
   * transaction under the booking's lock. Refused (`FlowRefusedError`) once Legal approved or the booking is
   * keyed. `make` sees every stored row of the booking, oldest first, re-read inside the lock, and returns the
   * rows to insert in order, or null to write nothing (it throws `FlowRefusedError` to refuse).
   */
  saveEspaItems(input: {
    bookingId: string
    make: (rows: StoredFlowRecord[]) => StoredFlowRecord[] | null
    /** An unlinked paper to link to this booking in the same transaction, only when `make` returns rows to write. */
    linkDocumentId?: string
  }): Promise<void>
  /** The old full-object route's write: the same transaction as `saveEspaItems`, kept under its old name. */
  saveEspaDetails: FlowStore['saveEspaItems']
  /** "The buyer has set up iDsaya"; refused unless keyed, or when already recorded. */
  buyerReady(input: { bookingId: string; record: StoredFlowRecord }): Promise<void>
  /** One signer's hand tick; refused unless the buyer is ready, or when that signer is already signed. */
  tickSigner(input: { bookingId: string; record: StoredFlowRecord }): Promise<void>
  /** Takes a tick back; refused when any `spa_signed` event exists, the signer is not signed, or the tick is older than 24 hours before `now`. */
  untickSigner(input: { bookingId: string; record: StoredFlowRecord; now: IsoDateTime }): Promise<void>
  /**
   * One option write (a slip, a hand edit, an end date or the confirmation), in one transaction under the
   * booking's lock. `make` sees the state re-read inside the lock and returns the record to append (it
   * refuses with `FlowRefusedError`); a slip document is linked to the booking in the same transaction.
   */
  writeOption(input: {
    bookingId: string
    linkDocumentId?: string
    make: (state: OptionState) => StoredFlowRecord
  }): Promise<void>
  /** The newest `option` row of every booking that has one (the Bookings list reads the deposit from these). */
  latestOptions(): Promise<StoredFlowRecord[]>
  /** Every `espa_details` row of these bookings, only to build the masking lists for AI text; nothing else reads them this way. */
  listEspaDetails(bookingIds: string[]): Promise<StoredFlowRecord[]>
  /**
   * The wait reminder, in one transaction under the booking's applications lock: cancels only the reminder
   * tasks recorded on earlier offer decisions (only while open), writes this reminder as its own task, and
   * records its task id on the decision that made it.
   */
  setWaitReminder(input: {
    bookingId: string
    /** The `offer_decision` row, its `data` already carrying this reminder's task id. */
    record: StoredFlowRecord
    task: Task
    at: IsoDateTime
  }): Promise<void>
  /** Links an unlinked, kept paper to a booking with no event (a revised offer the case already holds). */
  linkDocument(documentId: string, bookingId: string): Promise<void>
  /** Deletes one offer row, so a pipeline attachment that was refused leaves no offer behind. */
  removeOffer(offerId: string): Promise<void>
}

const toRecord = (row: Record<string, unknown>): StoredFlowRecord => ({
  id: row.id as string,
  bookingId: row.booking_id as string,
  kind: row.kind as FlowKind,
  data: (typeof row.data === 'string' ? JSON.parse(row.data) : row.data) as Record<string, unknown>,
  // The same Malaysia-time mapping events use, so the two sort together by their stamps.
  createdAt: isoDateTime(row.created_at),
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

  /**
   * Every signing-step write starts here: the booking's applications lock, its row, then the closed check,
   * re-read under the lock because the case can have closed while the page was open.
   */
  const lockBooking = async (tx: SQL, bookingId: string) => {
    await tx`select pg_advisory_xact_lock(${deps.lock}::int, hashtext(${bookingId}))`
    await tx`select id from bookings where id = ${bookingId} for update`
    const closed = await tx`select 1 from events
      where booking_id = ${bookingId} and kind in ('cancelled', 'lapsed') and status = 'confirmed' limit 1`
    if (closed.length > 0) throw new CaseClosedError()
  }

  /** Keyed into HIMS: a confirmed `spa_appointment_set` exists. */
  const isKeyed = async (tx: SQL, bookingId: string) =>
    (
      await tx`select 1 from events
      where booking_id = ${bookingId} and kind = 'spa_appointment_set' and status = 'confirmed' limit 1`
    ).length > 0

  /** A signer's current state: its latest tick or untick, and whether that tick is under 24 hours old at `now`. */
  const signerState = async (tx: SQL, bookingId: string, who: string, now: string) => {
    const rows = await tx`select kind, created_at > ${now}::timestamptz - interval '24 hours' as fresh from flow_records
      where booking_id = ${bookingId} and kind in ('signer_signed', 'signer_unticked') and data->>'who' = ${who}
      order by created_at desc, seq desc limit 1`
    return { signed: rows[0]?.kind === 'signer_signed', fresh: rows[0]?.fresh === true }
  }

  /** The newest eSPA review verdict on the booking, read inside the caller's transaction. */
  const latestVerdict = async (tx: SQL, bookingId: string): Promise<string | null> => {
    const rows = await tx`select data from flow_records
      where booking_id = ${bookingId} and kind = 'spa_draft_review' order by created_at desc, seq desc limit 1`
    if (rows.length === 0) return null
    const data = typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data
    const verdict = (data as { verdict?: unknown } | null)?.verdict
    return typeof verdict === 'string' ? verdict : null
  }

  /**
   * A flow reminder is always its own task: this insert never reuses an open task another step made, so
   * the reminder keeps the date and title it was made with.
   */
  const insertTaskIn = (tx: SQL, task: Task) =>
    tx`insert into tasks ${tx({
      id: task.id,
      booking_id: task.bookingId,
      action: task.action,
      title: task.title,
      owner_role: task.ownerRole,
      owner_name: task.ownerName,
      due_on: task.dueOn,
      status: task.status,
      origin: task.origin,
      created_at: task.createdAt,
      completed_at: task.completedAt,
      manager_flagged_by: task.managerFlaggedBy ?? null,
      manager_flagged_at: task.managerFlaggedBy ? task.createdAt : null
    })}`

  /** Cancels, only while open, the tasks earlier flow records of `kind` recorded under `field` in `data`. */
  const cancelRecorded = async (tx: SQL, bookingId: string, kind: FlowKind, field: string, at: IsoDateTime) => {
    const prev = await tx`select data->>${field} as task_id from flow_records
      where booking_id = ${bookingId} and kind = ${kind} and data->>${field} is not null`
    for (const row of prev)
      await tx`update tasks set status = 'cancelled', completed_at = ${at}
        where id = ${row.task_id as string} and booking_id = ${bookingId} and status = 'open'`
  }

  /** Whether a document is still live on this booking: linked here and not removed, undone or dismissed. */
  const documentIsLive = async (tx: SQL, bookingId: string, documentId: string): Promise<boolean> => {
    const docs =
      await tx`select booking_id, removed_at, undone_at, dismissed_at from documents where id = ${documentId}`
    return (
      docs.length > 0 &&
      docs[0].booking_id === bookingId &&
      docs[0].removed_at == null &&
      docs[0].undone_at == null &&
      docs[0].dismissed_at == null
    )
  }

  /**
   * Whether `offerId` is still its bank's newest live offer. Replaced rows and rows whose letter is no
   * longer live on the booking are dropped first, as the view and the decision route drop them, so an
   * older linked letter stands again when a newer one was dismissed. Read inside the caller's lock, this
   * is also the recheck that the chosen offer's document is still on this booking.
   */
  const offerIsCurrent = async (tx: SQL, bookingId: string, offerId: string): Promise<boolean> => {
    const rows = await tx`select id, data from flow_records
      where booking_id = ${bookingId} and kind = 'offer' order by created_at, seq`
    const all: { id: string; bank: string; replaces: string | null; documentId: string | null }[] = rows.map(
      (row: Record<string, unknown>) => {
        const data = (typeof row.data === 'string' ? JSON.parse(row.data) : row.data) as Record<string, unknown> | null
        return {
          id: row.id as string,
          bank: typeof data?.bank === 'string' ? (data.bank as string) : '',
          replaces: typeof data?.replaces === 'string' ? (data.replaces as string) : null,
          documentId: typeof data?.documentId === 'string' ? (data.documentId as string) : null
        }
      }
    )
    const replaced = new Set(all.flatMap((o) => (o.replaces ? [o.replaces] : [])))
    const offers: typeof all = []
    for (const o of all) {
      if (replaced.has(o.id)) continue
      if (o.documentId && !(await documentIsLive(tx, bookingId, o.documentId))) continue
      offers.push(o)
    }
    const named = offers.find((o) => o.id === offerId)
    if (!named) return false
    const keyOf = (o: (typeof offers)[number]) => o.bank.trim().toLowerCase() || o.id
    let latest = named
    for (const o of offers) if (keyOf(o) === keyOf(named)) latest = o
    return latest.id === offerId
  }

  const store: FlowStore = {
    async list(bookingId) {
      const rows = await sql`select id, booking_id, kind, data, created_at, created_by from flow_records
        where booking_id = ${bookingId} order by created_at, seq`
      return rows.map(toRecord)
    },

    async listForBookings(bookingIds) {
      if (bookingIds.length === 0) return []
      const rows = await sql`select id, booking_id, kind, data, created_at, created_by from flow_records
        where booking_id in ${sql(bookingIds)} order by created_at, seq`
      return rows.map(toRecord)
    },

    async documentsForBookings(bookingIds) {
      if (bookingIds.length === 0) return []
      const rows = await sql`select ${columns(sql)} from documents d
        where d.booking_id in ${sql(bookingIds)} order by d.uploaded_at, d.id`
      return rows.map(rowToDocument)
    },

    async listOffers() {
      const rows = await sql`select id, booking_id, kind, data, created_at, created_by from flow_records
        where kind = 'offer' order by created_at, seq`
      return rows.map(toRecord)
    },

    async insert(record) {
      await insertIn(sql, record)
    },

    async linkDocument(documentId, bookingId) {
      await sql`update documents set booking_id = ${bookingId}, unlinked_at = null
        where id = ${documentId} and booking_id is null and removed_at is null`
    },

    async removeOffer(offerId) {
      await sql`delete from flow_records where id = ${offerId} and kind = 'offer'`
    },

    async decideYes({ bookingId, applicationId, offerId, event, record, reviewer, at }) {
      await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(${deps.lock}::int, hashtext(${bookingId}))`
        await tx`select id from bookings where id = ${bookingId} for update`
        const taken = await tx`select 1 from events
          where booking_id = ${bookingId} and kind = 'loan_approved' and status = 'confirmed' limit 1`
        if (taken.length > 0) throw new YesTakenError()
        // The case can have moved on while the page was open: re-read it here, under the lock.
        const closed = await tx`select 1 from events
          where booking_id = ${bookingId} and kind in ('cancelled', 'lapsed') and status = 'confirmed' limit 1`
        if (closed.length > 0) throw new CaseClosedError()
        const applications = await tx`select id from loan_applications
          where id = ${applicationId} and booking_id = ${bookingId}`
        const rejected = await tx`select 1 from events
          where booking_id = ${bookingId} and application_id = ${applicationId}
            and kind = 'loan_rejected' and status = 'confirmed' limit 1`
        const withdrew = await tx`select 1 from events b
          where b.booking_id = ${bookingId} and b.kind = 'buyer_withdrew' and b.status = 'confirmed'
            and not exists (select 1 from events s
              where s.booking_id = ${bookingId} and s.application_id = ${applicationId}
                and s.kind = 'loan_submitted' and s.status = 'confirmed'
                and s.occurred_at::date > b.occurred_at::date)
          limit 1`
        if (applications.length === 0 || rejected.length > 0 || withdrew.length > 0) throw new ApplicationNotOpenError()
        if (!(await offerIsCurrent(tx, bookingId, offerId))) throw new OfferChangedError()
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

    async spaReview({ bookingId, record, detailsMissing }) {
      await sql.begin(async (tx) => {
        await lockBooking(tx, bookingId)
        const verdict = await latestVerdict(tx, bookingId)
        if (verdict === 'approved' || verdict === 'sent_back') throw new SpaReviewTakenError(verdict)
        // The details are re-read here, so one saved a moment ago counts and a gap cannot slip through an approval.
        if (record.data.verdict === 'approved') {
          const rows = await tx`select id, booking_id, kind, data, created_at, created_by from flow_records
            where booking_id = ${bookingId} and kind in ('espa_details', 'espa_tick') order by created_at, seq`
          if (detailsMissing(rows.map(toRecord))) throw new FlowRefusedError('Some eSPA details are missing.')
        }
        await insertIn(tx, record)
      })
    },

    async setSigningDate({ bookingId, event, task, at }) {
      await sql.begin(async (tx) => {
        await lockBooking(tx, bookingId)
        if (await isKeyed(tx, bookingId)) throw new SigningDateTakenError()
        const verdict = await latestVerdict(tx, bookingId)
        if (verdict === 'sent_back') throw new SpaReviewTakenError(verdict)
        if (verdict !== 'approved') throw new SpaNotApprovedError()
        await tx`insert into events ${tx(deps.eventRow(event))}`
        // The reminder lands in the same transaction as the event, replacing only an earlier
        // reminder by its recorded task id, never a task another desk happens to share a title with.
        await cancelRecorded(tx, bookingId, 'spa_draft_review', 'signingReminderTaskId', at)
        await insertTaskIn(tx, task)
        await tx`update flow_records set data = data || ${JSON.stringify({ signingReminderTaskId: task.id })}::text::jsonb
          where id = (select id from flow_records
            where booking_id = ${bookingId} and kind = 'spa_draft_review' order by created_at desc, seq desc limit 1)`
      })
    },

    saveEspaDetails: (input) => store.saveEspaItems(input),

    async saveEspaItems({ bookingId, make, linkDocumentId }) {
      await sql.begin(async (tx) => {
        await lockBooking(tx, bookingId)
        if ((await latestVerdict(tx, bookingId)) === 'approved' || (await isKeyed(tx, bookingId)))
          throw new FlowRefusedError('Legal already checked the eSPA details, so they cannot be changed here.')
        const rows = await tx`select id, booking_id, kind, data, created_at, created_by from flow_records
          where booking_id = ${bookingId} and kind in ('espa_details', 'espa_tick') order by created_at, seq`
        const out = make(rows.map(toRecord))
        if (!out) return
        for (const r of out) await insertIn(tx, r)
        if (linkDocumentId)
          await tx`update documents set booking_id = ${bookingId}, unlinked_at = null
            where id = ${linkDocumentId} and booking_id is null and removed_at is null`
      })
    },

    async buyerReady({ bookingId, record }) {
      await sql.begin(async (tx) => {
        await lockBooking(tx, bookingId)
        if (!(await isKeyed(tx, bookingId))) throw new FlowRefusedError('The eSPA details are not keyed into HIMS yet.')
        const done =
          await tx`select 1 from flow_records where booking_id = ${bookingId} and kind = 'buyer_ready' limit 1`
        if (done.length > 0) throw new FlowRefusedError('The buyer is already marked as ready.')
        await insertIn(tx, record)
      })
    },

    async tickSigner({ bookingId, record }) {
      await sql.begin(async (tx) => {
        await lockBooking(tx, bookingId)
        const ready =
          await tx`select 1 from flow_records where booking_id = ${bookingId} and kind = 'buyer_ready' limit 1`
        if (ready.length === 0) throw new FlowRefusedError('The buyer is not ready to sign yet.')
        const signedFile =
          await tx`select 1 from events where booking_id = ${bookingId} and kind = 'spa_signed' limit 1`
        if (signedFile.length > 0)
          throw new FlowRefusedError('The signed eSPA is already recorded, so nobody can be ticked.')
        const state = await signerState(tx, bookingId, String(record.data.who), record.createdAt)
        if (state.signed) throw new FlowRefusedError('That signer is already ticked.')
        await insertIn(tx, record)
      })
    },

    async untickSigner({ bookingId, record, now }) {
      await sql.begin(async (tx) => {
        await lockBooking(tx, bookingId)
        const signedFile =
          await tx`select 1 from events where booking_id = ${bookingId} and kind = 'spa_signed' limit 1`
        if (signedFile.length > 0)
          throw new FlowRefusedError('The signed eSPA is already recorded, so a tick cannot be taken back.')
        const state = await signerState(tx, bookingId, String(record.data.who), now)
        if (!state.signed) throw new FlowRefusedError('That signer is not ticked.')
        if (!state.fresh) throw new FlowRefusedError('A tick can only be taken back within 24 hours.')
        await insertIn(tx, record)
      })
    },

    async writeOption({ bookingId, linkDocumentId, make }) {
      await sql.begin(async (tx) => {
        await lockBooking(tx, bookingId)
        const rows = await tx`select id, booking_id, kind, data, created_at, created_by from flow_records
          where booking_id = ${bookingId} and kind in ('option', 'option_confirmed') order by created_at desc, seq desc`
        const all: StoredFlowRecord[] = rows.map((r: Record<string, unknown>) => toRecord(r))
        const latest = all.find((r) => r.kind === 'option') ?? null
        const confirmedRow = all.find((r) => r.kind === 'option_confirmed') ?? null
        const signed =
          (await tx`select 1 from events where booking_id = ${bookingId} and kind = 'spa_signed' limit 1`).length > 0
        const price = await tx`select price_rm from bookings where id = ${bookingId}`
        const ids = Array.isArray(latest?.data.slipDocumentIds) ? (latest!.data.slipDocumentIds as string[]) : []
        const shas = ids.length === 0 ? [] : await tx`select sha256 from documents where id in ${tx(ids)}`
        const record = make({
          latest,
          confirmedRow,
          signed,
          priceRm: Number(price[0]?.price_rm ?? 0),
          slipShas: shas.map((x: Record<string, unknown>) => x.sha256 as string)
        })
        if (linkDocumentId) {
          const linked = await tx`update documents set booking_id = ${bookingId}, unlinked_at = null
            where id = ${linkDocumentId} and booking_id is null and removed_at is null`
          if (linked.count === 0) throw new FlowRefusedError('The slip could not be added. Upload it again.')
        }
        // A write stamped before it waited for the lock must still sort after the record it was built from.
        const newest = all[0]?.createdAt
        if (newest && Date.parse(newest) > Date.parse(record.createdAt)) record.createdAt = newest
        await insertIn(tx, record)
      })
    },

    async latestOptions() {
      const rows = await sql`select distinct on (booking_id) id, booking_id, kind, data, created_at, created_by
        from flow_records where kind = 'option' order by booking_id, created_at desc, seq desc`
      return rows.map(toRecord)
    },

    async listEspaDetails(bookingIds) {
      if (bookingIds.length === 0) return []
      const rows = await sql`select id, booking_id, kind, data, created_at, created_by from flow_records
        where kind = 'espa_details' and booking_id in ${sql(bookingIds)} order by created_at, seq`
      return rows.map(toRecord)
    },

    async setWaitReminder({ bookingId, record, task, at }) {
      await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(${deps.lock}::int, hashtext(${bookingId}))`
        await tx`select id from bookings where id = ${bookingId} for update`
        await cancelRecorded(tx, bookingId, 'offer_decision', 'reminderTaskId', at)
        await insertTaskIn(tx, task)
        await insertIn(tx, record)
      })
    }
  }
  return store
}
