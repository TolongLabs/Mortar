/**
 * The database module. One `Database` interface for every route handler, backed
 * by Bun's built-in `SQL` client on `DATABASE_URL`; tests substitute an
 * in-memory fake. Every function here maps rows to contract types via
 * `mappers.ts`: handlers never see snake_case.
 */
import { SQL } from 'bun'
import { cacheSnapshot, forgetOnWrite } from './snapshot-cache'
import {
  summarizeCases,
  todayInMalaysia,
  buildForecastModel,
  unitKey,
  canAccessBooking,
  createAssignmentAccessContext,
  currentCaseAssignee,
  ballInCourt,
  DEFAULT_PROJECT_SETTINGS,
  normalizeProjectSettings,
  reviewBeforeMoreBanks,
  SPA_ON_RECORD
} from '@mortar/core'
import type {
  Booking,
  BookingDraft,
  CaseData,
  CaseEvent,
  CaseSummary,
  EvidenceStatus,
  IsoDateTime,
  JevMeta,
  LoanApplication,
  Message,
  Playbook,
  Snapshot,
  ForecastModel,
  Task,
  ProjectSettings,
  StaffProfile
} from '@mortar/core'
import type { PlanJson, RenovationPackage, SitePlanJson } from '@mortar/core/cad'
import { QUESTION_VERSION, jevInputHash, nextActionJob, signalsJob } from '@mortar/jev'
import {
  rowToApplication,
  rowToBooking,
  rowToEvent,
  jsonb,
  rowToJevAnswer,
  rowToMessage,
  rowToPlaybook,
  rowToTask,
  rowsToMeta,
  withMaskedContact,
  type JevAnswerRow,
  type StoredMeta
} from './mappers'
import { documentMethods, type DocumentStore } from './documents'
import { createOAuthStore, type OAuthStore } from './oauth'
import { createConnectionStore, type ConnectionStore } from './connections'
import { createBriefVisitStore, type BriefVisitStore } from './briefVisits'
import { createFlowStore, type FlowStore } from './flow'
import { createChatStore, dropTurnsOf, type ChatStore } from './chats'
import { FORECAST_MODEL_KEY, FORECAST_MODEL_TTL_MS, forecastModelExpired, isForecastModel } from './forecast-model'

export interface LayoutRuleRow {
  block: string
  from: string
  to: string
  layout: string
}

/** Floor plans per layout and the unit -> layout tables. None of it is in the snapshot. */
export interface LayoutStore {
  listPlans(): Promise<{ name: string; filename: string; uploadedAt: string; rooms: number }[]>
  getPlan(name: string): Promise<PlanJson | null>
  setPlan(name: string, filename: string, plan: PlanJson): Promise<void>
  getRules(): Promise<LayoutRuleRow[]>
  setRules(rules: LayoutRuleRow[]): Promise<void>
  getSiteUnits(): Promise<SitePlanJson['units']>
  setSiteUnits(units: SitePlanJson['units']): Promise<void>
}

/** Renovation packages and which one a booking picked (C4). */
export interface RenovationStore {
  list(): Promise<RenovationPackage[]>
  replace(packages: RenovationPackage[]): Promise<void>
  /** False when the booking does not exist. */
  setBookingPackage(bookingId: string, packageId: string | null): Promise<boolean>
}

export interface ActionScope {
  requestedBy: string
  channel: 'web' | 'slack'
  conversation: string
}

export interface ActionRecord extends ActionScope {
  id: string
  bookingId: string
  kind: 'propose_add_task' | 'propose_complete_task' | 'propose_review_update'
  args: Record<string, string>
  createdAt: Date
}

export type IntakeSender = { address: string; name: string; role: Message['senderRole'] }
export type IntakeReason = 'no_booking' | 'unknown_sender' | 'too_large' | 'not_read'

export type IntakeHold = { bookingId: string; fromName: string; body: string }

function intakeStore(sql: SQL) {
  async function purge() {
    await sql`delete from intake_rejects where received_at <= now() - interval '7 days'`
    await sql`update intake_rejects set held_body = null
      where held_body is not null and received_at <= now() - interval '30 minutes'`
  }
  return {
    async key(): Promise<string | null> {
      const rows = await sql`select value #>> '{}' as digest from meta where key = 'intake_key'`
      return rows[0]?.digest ?? null
    },
    async setKey(digest: string | null) {
      if (!digest) await sql`delete from meta where key = 'intake_key'`
      else
        await sql`insert into meta (key, value) values ('intake_key', to_jsonb(${digest}::text))
        on conflict (key) do update set value = excluded.value`
    },
    async delivered(id: string): Promise<boolean> {
      const rows = await sql`select 1 from intake_deliveries where message_id = ${id}`
      return rows.length > 0
    },
    /** Claims a delivery key once: true only for the first caller, however many arrive at the same time. */
    async claim(key: string): Promise<boolean> {
      const rows = await sql`insert into intake_deliveries values (${key}) on conflict do nothing returning message_id`
      return rows.length > 0
    },
    /** Gives a claimed key back, so work that failed after claiming can run again. */
    async release(key: string): Promise<void> {
      await sql`delete from intake_deliveries where message_id = ${key}`
    },
    async sender(address: string): Promise<IntakeSender | null> {
      const rows = await sql`select address, name, role from intake_senders where address = ${address}`
      return rows[0] ?? null
    },
    async save({ address, name, role }: IntakeSender) {
      await sql`insert into intake_senders (address, name, role) values (${address}, ${name}, ${role})
        on conflict (address) do update set name = excluded.name, role = excluded.role`
    },
    async remove(address: string) {
      await sql`delete from intake_senders where address = ${address}`
    },
    async reject(id: string, address: string, subject: string, reason: IntakeReason, hold?: IntakeHold) {
      await sql`with delivery as (
        insert into intake_deliveries values (${id}) on conflict do nothing returning message_id
      ) insert into intake_rejects (id, address, subject, reason, booking_id, from_name, held_body)
        select message_id, ${address}, ${subject}, ${reason}, ${hold?.bookingId ?? null}, ${hold?.fromName ?? null}, ${hold?.body ?? null} from delivery`
    },
    async held(id: string) {
      await purge()
      const rows = await sql`select address, booking_id as "bookingId", held_body as body from intake_rejects
        where id = ${id} and held_body is not null and received_at > now() - interval '30 minutes'`
      return rows[0] as { address: string; bookingId: string; body: string } | undefined
    },
    async discard(id: string) {
      await sql`delete from intake_rejects where id = ${id}`
    },
    purge,
    async list() {
      await purge()
      const rejects = await sql`select id, received_at as "receivedAt", address, subject, reason,
        booking_id as "bookingId", from_name as "fromName", held_body is not null as held
        from intake_rejects where held_body is not null or id in (
          select id from intake_rejects where held_body is null order by received_at desc, id limit 20
        ) order by received_at desc, id`
      const senders = await sql`select address, name, role from intake_senders order by address`
      return { senders, rejects }
    }
  }
}

