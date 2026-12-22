import type { PassDesk } from '../passTo'
import type {
  ApplicationStatus,
  Assumption,
  Booking,
  CaseEvent,
  CaseSummary,
  Dataset,
  DocumentKind,
  EventKind,
  IsoDate,
  LoanApplication,
  Stage,
  Task
} from '../types'
import { assumptionValue } from './assumptions'
import { computeFinancingRisk } from './risk'
import { dateOf, diffDays, fromEpoch, toEpoch, workDaysBetween } from './dates'
import { HORIZON_DAYS, SPA_MISSED_AFTER_WORK_DAYS } from './constants'

export const FUNNEL_STAGES: Stage[] = [
  'booked',
  'loan_applied',
  'lo_issued',
  'spa_signed',
  'loan_agreement',
  'disbursed'
]

export const STAGE_RANK: Record<Stage, number> = {
  booked: 0,
  loan_applied: 1,
  lo_issued: 2,
  spa_signed: 3,
  loan_agreement: 4,
  disbursed: 5,
  cancelled: 6,
  lapsed: 6
}

const EXIT_RANK = 6
const SIGNED_RANK = STAGE_RANK.spa_signed

/**
 * Stage rank each event kind advances the case to; `null` never moves the case.
 * Only a loan approval enters `lo_issued`: an SPA appointment can be set while
 * a bank is still deciding, and moving the case on it would hide that bank.
 * Ranks past `spa_signed` count only once a signed SPA is confirmed (`deriveCase`).
 */
const KIND_RANK: Record<EventKind, number | null> = {
  booked: 0,
  buyer_contacted: null,
  buyer_hesitant: null,
  buyer_withdrew: null,
  passed_to: null,
  cancelled: EXIT_RANK,
  lapsed: EXIT_RANK,
  loan_submitted: 1,
  documents_requested: 1,
  documents_received: 1,
  valuation_shortfall: 1,
  loan_approved: 2,
  loan_rejected: null,
  loan_agreement_signed: 4,
  disbursed: 5,
  spa_appointment_set: null,
  spa_signed: 3
}

/** The day an appointment is for, as its note carries it: `Appointment On 2026-09-25`. */
const APPOINTMENT_ON = /Appointment On (\d{4}-\d{2}-\d{2})/

/** The day the note names, or `null` when it names none or no real calendar day (`2026-13-45`). */
function appointmentDay(note: string | null): IsoDate | null {
  const day = APPOINTMENT_ON.exec(note ?? '')?.[1] ?? null
  return day !== null && fromEpoch(toEpoch(day)) === day ? day : null
}

export const DOCUMENT_LABELS: Record<DocumentKind, string> = {
  payslip: 'Payslip',
  epf_statement: 'EPF Statement',
  bank_statement: 'Bank Statement',
  ic_copy: 'IC Copy',
  employment_letter: 'Employment Letter',
  tax_form: 'Tax Form'
}

const INCOME_DOCUMENTS: DocumentKind[] = ['payslip', 'epf_statement', 'bank_statement', 'employment_letter', 'tax_form']

/** An application a bank is still deciding, or one it approved. */
export const LIVE_OR_APPROVED: ReadonlySet<ApplicationStatus> = new Set(['submitted', 'documents_pending', 'approved'])

/** How a missed-appointment stall reason begins, so a queue can lead with it. */
export const SPA_APPOINTMENT_MISSED = 'SPA Appointment Missed'

export const STAGE_SEGMENTS = ['Booked', 'Documents', 'Loan Submitted', 'Loan Approved', 'SPA Signed'] as const

export const STAGE_PROGRESS: Record<Stage, number> = {
  booked: 1,
  loan_applied: 3,
  lo_issued: 4,
  loan_agreement: 5,
  disbursed: 5,
  spa_signed: 5,
  cancelled: 0,
  lapsed: 0
}

/** Milestones reached, derived from the confirmed event kinds the case holds. */
export function progressFromKinds(kinds: ReadonlySet<EventKind>): number {
  if (kinds.has('spa_signed')) return 5
  if (kinds.has('loan_approved')) return 4
  if (kinds.has('loan_submitted')) return 3
  if (kinds.has('documents_received')) return 2
  if (kinds.has('booked')) return 1
  return 0
}

/**
 * Case order: by `occurredAt`, equal times in the order the rows were stored
 * (`seq`), so updates recorded for the same moment keep the order they were
 * entered in. A row not yet stored sorts last among its equals; rows with no
 * `seq` at all (the generator, fixtures) fall back to `recordedAt`, then `id`.
 */
export const byOccurred = (a: CaseEvent, b: CaseEvent) =>
  a.occurredAt.localeCompare(b.occurredAt) ||
  (a.seq ?? Infinity) - (b.seq ?? Infinity) ||
  a.recordedAt.localeCompare(b.recordedAt) ||
  a.id.localeCompare(b.id)

export interface ApplicationFacts {
  id: string
  bank: string
  status: ApplicationStatus
  /**
   * When the bank's clock started: the submission or the latest documents that
   * reached the bank, whichever is later. `null` while the bank cannot act
   * (documents pending), once decided, or once withdrawn.
   */
  pendingSince: IsoDate | null
  /** Documents this bank has asked for and not yet received. */
  outstandingDocuments: DocumentKind[]
  /** Note on the latest rejection or valuation shortfall for this bank; `null` when there is none. */
  note: string | null
}

export interface CaseFacts {
  booking: Booking
  /** Derived from confirmed events only. */
  stage: Stage
  /** Highest funnel rank reached (exits excluded), -1 with no confirmed events. */
  funnelRank: number
  terminal: 'cancelled' | 'lapsed' | null
  /** Age in days when the terminal event was confirmed; `null` while running. */
  terminalAge: number | null
  /** First confirmed `spa_signed`; `null` while no signed SPA is on the log. */
  signedOn: IsoDate | null
  /** First confirmed `loan_approved`: when the case entered the legal waiting room. */
  loIssuedOn: IsoDate | null
  /**
   * Latest confirmed `spa_appointment_set`: a reschedule replaces the one
   * before it. `null` while no appointment is on record.
   */
  spaAppointmentSetOn: IsoDate | null
  /** The day that latest appointment is for, read from its note; `null` when the note names none. */
  spaAppointmentOn: IsoDate | null
  /** Age in days when each funnel rank was first reached; `null` = never. */
  enteredAges: (number | null)[]
  /** Latest confirmed event's recordedAt; `null` when nothing is confirmed. */
  lastEvidenceOn: IsoDate | null
  daysSinceEvidence: number
  ageDays: number
  exists: boolean
  live: boolean
  /**
   * The buyer's last word is a withdrawal: a confirmed `buyer_withdrew`, whatever
   * the banks decided, with no bank submitted on a later day. A later submission
   * means the buyer is back in.
   */
  buyerWithdrew: boolean
  /** The desk a confirmed `passed_to` handed the case to, while no stage-changing event followed it. */
  passedTo: PassDesk | null
  /**
   * The buyer's last word is a concern: a confirmed `buyer_hesitant` with no
   * later call outcome (`buyer_contacted`) or withdrawal.
   */
  buyerConcern: boolean
  /** The reason recorded with that concern; `null` when none was. */
  buyerConcernNote: string | null
  /** A confirmed `valuation_shortfall` with no later submission or bank decision. */
  valuationShortfall: boolean
  /** Days of the latest confirmed `buyer_withdrew`, `loan_rejected`, `buyer_hesitant`, `valuation_shortfall`; `null` when none. */
  withdrewOn: IsoDate | null
  rejectedOn: IsoDate | null
  concernOn: IsoDate | null
  shortfallOn: IsoDate | null
  /**
   * Still in play: booked, not signed, not exited. Unlike `live` there is no
   * age ceiling, so a case that has sat past the horizon stays visible. Stall
   * rules read this; the forecast reads `live`.
   */
  open: boolean
  resolved: boolean
  signedWithinHorizon: boolean
  applications: ApplicationFacts[]
  /** Papers held on file, whatever order they came in. */
  papersOnFile: { document: DocumentKind; receivedOn: IsoDate }[]
  papersToSend: { applicationId: string; bank: string; document: DocumentKind }[]
  outstandingDocuments: { document: DocumentKind; sinceDays: number }[]
  disputedCount: number
}