export interface Database extends DocumentStore {
  intake?: ReturnType<typeof intakeStore>
  snapshotVersion?: () => string
  actions: {
    expire(scope: ActionScope, now: Date): Promise<void>
    insert(action: ActionRecord): Promise<void>
    setDueOn(
      id: string,
      actor: string,
      dueOn: string,
      cutoff: Date
    ): Promise<
      | { status: 'updated'; args: ActionRecord['args'] }
      | { status: 'missing' | 'forbidden' | 'used' | 'expired' | 'wrong_kind' }
    >
    decide(
      id: string,
      actor: string,
      decision: 'approved' | 'cancelled',
      now: Date,
      cutoff: Date,
      slackConversation?: string,
      /** Decides only while the stored due date is still this one. */
      shownDue?: string
    ): Promise<
      | { status: 'approved' | 'cancelled' | 'expired'; kind: ActionRecord['kind']; args: ActionRecord['args'] }
      | { status: 'missing' | 'forbidden' | 'used' | 'expired' | 'changed' }
    >
    finish(id: string, ok: boolean, result: string): Promise<void>
  }
  slackLinks?: {
    list(): Promise<Record<string, string>>
    set(member: string, profile: string | null): Promise<void>
    requester(id: string): Promise<{ conversation: string; requestedBy: string } | undefined>
  }
  connections?: ConnectionStore
  briefVisits?: BriefVisitStore
  /** The booking flow's records and the buyer's yes; absent in a bare test double. */
  flow?: FlowStore
  oauth?: OAuthStore
  chats?: ChatStore
  renovation?: RenovationStore
  /** Interior floor plans and unit mapping; absent in a bare test double. */
  layouts?: LayoutStore
  /** `select 1`; throws when the connection is down. */
  ping(): Promise<void>
  /**
   * Drops the cached snapshot. The methods below that write do it themselves;
   * a caller that writes with its own SQL (Add and Delete Demo Data) calls this.
   */
  forgetSnapshot(): void
  /** Simulation parameters, or `null` while the `seed` row is absent (pre-reset). */
  meta(): Promise<StoredMeta | null>
  getProjectSettings(): Promise<ProjectSettings | null>
  setProjectSettings(settings: ProjectSettings): Promise<void>
  sessionSecret(): Promise<string>
  /** Whether `bookings` has any row at all; boot uses it to tell an empty database from one whose `meta` row went missing. */
  hasBookings(): Promise<boolean>
  /** The case-derivation input: bookings, applications, events and tasks. */
  caseData(q?: SQL): Promise<CaseData>
  /**
   * Everything `GET /api/snapshot` returns, buyer IC and phone masked to their
   * last four digits; throws when the database is unseeded.
   */
  snapshot(): Promise<Snapshot>
  getBooking(id: string): Promise<Booking | null>
  getApplication(id: string): Promise<LoanApplication | null>
  getMessage(id: string): Promise<Message | null>
  getEvent(id: string): Promise<CaseEvent | null>
  messagesForBooking(bookingId: string): Promise<Message[]>
  eventsForMessage(messageId: string): Promise<CaseEvent[]>
  /** A booking's events in case order: by `occurredAt`, equal times in the order they were stored. */
  eventsForBooking(bookingId: string): Promise<CaseEvent[]>
  listPlaybooks(): Promise<Playbook[]>
  insertMessage(message: Message, deliveryId?: string): Promise<void | boolean>
  insertEvent(event: CaseEvent): Promise<void>
  /**
   * Stores a new bank application and the confirmed `loan_submitted` event that
   * carries its id, in one transaction: neither lands without the other. Throws
   * `OpenApplicationError` while the same bank (trimmed, any case) still holds
   * an undecided application on the booking; the check runs under a per-booking
   * lock, so a retried submission cannot slip in beside the first.
   */
  insertApplication(application: LoanApplication, submitted: CaseEvent): Promise<void>
  /**
   * Staff review of a Jev proposal: sets the status, records `reviewer` as
   * `verifiedBy`, and appends the change to `event_reviews`, all in one
   * transaction. `null` when there is no such event; throws `EventSettledError`
   * unless the event is a Jev proposal still waiting (`provisional` or
   * `disputed`, and not already `status`), so a stale screen never overturns a
   * settled update.
   */
  /** `unlinkedAt` (default: now) is when a dismissed document proposal's file goes back to unlinked, written in the same transaction. */
  reviewEvent(
    id: string,
    status: EvidenceStatus,
    reviewer: string,
    at: IsoDateTime,
    note?: string,
    unlinkedAt?: IsoDateTime
  ): Promise<CaseEvent | null>
  /**
   * Background intake uses 'if-empty' to leave any earlier decision untouched.
   * A manual re-read swaps a message's pending proposals (`provisional` or `disputed`) for
   * `proposal`, in one transaction serialised per message, so two re-reads at
   * once leave one proposal standing. Nothing is inserted once an event on the
   * message is confirmed, or when `proposal` is `null`; returns what was.
   */
  replaceProposal(messageId: string, proposal: CaseEvent | null, mode?: 'if-empty'): Promise<CaseEvent | null>
  insertTask(task: Task): Promise<Task>
  flagManagerTask(task: Task): Promise<Task>
  /**
   * Numbers and stores imported bookings in one transaction, each with the
   * event `bookedEvent` builds for it, records the batch under `batch.id`, and
   * returns the bookings as stored. Ids continue the generator's `BK-nnnn` run,
   * which stops short of the stories' `BK-9001`. Throws `UnitHeldError` when an
   * open booking already holds one of the units; the check runs under the same
   * lock as the insert, so two imports at once cannot both take a unit.
   */
  importBookings(
    batch: ImportBatch,
    drafts: BookingDraft[],
    bookedEvent: (booking: Booking) => CaseEvent
  ): Promise<Booking[]>
  /**
   * Removes an import's bookings, and everything cascading from them, as long
   * as none has moved on since: no update besides its booked event, no message,
   * no task, no bank application. Locks the bookings before that check, so a
   * staff update racing the undo either lands first (and is seen as "moved
   * on") or is blocked until this transaction ends and then fails its own
   * foreign key check, rather than being cascade-deleted after its own 200.
   * Stamps the import as undone by `undoneBy` at `undoneAt` and records a
   * `removed` snapshot of each booking (id, unit, project, buyer name, price,
   * no IC or phone); the import row itself stays. `null` when the import does
   * not exist or was already undone; throws `ImportMovedOnError` naming the
   * bookings that have moved on.
   */
  undoImport(id: string, undoneBy: string, undoneAt: IsoDateTime): Promise<{ removed: string[] } | null>
  canUndoImport(id: string, profile: StaffProfile): Promise<boolean>
  /** Removes a single untouched booking and records its minimal retention trace. */
  deleteBooking(id: string, removedBy: string, removedAt: IsoDateTime): Promise<boolean>
  /**
   * Sets a task's status and completion time, and the close-out's one-line
   * `result` (cleared unless given). With `followUp`, raises that open task in
   * the same transaction, deduplicated as `insertTask` does. A close-out (a
   * `result` or `followUp`) writes only while the task is still open, and
   * throws `TaskClosedError` when it no longer is.
   */
  updateTaskStatus(
    id: string,
    status: Task['status'],
    completedAt: IsoDateTime | null,
    result?: string | null,
    followUp?: Task | null
  ): Promise<Task | null>
  /** Latest `jev_answers` rows for `extract`, `next_action` and `signals`, for the snapshot. */
  latestJevAnswers(): Promise<JevAnswerRow[]>
  /** Total stored `jev_answers` rows: the real count behind the settings figure. */
  jevAnswerCount(): Promise<number>
  /** Exact-hash cache read, else the latest answer for the subject with `stale: true`. */
  jevGet(
    kind: JevAnswerRow['kind'],
    subjectId: string,
    inputHash: string
  ): Promise<{ answer: unknown; stale: boolean } | null>
  jevPut(entry: {
    kind: JevAnswerRow['kind']
    subjectId: string
    inputHash: string
    answer: unknown
    source: 'live' | 'precomputed'
    latencyMs: number | null
  }): Promise<void>
}