/** An open documents_requested: the bank that asked (`null`: not for one bank) and what for (`null`: unnamed). */
interface OpenRequest {
  applicationId: string | null
  document: DocumentKind | null
  since: IsoDate
}

interface DocumentLedger {
  /** Requests the buyer still has to answer. */
  open: OpenRequest[]
  /** Banks' requests for a paper already on file: staff send it, the buyer is not asked again. */
  toSend: OpenRequest[]
  /** Papers held on file, with the day the latest copy came. */
  onFile: Map<DocumentKind, IsoDate>
  /** The last day documents reached each application. */
  receivedOn: Map<string, IsoDate>
}

/**
 * The case's one document ledger, keyed by (application or none, document), so
 * each bank's status and the case's outstanding list read the same entries. A
 * request opens its key once. A receipt clears, by its scope:
 * - one bank, one document: that bank's request for it and a request for it not for one bank;
 * - one bank, all outstanding: every request that bank made, and nothing else;
 * - not for one bank, one document: that document's request not for one bank;
 * - not for one bank, all outstanding: every request not for one bank.
 * "The buyer gave it to us" is not "each bank has it": with two or more banks
 * deciding, a receipt not for one bank never clears a bank's own request. With
 * fewer it is unambiguous (the server takes it only then), so it also clears
 * the matching requests banks made, as receipts saved before #75 expect, and
 * the documents reach those banks. A named receipt never clears an unnamed request.
 *
 * A paper received not for one bank, or read from an uploaded file, is on file.
 * A bank's request for it, made before or after it came, then moves from
 * `open` to `toSend`: our job, not the buyer's. A bank that already received the
 * paper and asks again wants a newer copy, so that request goes to the buyer
 * until a later copy is on file.
 */
function documentLedger(events: CaseEvent[]): DocumentLedger {
  const open = new Map<string, OpenRequest & { at: number; renewed: boolean }>()
  const receivedOn = new Map<string, IsoDate>()
  const onFile = new Map<DocumentKind, { day: IsoDate; at: number }>()
  const reached = new Set<string>()
  // Who is deciding when each receipt lands, read as deriveApplication reads it.
  const submittedOn = new Map<string, IsoDate>()
  const decided = new Set<string>()
  let withdrewOn: IsoDate | null = null
  for (const [at, e] of events.entries()) {
    const day = dateOf(e.occurredAt)
    if (e.kind === 'loan_submitted' && e.applicationId !== null) {
      if (!submittedOn.has(e.applicationId)) submittedOn.set(e.applicationId, day)
    } else if ((e.kind === 'loan_approved' || e.kind === 'loan_rejected') && e.applicationId !== null) {
      decided.add(e.applicationId)
    } else if (e.kind === 'buyer_withdrew') {
      withdrewOn = day
    } else if (e.kind === 'documents_requested') {
      const key = `${e.applicationId ?? ''}|${e.document ?? ''}`
      if (!open.has(key)) {
        const renewed = reached.has(key)
        open.set(key, { applicationId: e.applicationId, document: e.document, since: day, at, renewed })
      }
    } else if (e.kind === 'documents_received') {
      if (e.applicationId !== null) receivedOn.set(e.applicationId, day)
      if (e.document !== null) {
        if (e.applicationId === null || e.source === 'document') onFile.set(e.document, { day, at })
        if (e.applicationId !== null) reached.add(`${e.applicationId}|${e.document}`)
      }
      const deciding = [...submittedOn].filter(
        ([id, on]) => !decided.has(id) && (withdrewOn === null || on > withdrewOn)
      )
      const unambiguous = deciding.length < 2
      for (const [key, r] of open) {
        const sameDocument = e.document === null || r.document === e.document
        const sameBank =
          e.applicationId === null
            ? r.applicationId === null || unambiguous
            : r.applicationId === e.applicationId || (r.applicationId === null && e.document !== null)
        if (!sameDocument || !sameBank) continue
        open.delete(key)
        if (e.applicationId === null && r.applicationId !== null) {
          receivedOn.set(r.applicationId, day)
          reached.add(key)
        }
      }
    }
  }
  const held = (r: { applicationId: string | null; document: DocumentKind | null; at: number; renewed: boolean }) => {
    const paper = r.applicationId === null || r.document === null ? undefined : onFile.get(r.document)
    return paper !== undefined && (!r.renewed || paper.at > r.at)
  }
  const requests = [...open.values()]
  return {
    open: requests.filter((r) => !held(r)),
    toSend: requests.filter(held),
    onFile: new Map([...onFile].map(([document, paper]) => [document, paper.day])),
    receivedOn
  }
}

/**
 * The latest confirmed `concern` while it still stands: no later event answers
 * it on the log. `null` when there is no such concern.
 */
function unanswered(
  events: CaseEvent[],
  concern: EventKind,
  answers: (event: CaseEvent, concern: CaseEvent) => boolean
): CaseEvent | null {
  let open: CaseEvent | null = null
  for (const e of events) {
    if (e.kind === concern) open = e
    else if (open !== null && answers(e, open)) open = null
  }
  return open
}

/**
 * What answers a buyer's concern: the call outcome, the buyer walking away, or
 * the buyer agreeing a signing date after it.
 */
const CONCERN_ANSWERS: ReadonlySet<EventKind> = new Set(['buyer_contacted', 'buyer_withdrew', 'spa_appointment_set'])
const answersConcern = (e: CaseEvent) => CONCERN_ANSWERS.has(e.kind)

/**
 * What settles a valuation shortfall: a fresh submission, any approval, or the
 * short bank's own rejection. Another bank turning the buyer down leaves this
 * bank's funding gap where it was.
 */
const settlesShortfall = (e: CaseEvent, shortfall: CaseEvent) =>
  e.kind === 'loan_submitted' ||
  e.kind === 'loan_approved' ||
  (e.kind === 'loan_rejected' && e.applicationId === shortfall.applicationId)

function deriveApplication(
  app: LoanApplication,
  events: CaseEvent[],
  ledger: DocumentLedger,
  closed: boolean,
  withdrewOn: IsoDate | null
): ApplicationFacts {
  let submittedOn: IsoDate | null = null
  let decidedKind: 'approved' | 'rejected' | null = null
  let note: string | null = null
  for (const e of events) {
    if (e.applicationId !== app.id) continue
    if (e.kind === 'loan_rejected' || e.kind === 'valuation_shortfall') note = e.note
    if (e.kind === 'loan_submitted' && submittedOn === null) submittedOn = dateOf(e.occurredAt)
    else if (e.kind === 'loan_approved' && decidedKind === null) decidedKind = 'approved'
    else if (e.kind === 'loan_rejected' && decidedKind === null) decidedKind = 'rejected'
  }
  // The latest withdrawal covers every application submitted on or before its
  // day; one submitted later is the buyer coming back.
  const withdrawn = closed || (withdrewOn !== null && (submittedOn === null || submittedOn <= withdrewOn))
  let status: ApplicationStatus
  if (decidedKind !== null) status = decidedKind
  else if (withdrawn) status = 'withdrawn'
  else if ([...ledger.open, ...ledger.toSend].some((r) => r.applicationId === app.id)) status = 'documents_pending'
  else status = 'submitted'
  // A receipt back-dated before the submission cannot start the clock early.
  const receivedOn = ledger.receivedOn.get(app.id) ?? null
  const since = submittedOn === null || (receivedOn !== null && receivedOn > submittedOn) ? receivedOn : submittedOn
  const outstandingDocuments = ledger.open.flatMap((r) =>
    r.applicationId === app.id && r.document !== null ? [r.document] : []
  )
  return {
    id: app.id,
    bank: app.bank,
    status,
    pendingSince: status === 'submitted' ? since : null,
    outstandingDocuments,
    note
  }
}