/** Who imported a sheet, and when; one row in `imports`. */
export interface ImportBatch {
  id: string
  /** The file name, when the browser sent one. */
  source: string | null
  reportedBy: string
  createdAt: IsoDateTime
}

/** An open booking already holds a unit the import would book. */
export class UnitHeldError extends Error {
  constructor(
    readonly unit: string,
    readonly holder: string
  ) {
    super(`unit ${unit} is already held by ${holder}`)
  }
}

/** Some of an import's bookings have moved on, so the batch cannot be undone. */
export class ImportMovedOnError extends Error {
  constructor(readonly bookingIds: string[]) {
    super(`${bookingIds.join(', ')} ${bookingIds.length === 1 ? 'has' : 'have'} had updates since the import`)
  }
}

/** A booking has transaction/progression evidence and must be retained. */
export class BookingMovedOnError extends Error {
  constructor(readonly bookingId: string) {
    super(`booking ${bookingId} has transaction or progression data and must be retained`)
  }
}

/** A manager's preview no longer matches the confirmed case responsibility. */
export class TaskAssignmentChangedError extends Error {
  constructor() {
    super('Case responsibility changed. Refresh the case before sending this follow-up.')
  }
}

/** A close-out reached a task that is no longer open, so it keeps the first one. */
export class TaskClosedError extends Error {
  constructor() {
    super('This task is already closed. Refresh to see its close-out.')
  }
}

/** The event is not a Jev proposal waiting for review; `event` is how it stands now. */
export class EventSettledError extends Error {
  constructor(readonly event: CaseEvent) {
    super(`event ${event.id} is not a proposal waiting for review`)
  }
}

/** The booking already holds a confirmed signing. */
export class SpaOnRecordError extends Error {
  constructor() {
    super(SPA_ON_RECORD)
  }
}

/** Refuses a second confirmed signing; the caller's transaction keeps the booking's row lock. */
async function oneSigning(tx: SQL, bookingId: string): Promise<void> {
  await tx`select id from bookings where id = ${bookingId} for update`
  const signed = await tx`select 1 from events
    where booking_id = ${bookingId} and kind = 'spa_signed' and status = 'confirmed' limit 1`
  if (signed.length > 0) throw new SpaOnRecordError()
}

/**
 * `reviewEvent` inside the caller's transaction, so a larger step (the buyer's yes in
 * `server/db/flow.ts`) can dismiss a waiting proposal and record its own event together.
 */
export async function reviewEventIn(
  tx: SQL,
  clock: () => Date,
  id: string,
  status: EvidenceStatus,
  reviewer: string,
  at: IsoDateTime,
  note?: string,
  unlinkedAt?: IsoDateTime
): Promise<CaseEvent | null> {
  // Serialize confirmed handoffs with manager routing before locking the event.
  await tx`select id from bookings where id = (select booking_id from events where id = ${id}) for update`
  // The row lock makes the check and the change one step: a second
  // review waits here, then sees the first one's result.
  const rows = await tx`select * from events where id = ${id} for update`
  if (rows.length === 0) return null
  const current = rowToEvent(rows[0])
  const pending =
    (current.source === 'jev' || current.source === 'document') &&
    (current.status === 'provisional' || current.status === 'disputed')
  if (!pending || current.status === status) throw new EventSettledError(current)
  if (current.kind === 'spa_signed' && status === 'confirmed') await oneSigning(tx, current.bookingId)
  const updated =
    await tx`update events set status = ${status}, verified_by = ${reviewer}, note = ${note ?? current.note}
      where id = ${id} returning *`
  await tx`insert into event_reviews ${tx({
    event_id: id,
    from_status: current.status,
    to_status: status,
    reviewer,
    at
  })}`
  // A dismissed document proposal sends its file back to unlinked, where the 72 h clock restarts.
  if (status === 'superseded' && rows[0].source_document_id != null) {
    await tx`update documents set booking_id = null, unlinked_at = ${unlinkedAt ?? clock().toISOString()}
        where id = ${rows[0].source_document_id} and removed_at is null`
  }
  return rowToEvent(updated[0])
}

/** The bank already holds an undecided application on the booking. */
export class OpenApplicationError extends Error {
  constructor(
    readonly bank: string,
    readonly applicationId: string
  ) {
    super(`${bank} already has application ${applicationId} waiting on this booking`)
  }
}

/** Advisory lock key that serialises imports, so two batches never draw the same booking numbers. */
const IMPORT_LOCK = 20_260_918
/**
 * First keys of the two-key advisory locks (a key space apart from the
 * import's one-key lock); the second key hashes the message or booking id.
 */
const MESSAGE_LOCK = 20_260_919
const BOOKING_APPLICATIONS_LOCK = 20_260_920
/** One-key advisory locks that serialise the delete-then-insert replaces of renovation packages and layout mappings. */
const RENOVATION_LOCK = 20_260_921
export const LAYOUTS_LOCK = 20_260_922
/** Highest imported booking number; the story fixtures start at `BK-9001`. */
const LAST_IMPORT_NUMBER = 8999

/** An event as an `events` row. */
function eventRow(event: CaseEvent) {
  return {
    id: event.id,
    booking_id: event.bookingId,
    application_id: event.applicationId,
    track: event.track,
    kind: event.kind,
    occurred_at: event.occurredAt,
    recorded_at: event.recordedAt,
    reported_by: event.reportedBy,
    verified_by: event.verifiedBy,
    status: event.status,
    source: event.source,
    message_id: event.messageId,
    document: event.document,
    note: event.note,
    target_desk: event.targetDesk ?? null
  }
}

/**
 * Marks a snapshot answer as served from the store, fresh or stale against the
 * subject's current state (the caller has already worked that out).
 */
function cached<T extends { meta?: JevMeta }>(answer: unknown, stale: boolean): T {
  const parsed = answer as T
  return { ...parsed, meta: { source: 'cache', stale, latencyMs: parsed.meta?.latencyMs ?? null } }
}

/**
 * How long a cached snapshot may be served without a write through these
 * methods. Only a write made elsewhere (another server on the same database)
 * waits this long to show.
 */
export const SNAPSHOT_TTL_MS = 10_000
const FORECAST_LOCK_RETRY_LIMIT_MS = 15_000