/**
 * The documents holding the case up, oldest request first: those asked for not
 * for one bank, and those of a bank still in play. Before any approval that is
 * every bank not declined or withdrawn; once a loan is approved, only the
 * approving bank, so a declined, withdrawn or other bank's request stops
 * driving Waiting On and the stalls. An unnamed request shows on its bank's
 * status only.
 */
function outstandingDocs(
  ledger: DocumentLedger,
  applications: ApplicationFacts[],
  approved: boolean,
  asOf: IsoDate
): { document: DocumentKind; sinceDays: number }[] {
  const statusOf = new Map(applications.map((a) => [a.id, a.status]))
  const inPlay = (applicationId: string | null) => {
    if (applicationId === null) return true
    const status = statusOf.get(applicationId)
    return approved ? status === 'approved' : status !== 'rejected' && status !== 'withdrawn'
  }
  const since = new Map<DocumentKind, IsoDate>()
  for (const r of ledger.open) {
    if (r.document === null || !inPlay(r.applicationId)) continue
    const first = since.get(r.document)
    if (first === undefined || r.since < first) since.set(r.document, r.since)
  }
  return [...since.entries()]
    .map(([document, day]) => ({ document, sinceDays: diffDays(day, asOf) }))
    .sort((a, b) => b.sinceDays - a.sinceDays)
}

/** Papers on file that a bank still in play asked for and has not been sent, oldest request first. */
function papersToSend(ledger: DocumentLedger, applications: ApplicationFacts[], approved: boolean) {
  return ledger.toSend
    .flatMap((r) => {
      const app = applications.find((a) => a.id === r.applicationId)
      const inPlay = app && (approved ? app.status === 'approved' : app.status === 'documents_pending')
      return inPlay && r.document !== null
        ? [{ applicationId: app.id, bank: app.bank, document: r.document, since: r.since }]
        : []
    })
    .sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0))
    .map(({ applicationId, bank, document }) => ({ applicationId, bank, document }))
}

/** Day of the latest confirmed event of `kind`; `null` when there is none. */
function lastDayOf(events: CaseEvent[], kind: EventKind): IsoDate | null {
  let last: IsoDate | null = null
  for (const e of events) {
    const day = dateOf(e.occurredAt)
    if (e.kind === kind && (last === null || day > last)) last = day
  }
  return last
}

/** Derive a booking's case state at `asOf` from its events. Confirmed events only move a case. */
export function deriveCase(
  booking: Booking,
  applications: LoanApplication[],
  events: CaseEvent[],
  asOf: IsoDate,
  horizonDays = HORIZON_DAYS
): CaseFacts {
  const confirmed = events
    .filter((e) => e.status === 'confirmed' && dateOf(e.occurredAt) <= asOf && dateOf(e.recordedAt) <= asOf)
    .sort(byOccurred)
  const enteredAges: (number | null)[] = FUNNEL_STAGES.map(() => null)
  let rank = -1
  let funnelRank = -1
  let terminal: 'cancelled' | 'lapsed' | null = null
  let terminalAge: number | null = null
  // A loan agreement or a disbursement stands on a signed SPA. Without a
  // confirmed `spa_signed` they move nothing, so the case keeps waiting on the
  // SPA instead of reading as past a signing that is not on the log.
  const signing = confirmed.find((e) => e.kind === 'spa_signed')
  const signedOn: IsoDate | null = signing ? dateOf(signing.occurredAt) : null
  let loIssuedOn: IsoDate | null = null
  let spaAppointmentSetOn: IsoDate | null = null
  let spaAppointmentOn: IsoDate | null = null
  let lastEvidenceOn: IsoDate | null = null
  let passedTo: PassDesk | null = null
  let rankAtPass = -1
  for (const e of confirmed) {
    const day = dateOf(e.occurredAt)
    const r = KIND_RANK[e.kind]
    // A pass stands until the case reaches a higher rank than it had at the
    // pass, or the buyer withdraws; an event at the same rank leaves it be.
    if (e.kind === 'passed_to') {
      passedTo = e.targetDesk ?? null
      rankAtPass = rank
    } else if (e.kind === 'buyer_withdrew') {
      passedTo = null
    }
    if (r !== null && (r <= SIGNED_RANK || r === EXIT_RANK || signedOn !== null)) {
      if (r < EXIT_RANK) {
        // A lower-rank event can sort after a higher one taken on the same day
        // (booked at 20:00 after loan_submitted at 10:00); the rank was still
        // reached, so record its entry age independently of the advance. Past
        // the SPA, a rank is entered no earlier than the signing.
        const entered = r > SIGNED_RANK && signedOn !== null && day < signedOn ? signedOn : day
        if (enteredAges[r] === null) enteredAges[r] = diffDays(booking.bookingDate, entered)
        if (r > funnelRank) funnelRank = r
      }
      if (r > rank) rank = r
      if (passedTo !== null && r > rankAtPass) passedTo = null
    }
    if (e.kind === 'loan_approved' && loIssuedOn === null) loIssuedOn = day
    if (e.kind === 'spa_appointment_set') {
      spaAppointmentSetOn = day
      // A day before the booking is a typo, not an appointment: it counts as no day named.
      const on = appointmentDay(e.note)
      spaAppointmentOn = on !== null && on >= booking.bookingDate ? on : null
    }
    if ((e.kind === 'cancelled' || e.kind === 'lapsed') && terminal === null) {
      terminal = e.kind
      terminalAge = diffDays(booking.bookingDate, day)
    }
    const recorded = dateOf(e.recordedAt)
    if (lastEvidenceOn === null || recorded > lastEvidenceOn) lastEvidenceOn = recorded
  }
  const ageDays = diffDays(booking.bookingDate, asOf)
  const exists = ageDays >= 0
  const stage: Stage = rank === EXIT_RANK ? (terminal ?? 'cancelled') : FUNNEL_STAGES[Math.max(0, funnelRank)]
  const withdrewOn = lastDayOf(confirmed, 'buyer_withdrew')
  const lastSubmittedOn = lastDayOf(confirmed, 'loan_submitted')
  const buyerWithdrew = withdrewOn !== null && (lastSubmittedOn === null || lastSubmittedOn <= withdrewOn)
  const concern = unanswered(confirmed, 'buyer_hesitant', answersConcern)
  const valuationShortfall = unanswered(confirmed, 'valuation_shortfall', settlesShortfall) !== null
  const ledger = documentLedger(confirmed)
  const applicationFacts = applications.map((app) =>
    deriveApplication(app, confirmed, ledger, terminal !== null, withdrewOn)
  )
  const daysSinceEvidence = lastEvidenceOn === null ? Math.max(0, ageDays) : diffDays(lastEvidenceOn, asOf)
  const signedWithinHorizon = signedOn !== null && diffDays(booking.bookingDate, signedOn) <= horizonDays
  const open = exists && signedOn === null && terminal === null
  const live = open && ageDays < horizonDays
  const resolved = exists && !live
  return {
    booking,
    stage,
    funnelRank,
    terminal,
    terminalAge,
    signedOn,
    loIssuedOn,
    spaAppointmentSetOn,
    spaAppointmentOn,
    enteredAges,
    lastEvidenceOn,
    daysSinceEvidence,
    ageDays,
    exists,
    live,
    buyerWithdrew,
    passedTo: terminal === null ? passedTo : null,
    buyerConcern: concern !== null,
    buyerConcernNote: concern?.note ?? null,
    valuationShortfall,
    withdrewOn,
    rejectedOn: lastDayOf(confirmed, 'loan_rejected'),
    concernOn: lastDayOf(confirmed, 'buyer_hesitant'),
    shortfallOn: lastDayOf(confirmed, 'valuation_shortfall'),
    open,
    resolved,
    signedWithinHorizon,
    applications: applicationFacts,
    outstandingDocuments: outstandingDocs(ledger, applicationFacts, loIssuedOn !== null, asOf),
    papersOnFile: [...ledger.onFile].map(([document, receivedOn]) => ({ document, receivedOn })),
    papersToSend: papersToSend(ledger, applicationFacts, loIssuedOn !== null),
    disputedCount: events.filter((e) => e.status === 'disputed' && dateOf(e.recordedAt) <= asOf).length
  }
}