/** Methods that only read; every other method forgets the cached snapshot once it settles. */
const SNAPSHOT_READS: ReadonlySet<keyof Database> = new Set<keyof Database>([
  'ping',
  'forgetSnapshot',
  'meta',
  'caseData',
  'getProjectSettings',
  'sessionSecret',
  'hasBookings',
  'jevAnswerCount',
  'snapshot',
  'snapshotVersion',
  'getBooking',
  'getApplication',
  'getMessage',
  'getEvent',
  'messagesForBooking',
  'eventsForMessage',
  'eventsForBooking',
  'listPlaybooks',
  'canUndoImport',
  // Documents are not in the snapshot; only the two methods that write events change it.
  'insertDocument',
  'getDocument',
  'getDocumentBytes',
  'linkedDocumentsBySha',
  'documentsForBooking',
  'setDocumentRead',
  'dismissDocument',
  'setDocumentWaiting',
  'waitingDocuments',
  'purgeUnlinkedDocuments',
  'jevGet'
])

export function createDatabase(sql: SQL, clock: () => Date = () => new Date()): Database {
  const today = () => todayInMalaysia(clock())
  const meta = async () => rowsToMeta(await sql`select key, value from meta`)

  const caseData = async (q: SQL = sql): Promise<CaseData> => {
    // Equal times keep the order the rows were stored in (`seq`), which is the order they were entered in.
    const reads = [
      () => q`select * from bookings order by id`,
      () => q`select * from loan_applications order by id`,
      () => q`select * from events order by occurred_at, seq`,
      () => q`select * from tasks order by created_at, id`
    ]
    // Inside a transaction the reads go one after another: bun 1.3.14 can lose the reply of the last of several
    // pipelined queries on one transaction connection and hang the transaction (seen in CI, not on bun 1.4).
    type Rows = Record<string, unknown>[]
    const rows: Rows[] = []
    if (q === sql) rows.push(...(await Promise.all(reads.map((r) => r()))))
    else for (const r of reads) rows.push(await r())
    const [bookings, applications, events, tasks] = rows as [Rows, Rows, Rows, Rows]
    return {
      bookings: bookings.map(rowToBooking),
      applications: applications.map(rowToApplication),
      events: events.map(rowToEvent),
      tasks: tasks.map(rowToTask)
    }
  }

  const latestJevAnswers = async () => {
    const rows = await sql`select distinct on (kind, subject_id) kind, subject_id, input_hash, answer
      from jev_answers
      where kind in ('extract', 'next_action', 'signals')
      order by kind, subject_id, created_at desc`
    return rows.map(rowToJevAnswer)
  }

  const modelFromMeta = async (): Promise<ForecastModel | null> => {
    const rows = await sql`select value from meta where key = ${FORECAST_MODEL_KEY}`
    if (!rows.length) return null
    try {
      const parsed = jsonb<unknown>(rows[0]!.value)
      return isForecastModel(parsed) ? parsed : null
    } catch {
      return null
    }
  }

  const forecastModel = async (referenceDate: string): Promise<ForecastModel> => {
    // A model built for another day is stale however young it is: asOf moves with the Malaysia day.
    const stale = (m: ForecastModel | null) => forecastModelExpired(m, clock().getTime()) || m?.asOf !== referenceDate
    const retryDeadline = Date.now() + FORECAST_LOCK_RETRY_LIMIT_MS
    let delayMs = 20
    while (true) {
      const cachedModel = await modelFromMeta()
      if (!stale(cachedModel)) return cachedModel!

      const refreshed = await sql.begin(async (tx) => {
        // Avoid parking pooled transactions behind another refresh or reset.
        // On contention, commit before retrying and rechecking persisted rates.
        const lockRows = await tx`select pg_try_advisory_xact_lock(20_260_917) as acquired`
        if (!lockRows[0]?.acquired) return null

        // Shared with addDemoData/deleteDemoData: rebuild from the post-reset
        // corpus if either reset action was in progress when this read began.
        const lockedRows = await tx`select value from meta where key = ${FORECAST_MODEL_KEY}`
        let lockedModel: ForecastModel | null = null
        if (lockedRows.length) {
          try {
            const parsed = jsonb<unknown>(lockedRows[0]!.value)
            lockedModel = isForecastModel(parsed) ? parsed : null
          } catch {
            lockedModel = null
          }
        }
        const refreshedAt = clock()
        if (!stale(lockedModel)) return lockedModel!
        // Load corpus only once the lock is held; never promote an earlier
        // pre-lock snapshot to the authoritative weekly rate model.
        const bookings = await tx`select * from bookings order by id`
        const applications = await tx`select * from loan_applications order by id`
        const events = await tx`select * from events order by occurred_at, seq`
        const next = new Date(refreshedAt.getTime() + FORECAST_MODEL_TTL_MS)
        const aggregate = buildForecastModel(
          {
            bookings: bookings.map(rowToBooking),
            applications: applications.map(rowToApplication),
            events: events.map(rowToEvent)
          },
          referenceDate,
          refreshedAt.toISOString(),
          next.toISOString()
        )
        await tx`insert into meta (key, value) values (${FORECAST_MODEL_KEY}, ${JSON.stringify(aggregate)}::text::jsonb)
          on conflict (key) do update set value = excluded.value`
        return aggregate
      })
      if (refreshed) return refreshed
      if (Date.now() >= retryDeadline) throw new Error('timed out waiting to refresh the weekly forecast model')
      await new Promise((resolve) => setTimeout(resolve, delayMs))
      delayMs = Math.min(delayMs * 2, 500)
    }
  }

  const assembleSnapshot = async (): Promise<Snapshot> => {
    const day = today()
    const [metaRow, data, messageRows, playbooks, answers, settingsRows] = await Promise.all([
      meta(),
      caseData(),
      sql`select * from messages order by sent_at, id`,
      sql`select * from playbooks order by id`,
      latestJevAnswers(),
      sql`select value from meta where key = 'project_settings'`
    ])
    const model = await forecastModel(day)
    const messages = messageRows.map(rowToMessage)

    // One summarizeCases pass for the whole snapshot, then compare each
    // next_action/signals answer's stored hash against the hash of the
    // subject's current state: the same job state builders and question
    // version the live jobs.ts path hashes, so a match here means the cached
    // answer is still what Jev would say today. extract is keyed by an
    // immutable message, so a cached extraction can never go stale.
    const summaries = new Map<string, CaseSummary>(summarizeCases(data, day).map((s) => [s.bookingId, s]))
    const messagesByBooking = new Map<string, Message[]>()
    for (const message of messages) {
      const forBooking = messagesByBooking.get(message.bookingId)
      if (forBooking) forBooking.push(message)
      else messagesByBooking.set(message.bookingId, [message])
    }

    const extractions: Snapshot['extractions'] = []
    const signals: Snapshot['signals'] = []
    const nextActions: Snapshot['nextActions'] = []
    for (const row of answers) {
      if (row.kind === 'extract') {
        extractions.push(cached(row.answer, false))
      } else if (row.kind === 'next_action') {
        const summary = summaries.get(row.subjectId)
        const recentMessages = messagesByBooking.get(row.subjectId) ?? []
        const currentHash = summary
          ? jevInputHash('next_action', nextActionJob({ summary, recentMessages }).state, QUESTION_VERSION.next_action)
          : null
        nextActions.push(reviewBeforeMoreBanks(cached(row.answer, currentHash !== row.inputHash)))
      } else if (row.kind === 'signals') {
        const bookingMessages = messagesByBooking.get(row.subjectId) ?? []
        const currentHash = jevInputHash(
          'signals',
          signalsJob({ bookingId: row.subjectId, messages: bookingMessages }).state,
          QUESTION_VERSION.signals
        )
        signals.push(cached(row.answer, currentHash !== row.inputHash))
      }
    }
    return {
      ...data,
      bookings: data.bookings.map(withMaskedContact),
      // referenceDate is today; the day the demo data was seeded for is demoDatedTo, absent once it is deleted.
      meta: metaRow
        ? { ...metaRow, referenceDate: day, demoDatedTo: metaRow.referenceDate }
        : { seed: 0, referenceDate: day, resetAt: null },
      forecastModel: model,
      // The layout the Sales Chart draws; a stored record that no longer reads falls back to the demo's.
      projectSettings:
        (settingsRows.length ? normalizeProjectSettings(jsonb<ProjectSettings>(settingsRows[0]!.value)) : null) ??
        DEFAULT_PROJECT_SETTINGS,
      messages,
      playbooks: playbooks.map(rowToPlaybook),
      extractions,
      signals,
      nextActions
    }
  }
  const snapshots = cacheSnapshot(assembleSnapshot, SNAPSHOT_TTL_MS)
  let snapshotDay = ''
  let version = crypto.randomUUID()
  function forgetSnapshot() {
    snapshots.forget()
    version = crypto.randomUUID()
  }

  /**
   * Writes one open task inside `tx`, serialised per booking, action and owner,
   * or returns the open task it would duplicate. A manager flag is checked
   * against the case first and marks the duplicate instead; see `flagManagerTask`.
   */
  const writeTask = async (tx: SQL, task: Task): Promise<Task> => {
    const roleKey = task.ownerRole === 'sales' ? 'sales_admin' : task.ownerRole
    await tx`select pg_advisory_xact_lock(20260927, hashtext(${`${task.bookingId}:${task.action}:${roleKey}:${task.ownerName}`}))`
    if (task.managerFlaggedBy) {
      const rows = await tx`select * from bookings where id = ${task.bookingId} for update`
      if (!rows.length) throw new TaskAssignmentChangedError()
      const booking = rowToBooking(rows[0])
      const applications = (await tx`select * from loan_applications where booking_id = ${task.bookingId}`).map(
        rowToApplication
      )
      const events = (await tx`select * from events where booking_id = ${task.bookingId} order by seq`).map(rowToEvent)
      const summary = summarizeCases({ bookings: [booking], applications, events, tasks: [] }, today())[0]
      const recipient = summary ? currentCaseAssignee(booking, summary) : null
      const expectedRole =
        recipient?.persona === 'legal-admin'
          ? 'legal'
          : recipient?.persona === 'loan-admin'
            ? 'loan_admin'
            : 'sales_admin'
      if (
        !recipient ||
        recipient.name !== task.ownerName ||
        expectedRole !== roleKey ||
        ballInCourt(summary).nextMove !== task.action
      )
        throw new TaskAssignmentChangedError()
    }
    const existing = await tx`select * from tasks where booking_id = ${task.bookingId}
      and action = ${task.action} and (owner_role = ${task.ownerRole} or (${roleKey === 'sales_admin'} and owner_role in ('sales', 'sales_admin')))
      and owner_name = ${task.ownerName} and status = 'open' order by created_at, id limit 1 for update`
    if (existing.length) {
      let row = existing[0]!
      // The earlier due date wins: a second request for the same step with an earlier day moves the open task
      // (and its title) there; a later day leaves the open task as it is. Under the lock, so parallel ones agree.
      // A snooze is the exception: it always moves the open task to the day chosen, so the case leaves the queue.
      const snooze = task.title.startsWith('Snoozed:')
      if (
        snooze ? task.dueOn !== rowToTask(row).dueOn || task.title !== row.title : task.dueOn < rowToTask(row).dueOn
      ) {
        const moved = await tx`update tasks set due_on = ${task.dueOn}::date, title = ${task.title}
          where id = ${row.id} returning *`
        row = moved[0]!
      }
      if (!task.managerFlaggedBy || row.manager_flagged_by) return rowToTask(row)
      // The reused task keeps its own created_at; the flag's time is when the Manager sent it.
      const updated = await tx`update tasks set manager_flagged_by = ${task.managerFlaggedBy},
        manager_flagged_at = ${task.createdAt}, due_on = least(due_on, ${task.dueOn}::date)
        where id = ${row.id} returning *`
      return rowToTask(updated[0]!)
    }
    const rows = await tx`insert into tasks ${tx({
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
    })} returning *`
    return rowToTask(rows[0]!)
  }

  const database: Database = {
    actions: {
      async expire({ requestedBy, channel, conversation }, now) {
        await sql`update assistant_actions set status='expired', decided_at=${now}
          where requested_by=${requestedBy} and channel=${channel} and conversation=${conversation} and status='pending'`
      },
      async insert({ id, kind, args, bookingId, requestedBy, channel, conversation, createdAt }) {
        await sql`insert into assistant_actions (id,kind,args,booking_id,requested_by,channel,conversation,created_at)
          values (${id},${kind},${JSON.stringify(args)}::text::jsonb,${bookingId},${requestedBy},${channel},${conversation},${createdAt})`
      },
      async setDueOn(id, actor, dueOn, cutoff) {
        const [row] = await sql`update assistant_actions set args=jsonb_set(args, '{dueOn}', to_jsonb(${dueOn}::text))
          where id=${id} and requested_by=${actor} and channel='web'
            and kind='propose_add_task' and status='pending' and created_at > ${cutoff}
          returning args`
        if (row) return { status: 'updated', args: jsonb<Record<string, string>>(row.args) }
        const [existing] = await sql`select status,requested_by,kind,channel,created_at <= ${cutoff} as past
          from assistant_actions where id=${id}`
        if (!existing) return { status: 'missing' }
        if (existing.requested_by !== actor || existing.channel !== 'web') return { status: 'forbidden' }
        if (existing.kind !== 'propose_add_task') return { status: 'wrong_kind' }
        if (existing.status === 'expired' || (existing.status === 'pending' && existing.past))
          return { status: 'expired' }
        return { status: 'used' }
      },
      async decide(id, actor, decision, now, cutoff, slackConversation, shownDue) {
        const [row] = await sql`update assistant_actions set
          status=case when created_at <= ${cutoff} then 'expired' else ${decision} end,
          decided_at=${now}, decided_by=case when created_at <= ${cutoff} then null else ${actor} end
          where id=${id} and requested_by=${actor} and status='pending'
            and ${
              slackConversation
                ? sql`channel='slack' and conversation=${slackConversation}
              and exists(select 1 from slack_links where member_id=split_part(conversation,':',2) and profile_id=${actor})`
                : sql`channel='web'`
            } ${shownDue === undefined ? sql`` : sql`and args->>'dueOn'=${shownDue}`} returning status,kind,args`
        if (row) return { status: row.status, kind: row.kind, args: jsonb<Record<string, string>>(row.args) }
        const [existing] = await sql`select status,requested_by,channel,args->>'dueOn' as due
          from assistant_actions where id=${id}`
        if (!existing) return { status: 'missing' }
        if (existing.requested_by !== actor) return { status: 'forbidden' }
        if (existing.status === 'pending')
          return { status: shownDue !== undefined && existing.channel === 'web' ? 'changed' : 'forbidden' }
        return { status: existing.status === 'expired' ? 'expired' : 'used' }
      },
      async finish(id, ok, result) {
        await sql`update assistant_actions set status=${ok ? 'approved' : 'failed'}, result=${result} where id=${id} and status='approved'`
      }
    },
    ...documentMethods(sql, { eventRow, rowToEvent, caseData, clock }),
    slackLinks: {
      async list() {
        const rows = await sql`select member_id,profile_id from slack_links order by member_id`
        return Object.fromEntries(
          rows.map((row: { member_id: string; profile_id: string }) => [row.member_id, row.profile_id])
        )
      },
      async set(member, profile) {
        if (profile === null) await sql`delete from slack_links where member_id=${member}`
        else
          await sql`insert into slack_links(member_id,profile_id) values (${member},${profile})
          on conflict(member_id) do update set profile_id=excluded.profile_id`
      },
      async requester(id) {
        const [row] =
          await sql`select conversation,requested_by from assistant_actions where channel='slack' and id=${id}`
        return row && { conversation: row.conversation, requestedBy: row.requested_by }
      }
    },
    flow: createFlowStore(sql, {
      eventRow,
      reviewEventIn: (tx, ...a) => reviewEventIn(tx, clock, ...a),
      lock: BOOKING_APPLICATIONS_LOCK
    }),
    connections: createConnectionStore(sql),
    briefVisits: createBriefVisitStore(sql),
    oauth: createOAuthStore(sql),
    chats: createChatStore(sql),
    async ping() {
      await sql`select 1`
    },

    async hasBookings() {
      const rows = await sql`select exists(select 1 from bookings) as any`
      return Boolean(rows[0]?.any)
    },

    renovation: {
      async list() {
        const rows = await sql`select * from renovation_packages order by price_rm, id`
        return rows.map((r: Record<string, unknown>) => ({
          id: r.id as string,
          name: r.name as string,
          priceRm: Number(r.price_rm),
          packId: r.pack_id as string,
          finishId: r.finish_id as string
        }))
      },
      async replace(packages) {
        await sql.begin(async (tx) => {
          await tx`select pg_advisory_xact_lock(${RENOVATION_LOCK})`
          await tx`delete from renovation_packages`
          for (const p of packages)
            await tx`insert into renovation_packages (id, name, price_rm, pack_id, finish_id)
              values (${p.id}, ${p.name}, ${p.priceRm}, ${p.packId}, ${p.finishId})`
        })
        database.forgetSnapshot()
      },
      async setBookingPackage(bookingId, packageId) {
        const rows =
          await sql`update bookings set renovation_package_id = ${packageId} where id = ${bookingId} returning id`
        database.forgetSnapshot()
        return rows.length > 0
      }
    },

    layouts: {
      async listPlans() {
        const rows =
          await sql`select name, filename, uploaded_at, jsonb_array_length((case when jsonb_typeof(plan) = 'string' then (plan #>> '{}')::jsonb else plan end)->'rooms') as rooms
          from layout_plans order by name`
        return rows.map((r: Record<string, unknown>) => ({
          name: r.name as string,
          filename: r.filename as string,
          uploadedAt: new Date(r.uploaded_at as string).toISOString(),
          rooms: Number(r.rooms)
        }))
      },
      async getPlan(name) {
        const rows = await sql`select plan from layout_plans where name = ${name}`
        return rows.length ? jsonb<PlanJson>(rows[0]!.plan) : null
      },
      async setPlan(name, filename, plan) {
        await sql`insert into layout_plans (name, plan, filename, uploaded_at)
          values (${name}, ${JSON.stringify(plan)}::text::jsonb, ${filename}, now())
          on conflict (name) do update set plan = excluded.plan, filename = excluded.filename, uploaded_at = excluded.uploaded_at`
      },
      async getRules() {
        const rows =
          await sql`select block, from_unit, to_unit, layout from unit_layouts where source = 'settings' order by id`
        return rows.map((r: Record<string, unknown>) => ({
          block: r.block as string,
          from: r.from_unit as string,
          to: r.to_unit as string,
          layout: r.layout as string
        }))
      },
      async setRules(rules) {
        await sql.begin(async (tx) => {
          await tx`select pg_advisory_xact_lock(${LAYOUTS_LOCK})`
          await tx`delete from unit_layouts where source = 'settings'`
          for (const r of rules)
            await tx`insert into unit_layouts (source, block, from_unit, to_unit, layout)
              values ('settings', ${r.block}, ${r.from}, ${r.to}, ${r.layout})`
        })
      },
      async getSiteUnits() {
        const rows = await sql`select unit, layout from unit_layouts where source = 'site-plan' order by id`
        return rows.map((r: Record<string, unknown>) => ({
          unit: r.unit as string,
          layout: r.layout as string,
          outline: []
        }))
      },
      async setSiteUnits(units) {
        await sql.begin(async (tx) => {
          await tx`select pg_advisory_xact_lock(${LAYOUTS_LOCK})`
          await tx`delete from unit_layouts where source = 'site-plan'`
          for (const u of units)
            await tx`insert into unit_layouts (source, unit, layout) values ('site-plan', ${u.unit}, ${u.layout})`
        })
      }
    },
    meta,
    async getProjectSettings() {
      const rows = await sql`select value from meta where key = 'project_settings'`
      return rows.length ? jsonb<ProjectSettings>(rows[0]!.value) : null
    },
    async setProjectSettings(settings) {
      await sql`insert into meta (key, value) values ('project_settings', ${JSON.stringify(settings)}::text::jsonb)
        on conflict (key) do update set value = excluded.value`
    },
    async sessionSecret() {
      await sql`insert into meta (key, value) values ('session_secret', to_jsonb(${crypto.randomUUID() + crypto.randomUUID()}::text))
        on conflict (key) do nothing`
      const rows = await sql`select value from meta where key = 'session_secret'`
      return jsonb<string>(rows[0]?.value)
    },
    caseData,
    latestJevAnswers,

    async jevAnswerCount() {
      const rows = await sql`select count(*)::int as n from jev_answers`
      return (rows[0]?.n as number | undefined) ?? 0
    },

    snapshot: () => {
      // The cached snapshot says what day it is, so a new Malaysia day drops it.
      const day = today()
      if (snapshotDay !== day) {
        snapshots.forget()
        snapshotDay = day
      }
      return snapshots.get()
    },
    forgetSnapshot,
    // The day is part of it, so an open page reads the new day soon after midnight.
    snapshotVersion: () => `${version}:${today()}`,
    intake: intakeStore(sql),

    async getBooking(id) {
      const rows = await sql`select * from bookings where id = ${id}`
      return rows.length ? rowToBooking(rows[0]) : null
    },

    async getApplication(id) {
      const rows = await sql`select * from loan_applications where id = ${id}`
      return rows.length ? rowToApplication(rows[0]) : null
    },

    async getMessage(id) {
      const rows = await sql`select * from messages where id = ${id}`
      return rows.length ? rowToMessage(rows[0]) : null
    },

    async getEvent(id) {
      const rows = await sql`select * from events where id = ${id}`
      return rows.length ? rowToEvent(rows[0]) : null
    },

    async messagesForBooking(bookingId) {
      const rows = await sql`select * from messages where booking_id = ${bookingId} order by sent_at, id`
      return rows.map(rowToMessage)
    },

    async eventsForMessage(messageId) {
      const rows = await sql`select * from events where message_id = ${messageId} order by seq`
      return rows.map(rowToEvent)
    },

    async eventsForBooking(bookingId) {
      const rows = await sql`select * from events where booking_id = ${bookingId} order by occurred_at, seq`
      return rows.map(rowToEvent)
    },

    async listPlaybooks() {
      const rows = await sql`select * from playbooks order by id`
      return rows.map(rowToPlaybook)
    },

    async insertMessage(message, deliveryId) {
      const row = {
        channel: message.channel ?? 'manual',
        id: message.id,
        booking_id: message.bookingId,
        sender_role: message.senderRole,
        sender_name: message.senderName,
        language: message.language,
        sent_at: message.sentAt,
        body: message.body,
        origin: message.origin
      }
      if (!deliveryId) {
        await sql`insert into messages ${sql(row)}`
        return
      }
      return sql.begin(async (tx) => {
        // Provider IDs are hex digests. A Manager consumes the original hold
        // instead of trying to claim the same delivery a second time.
        if (deliveryId.startsWith('held:')) {
          const [held] = await tx`delete from intake_rejects
            where id = ${deliveryId.slice(5)} and booking_id = ${message.bookingId}
            and held_body = ${message.body} and received_at > clock_timestamp() - interval '30 minutes'
            returning address`
          if (!held) return false
          await tx`insert into intake_senders (address, name, role)
            values (${held.address}, ${message.senderName}, ${message.senderRole})
            on conflict (address) do update set name = excluded.name, role = excluded.role`
        } else {
          const claimed =
            await tx`insert into intake_deliveries values (${deliveryId}) on conflict do nothing returning message_id`
          if (!claimed.length) return false
        }
        await tx`insert into messages ${tx(row)}`
        return true
      })
    },

    async insertEvent(event) {
      await sql.begin(async (tx) => {
        if (event.kind === 'spa_signed' && event.status === 'confirmed') await oneSigning(tx, event.bookingId)
        await tx`insert into events ${tx(eventRow(event))}`
      })
    },

    async insertApplication(application, submitted) {
      await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(${BOOKING_APPLICATIONS_LOCK}::int, hashtext(${application.bookingId}))`
        // Still with the bank: no confirmed decision, and the buyer has not
        // withdrawn (which leaves an undecided application withdrawn). A bank
        // that rejected can be sent the case again.
        const open = await tx`select a.id, a.bank from loan_applications a
          where a.booking_id = ${application.bookingId}
            and lower(trim(a.bank)) = lower(trim(${application.bank}))
            and not exists (select 1 from events e where e.application_id = a.id
              and e.status = 'confirmed' and e.kind in ('loan_approved', 'loan_rejected'))
            and not exists (select 1 from events w where w.booking_id = a.booking_id
              and w.status = 'confirmed' and w.kind = 'buyer_withdrew')
          order by a.id limit 1`
        if (open.length > 0) throw new OpenApplicationError(String(open[0].bank), String(open[0].id))
        await tx`insert into loan_applications ${tx({
          id: application.id,
          booking_id: application.bookingId,
          bank: application.bank,
          banker: application.banker
        })}`
        await tx`insert into events ${tx(eventRow(submitted))}`
      })
    },

    async reviewEvent(id, status, reviewer, at, note, unlinkedAt) {
      return sql.begin((tx) => reviewEventIn(tx, clock, id, status, reviewer, at, note, unlinkedAt))
    },

    async replaceProposal(messageId, proposal, mode) {
      return sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(${MESSAGE_LOCK}::int, hashtext(${messageId}))`
        if (mode === 'if-empty') {
          const existing = await tx`select 1 from events where message_id = ${messageId} limit 1`
          if (existing.length) return null
        } else {
          await tx`update events set status = 'superseded'
            where message_id = ${messageId} and status in ('provisional', 'disputed')`
          const confirmed = await tx`select 1 from events
            where message_id = ${messageId} and status = 'confirmed' limit 1`
          if (confirmed.length) return null
        }
        if (!proposal) return null
        await tx`insert into events ${tx(eventRow(proposal))}`
        return proposal
      })
    },

    async insertTask(task) {
      return this.flagManagerTask(task)
    },

    async flagManagerTask(task) {
      return sql.begin((tx) => writeTask(tx, task))
    },

    async importBookings(batch, drafts, bookedEvent) {
      return sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(${IMPORT_LOCK})`
        // Under the lock, so a concurrent import's bookings are already visible
        // here. Matches `unitKey`; a cancelled or lapsed booking frees its unit.
        const keys = drafts.map((d) => unitKey(d.project, d.unit))
        const held = await tx`select b.id, b.unit from bookings b
          where lower(trim(b.project)) || '|' || upper(trim(b.unit)) in ${tx(keys)}
            and not exists (select 1 from events e where e.booking_id = b.id
              and e.status = 'confirmed' and e.kind in ('cancelled', 'lapsed'))
          order by b.id limit 1`
        if (held.length > 0) throw new UnitHeldError(String(held[0].unit), String(held[0].id))

        // Never reuse a number: an undo deletes the bookings, so `bookings`
        // alone would let a later import land on the same `BK-nnnn` an undone
        // one already used, pointing the old import's `booking_ids` (and its
        // `removed` snapshot) at a different buyer. `imports.booking_ids`
        // keeps every id an import ever assigned, undone or not (it is never
        // deleted, see `imports` in schema.sql), so the floor is the higher
        // of the two.
        const rows = await tx`select greatest(
            140,
            coalesce((select max(substring(b.id from 4)::int) from bookings b where b.id ~ '^BK-[0-8][0-9]{3}$'), 0),
            coalesce((select max(substring(x from 4)::int) from imports i, unnest(i.booking_ids) x
              where x ~ '^BK-[0-8][0-9]{3}$'), 0)
          )::int as n`
        const last = (rows[0]?.n as number | undefined) ?? 0
        if (last + drafts.length > LAST_IMPORT_NUMBER) throw new Error('no booking numbers left below BK-9000')
        const bookings: Booking[] = drafts.map((draft, i) => ({
          id: `BK-${String(last + i + 1).padStart(4, '0')}`,
          ...draft,
          createdAt: batch.createdAt
        }))
        await tx`insert into bookings ${tx(
          bookings.map((b) => ({
            id: b.id,
            project: b.project,
            unit: b.unit,
            price_rm: b.priceRm,
            booking_date: b.bookingDate,
            created_at: b.createdAt,
            buyer: b.buyer,
            sales_owner: b.salesOwner,
            loan_owner: b.loanOwner,
            legal_firm: b.legalFirm,
            financing: b.financing ?? null,
            bank_applied: b.bankApplied ?? null,
            pre_approval: b.preApproval ?? null
          }))
        )}`
        await tx`insert into events ${tx(
          bookings.map(bookedEvent).map((e) => ({
            id: e.id,
            booking_id: e.bookingId,
            application_id: e.applicationId,
            track: e.track,
            kind: e.kind,
            occurred_at: e.occurredAt,
            recorded_at: e.recordedAt,
            reported_by: e.reportedBy,
            verified_by: e.verifiedBy,
            status: e.status,
            source: e.source,
            message_id: e.messageId,
            document: e.document,
            note: e.note
          }))
        )}`
        await tx`insert into imports ${tx({
          id: batch.id,
          source: batch.source,
          reported_by: batch.reportedBy,
          created_at: batch.createdAt,
          // Booking ids are generated above (`BK-nnnn`), so the literal needs no escaping.
          booking_ids: `{${bookings.map((b) => b.id).join(',')}}`
        })}`
        return bookings
      })
    },

    async canUndoImport(id, profile) {
      const context = createAssignmentAccessContext(await this.caseData(), today())
      const rows = await sql`select b.* from imports i
        cross join unnest(i.booking_ids) as imported(booking_id)
        join bookings b on b.id = imported.booking_id
        where i.id = ${id} and i.undone_at is null`
      return (
        rows.length > 0 &&
        rows.every((row: Record<string, unknown>) => canAccessBooking(rowToBooking(row), profile, context))
      )
    },

    async undoImport(id, undoneBy, undoneAt) {
      return sql.begin(async (tx) => {
        const rows = await tx`select booking_ids from imports where id = ${id} and undone_at is null for update`
        if (rows.length === 0) return null
        const ids = rows[0].booking_ids as string[]
        // Locks the bookings *before* checking whether any has moved on. A
        // staff update that references one of these ids either finishes and
        // commits first (this select then blocks until it does, and sees it
        // in the check below) or starts after this lock and blocks on its own
        // foreign key check until this transaction ends: at which point the
        // booking is gone and that insert fails with a foreign key violation
        // instead of the row being cascade-deleted out from under a request
        // that already got a 200 (the catch-all in app.ts turns that failure
        // into a 409).
        await tx`select id from bookings where id in ${tx(ids)} order by id for update`
        // The import wrote one booked event per booking; any other event,
        // a second booked one included, is activity since.
        const moved = await tx`select b.id from bookings b where b.id in ${tx(ids)} and (
            (select count(*) from events e where e.booking_id = b.id) > 1
            or exists (select 1 from events e where e.booking_id = b.id and e.kind <> 'booked')
            or exists (select 1 from messages m where m.booking_id = b.id)
            or exists (select 1 from tasks t where t.booking_id = b.id)
            or exists (select 1 from loan_applications a where a.booking_id = b.id)
            or exists (select 1 from flow_records f where f.booking_id = b.id)
          ) order by b.id`
        if (moved.length > 0) throw new ImportMovedOnError(moved.map((r: Record<string, unknown>) => String(r.id)))
        // A retention snapshot of what is being removed (docs/TRD.md, Data Retention):
        // kept on the import row forever, with no IC or phone, so the trace
        // an undo leaves behind still names a real booking and buyer even
        // after the row itself, and its `BK-nnnn` number, are gone for good.
        const removedRows = await tx`select id, unit, project, price_rm, buyer ->> 'name' as buyer_name
          from bookings where id in ${tx(ids)} order by id`
        const removed = removedRows.map((r: Record<string, unknown>) => ({
          id: String(r.id),
          unit: String(r.unit),
          project: String(r.project),
          buyerName: String(r.buyer_name),
          priceRm: Number(r.price_rm)
        }))
        // Events cascade from bookings; cached Jev answers are keyed by booking id
        // and would otherwise greet the next booking to reuse the number.
        await tx`delete from jev_answers where subject_id in ${tx(ids)}`
        await dropTurnsOf(tx, ids)
        await tx`delete from bookings where id in ${tx(ids)}`
        await tx`update imports set undone_at = ${undoneAt}, undone_by = ${undoneBy},
          removed = ${JSON.stringify(removed)}::text::jsonb where id = ${id}`
        return { removed: ids }
      })
    },

    async deleteBooking(id, removedBy, removedAt) {
      return sql.begin(async (tx) => {
        const rows = await tx`select id, unit, project, price_rm, buyer ->> 'name' as buyer_name
          from bookings where id = ${id} for update`
        if (rows.length === 0) return false
        const activity = await tx`select b.id from bookings b where b.id = ${id} and (
          b.demo_seed
          or
          (select count(*) from events e where e.booking_id = b.id) > 1
          or exists (select 1 from events e where e.booking_id = b.id and e.kind <> 'booked')
          or exists (select 1 from messages m where m.booking_id = b.id)
          or exists (select 1 from tasks t where t.booking_id = b.id)
          or exists (select 1 from loan_applications a where a.booking_id = b.id)
          or exists (select 1 from jev_answers j where j.subject_id = b.id and not j.demo_seed)
          or exists (select 1 from events e join event_reviews r on r.event_id = e.id where e.booking_id = b.id)
          or exists (select 1 from documents d where d.booking_id = b.id)
          or exists (select 1 from flow_records f where f.booking_id = b.id)
        )`
        if (activity.length > 0) throw new BookingMovedOnError(id)
        const booking = rows[0]
        await tx`insert into booking_removals (booking_id, unit, project, buyer_name, price_rm, removed_by, removed_at)
          values (${id}, ${booking.unit}, ${booking.project}, ${booking.buyer_name}, ${booking.price_rm}, ${removedBy}, ${removedAt})`
        await tx`delete from jev_answers where subject_id = ${id} and demo_seed`
        await dropTurnsOf(tx, [id])
        await tx`delete from bookings where id = ${id}`
        return true
      })
    },

    async updateTaskStatus(id, status, completedAt, result = null, followUp = null) {
      const closeOut = result != null || followUp != null
      return sql.begin(async (tx) => {
        // The open check sits in the update itself: a second close-out waits
        // on the first one's row lock, then finds the task closed and changes
        // nothing, so the first result and its one follow-up stand.
        const rows = await tx`update tasks set status = ${status}, completed_at = ${completedAt}, result = ${result}
          where id = ${id} and (${!closeOut} or status = 'open') returning *`
        if (!rows.length) {
          if (closeOut && (await tx`select 1 from tasks where id = ${id}`).length) throw new TaskClosedError()
          return null
        }
        // The follow-up lands with the close-out or not at all, so a failed
        // write never leaves a closed task with no next date.
        if (followUp) await writeTask(tx, followUp)
        return rowToTask(rows[0])
      })
    },

    async jevGet(kind, subjectId, inputHash) {
      const exact = await sql`select answer, subject_id, kind, input_hash from jev_answers
        where kind = ${kind} and subject_id = ${subjectId} and input_hash = ${inputHash}
        order by created_at desc limit 1`
      if (exact.length) return { answer: rowToJevAnswer(exact[0]).answer, stale: false }
      const latest = await sql`select answer, subject_id, kind, input_hash from jev_answers
        where kind = ${kind} and subject_id = ${subjectId}
        order by created_at desc limit 1`
      return latest.length ? { answer: rowToJevAnswer(latest[0]).answer, stale: true } : null
    },

    async jevPut(entry) {
      await sql`insert into jev_answers ${sql({
        kind: entry.kind,
        subject_id: entry.subjectId,
        input_hash: entry.inputHash,
        answer: entry.answer,
        source: entry.source,
        latency_ms: entry.latencyMs
      })}`
    }
  }
  return forgetOnWrite(database, SNAPSHOT_READS, forgetSnapshot)
}