export type CaseDataInput = Dataset & { tasks: Task[] }

/** Stage, evidence recency, applications, outstanding documents, risk and stall reasons per booking. */
export function summarizeCases(data: CaseDataInput, asOf: IsoDate, assumptions: Assumption[]): CaseSummary[] {
  const appsByBooking = groupBy(data.applications, (x) => x.bookingId)
  const eventsByBooking = groupBy(data.events, (x) => x.bookingId)
  const openTasks = new Map<string, number>()
  for (const t of data.tasks) {
    if (t.status === 'open') openTasks.set(t.bookingId, (openTasks.get(t.bookingId) ?? 0) + 1)
  }
  const value = (key: string) => assumptionValue(assumptions, key)
  const staleDays = value('staleEvidenceDays')
  const docStallDays = value('documentStallDays')
  const undecidedWorkDays = value('undecidedStallWorkDays')
  const spaScheduleDays = value('spaSchedulingStallDays')
  const spaSignDays = value('spaSigningStallDays')
  const unknownDays = value('unknownAfterDays')
  return data.bookings.map((booking) => {
    const facts = deriveCase(booking, appsByBooking.get(booking.id) ?? [], eventsByBooking.get(booking.id) ?? [], asOf)
    const daysSinceLoIssued = facts.loIssuedOn === null ? null : diffDays(facts.loIssuedOn, asOf)
    const daysSinceSpaSet = facts.spaAppointmentSetOn === null ? null : diffDays(facts.spaAppointmentSetOn, asOf)
    // Stalls read `open`, not `live`: a case that has sat past the horizon is
    // the one most worth chasing, and gating on `live` hid it entirely.
    const stallReasons: string[] = []
    if (facts.open) {
      if (facts.daysSinceEvidence >= staleDays) {
        stallReasons.push(`No Update For ${facts.daysSinceEvidence} Days`)
      }
      // A buyer's concern, a rejection that leaves no bank deciding and a
      // valuation shortfall each need a person the same day, not after a week of
      // silence: the update that records them is what resets that silence.
      if (!facts.buyerWithdrew) {
        if (facts.buyerConcern) stallReasons.push('Buyer Raised A Concern')
        const rejected = facts.applications.some((a) => a.status === 'rejected')
        const inPlay = facts.applications.some((a) => LIVE_OR_APPROVED.has(a.status))
        if (rejected && !inPlay) stallReasons.push('Loan Rejected, No Bank Still Deciding')
        if (facts.valuationShortfall) stallReasons.push('Valuation Shortfall Confirmed')
      }
      for (const d of facts.outstandingDocuments) {
        if (d.sinceDays >= docStallDays) {
          stallReasons.push(`${DOCUMENT_LABELS[d.document]} Still Outstanding After ${d.sinceDays} Days`)
        }
      }
      // Once a loan is approved the case waits on the solicitor, not on the other banks.
      for (const app of facts.loIssuedOn === null ? facts.applications : []) {
        if (app.pendingSince !== null) {
          const wd = workDaysBetween(app.pendingSince, asOf)
          if (wd >= undecidedWorkDays) stallReasons.push(`${app.bank} Has Not Decided After ${wd} Working Days`)
        }
      }
      // The legal waiting room: approved, unsigned, and either never scheduled
      // or scheduled and left sitting. The latest appointment counts, and from
      // its own day, not the day it was recorded: a reschedule restarts the
      // wait, one booked weeks ahead is not late until that day has passed, and
      // one that passed unsigned is missed from the next working day. A routine
      // note does not move it, and a buyer who withdrew has no signing to miss.
      // An appointment whose note names no day falls back to the time since it
      // was recorded.
      if (facts.stage === 'lo_issued') {
        if (daysSinceSpaSet !== null) {
          const appointmentOn = facts.spaAppointmentOn
          if (appointmentOn !== null) {
            if (!facts.buyerWithdrew && workDaysBetween(appointmentOn, asOf) >= SPA_MISSED_AFTER_WORK_DAYS) {
              const days = diffDays(appointmentOn, asOf)
              stallReasons.push(`${SPA_APPOINTMENT_MISSED} ${days} ${days === 1 ? 'Day' : 'Days'} Ago`)
            }
          } else if (daysSinceSpaSet >= spaSignDays) {
            stallReasons.push(`SPA Set ${daysSinceSpaSet} Days Ago, Still Unsigned`)
          }
        } else if (daysSinceLoIssued !== null && daysSinceLoIssued >= spaScheduleDays) {
          stallReasons.push(`SPA Not Scheduled ${daysSinceLoIssued} Days After LO`)
        }
      }
      if (facts.disputedCount > 0) stallReasons.push('Disputed Evidence Awaits Review')
    }
    let risk = computeFinancingRisk(
      {
        priceRm: booking.priceRm,
        age: booking.buyer.age,
        grossMonthlyIncomeRm: booking.buyer.grossMonthlyIncomeRm,
        monthlyCommitmentsRm: booking.buyer.monthlyCommitmentsRm,
        propertiesOwned: booking.buyer.propertiesOwned
      },
      value
    )
    if (facts.outstandingDocuments.some((d) => INCOME_DOCUMENTS.includes(d.document))) {
      const level = risk.level === 'high' ? 'high' : 'medium'
      risk = { ...risk, level, reasons: [...risk.reasons, 'Income Document Outstanding'] }
    }
    return {
      bookingId: booking.id,
      stage: facts.stage,
      spaSigned: facts.signedOn !== null,
      unknown: facts.open && facts.daysSinceEvidence >= unknownDays,
      bookingAgeDays: facts.ageDays,
      daysSinceEvidence: facts.daysSinceEvidence,
      daysSinceLoIssued,
      daysSinceSpaSet,
      applications: facts.applications.map((a) => ({
        id: a.id,
        bank: a.bank,
        status: a.status,
        pendingWorkDays: a.pendingSince === null ? null : workDaysBetween(a.pendingSince, asOf),
        outstandingDocuments: a.outstandingDocuments,
        note: a.note
      })),
      outstandingDocuments: facts.outstandingDocuments.map((d) => d.document),
      papersOnFile: facts.papersOnFile,
      papersToSend: facts.papersToSend,
      buyerWithdrew: facts.buyerWithdrew,
      passedTo: facts.passedTo,
      buyerConcern: facts.buyerConcern,
      buyerConcernNote: facts.buyerConcernNote,
      valuationShortfall: facts.valuationShortfall,
      risk,
      stallReasons,
      openTasks: openTasks.get(booking.id) ?? 0
    }
  })
}

export function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const item of items) {
    const k = key(item)
    const list = map.get(k)
    if (list) list.push(item)
    else map.set(k, [item])
  }
  return map
}
