/**
 * `/api/bookings/:id/flow...`: the simple booking flow. Every route checks, in this order: the session
 * (the dispatcher), that the booking exists and the person may open it (404), their role (403), the input
 * (400), then the state of the case (409). Nothing here sends mail; drafts are files and text a person sends.
 * Errors are plain English and never carry a name, IC, phone, email body or document text.
 */
import { SQL } from 'bun'
import {
  addWorkingDays,
  bankDraft,
  canAccessBooking,
  createAssignmentAccessContext,
  earliestReminderDay,
  filterNeeds,
  needsFrom,
  optionConfirmed,
  optionLimitSen,
  overOptionLimit,
  readSlip,
  USUAL_PAPERS,
  ESPA_KEYS
} from '@mortar/core'
import type {
  Booking,
  CaseEvent,
  CaseSummary,
  DocumentKind,
  EspaBuyerDetails,
  EspaDetailKey,
  EspaWitnessDetails,
  FlowOffer,
  FlowRecord,
  IsoDate,
  IsoDateTime,
  OfferChoice,
  Signer,
  StaffProfile,
  Task
} from '@mortar/core'
import { maskDigits } from '../../db/mappers'
import { OpenApplicationError, type Database } from '../../db/index'
import {
  ApplicationNotOpenError,
  CaseClosedError,
  FlowRefusedError,
  OfferChangedError,
  type OptionState,
  SigningDateTakenError,
  SpaNotApprovedError,
  SpaReviewTakenError,
  YesTakenError
} from '../../db/flow'
import { extractText } from '../documents/extract'
import { MAX_FILE_BYTES, safeFileName, sniff } from '../documents/routes'
import { body, error, isIsoDate, isOneOf, isString, json, newId } from '../util'
import { buildEml, paperName, safeName } from './eml'
import { flowId, latestOffers, sameBank, toFlowRecord, toStored } from './records'
import type {
  DecisionRequest,
  DraftsResponse,
  EspaDetailsRequest,
  MarkSentResponse,
  NeedsResponse,
  OfferEditRequest,
  SpaDraftResponse
} from './types'
import {
  buildView,
  ESPA_PERSONAS,
  ESPA_REQUEST_PERSONAS,
  ESPA_TYPE_PERSONAS,
  espaDetailsMissing,
  LEGAL_PERSONAS,
  spaDraftFor,
  WORK_PERSONAS,
  OPTION_PERSONAS,
  type FlowFacts
} from './view'
import { HAND_ONLY, requestItem, tickItem, undoItem, untickItem, valuesItems, type EspaCtx } from './espaItems'
import { zipStored } from './zip'

type Handler = (ctx: {
  req: Request
  url: URL
  params: Record<string, string>
  profile: StaffProfile
}) => Promise<Response>

export interface FlowRouteDeps {
  db: Database
  today(): IsoDate
  stamp(): IsoDateTime
  maxName: number
  canAccess(booking: Booking, profile: StaffProfile): Promise<boolean>
  summaryFor(bookingId: string): Promise<CaseSummary | null>
  caseRuleProblem(summary: CaseSummary, kind: CaseEvent['kind'], applicationId: string | null): string | null
  occurredAtFor(occurredOn: IsoDate | null, now: IsoDateTime, onRecord: CaseEvent[]): IsoDateTime
  recordApplication(
    booking: Booking,
    profile: StaffProfile,
    bank: string,
    banker: string,
    occurredOn: IsoDate | null,
    note: string | null
  ): Promise<{ application: { id: string }; event: CaseEvent } | Response>
  /** Papers kept for a step that has now come are read again. */
  useWaitingPapers(bookingId: string): Promise<unknown>
}

/** The wait reminder and the signed-check reminder titles. Tasks are found again by recorded id, never by these. */
const WAIT_TITLE = 'Ask whether the buyer is still waiting for the other offers'
const SIGNING_TITLE = 'Check who has signed'
const MAX_PAPERS_BYTES = 40 * 1024 * 1024
const MAX_BANKS = 8
const MAX_NOTE = 300
/** The largest deposit a person may type, in sen (RM 100,000,000), so a typo cannot store an absurd figure. */
const MAX_PAID_SEN = 10_000_000_000
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/
const KINDS = new Set<string>(USUAL_PAPERS)
const SIGNERS: readonly Signer[] = ['buyer', 'buyer_witness', 'developer']
const MAX_DETAIL = 200
// A half of a surrogate pair is not well-formed text and would break the database write.
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
const POSTCODE = /^\d{5}$/
const MOBILE = /^\+?[\d\s-]{8,20}$/
const WITNESS_IC = /^(?:\d{6}-\d{2}-\d{4}|[A-Za-z0-9]{6,20})$/

/** One typed eSPA detail: trimmed, blank is `null`; `undefined` when it is not text, too long or holds a NUL. */
const detail = (v: unknown): string | null | undefined => {
  if (v == null) return null
  if (typeof v !== 'string') return undefined
  const t = v.trim()
  return t.length > MAX_DETAIL || t.includes('\0') || LONE_SURROGATE.test(t) ? undefined : t || null
}

/** The shape checks of one typed detail, by key; text for a fixed-wording 400, or null when it is fine. */
function espaValueProblem(key: EspaDetailKey, v: string): string | null {
  // The page shows some values masked; masked text is never stored.
  if (/[*•]/.test(v)) return 'Type the full value.'
  if (key === 'buyer.postcode' && !POSTCODE.test(v)) return 'The postcode must be 5 digits.'
  if (key === 'witness.mobile' && !MOBILE.test(v)) return 'The witness mobile number does not look right.'
  if (key === 'witness.email' && !EMAIL.test(v)) return 'The witness email address does not look right.'
  if (key === 'witness.ic' && !WITNESS_IC.test(v))
    return 'The witness IC looks like 000000-00-0000, or give a passport number.'
  return null
}

/**
 * The espa-details body, checked. The answer is the clean details or a fixed-text 400; no message ever
 * carries what was typed. Fields of the wrong kind or shape are refused, not guessed at.
 */
function checkEspaDetails(
  b: Record<string, unknown> | null,
  stored: EspaWitnessDetails | null
): EspaDetailsRequest | Response {
  // The page only ever sees the witness IC and mobile masked, so a masked value coming back means "unchanged".
  const w = b?.witness
  if (stored && w && typeof w === 'object' && !Array.isArray(w)) {
    const o = w as Record<string, unknown>
    for (const k of ['ic', 'mobile'] as const) {
      const was = stored[k]
      if (was && typeof o[k] === 'string' && (o[k] as string).trim() === maskDigits(was)) o[k] = was
    }
  }
  const part = (o: unknown, keys: string[]) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null
    const out: Record<string, string | null> = {}
    for (const k of keys) {
      const v = detail((o as Record<string, unknown>)[k])
      if (v === undefined) return null
      out[k] = v
    }
    return out
  }
  const buyer = part(b?.buyer, ['address', 'postcode', 'city', 'state', 'country', 'citizenship', 'race'])
  const witness = part(b?.witness, ['name', 'ic', 'mobile', 'email'])
  if (!buyer || !witness) return error(400, `Each eSPA detail is text of up to ${MAX_DETAIL} characters.`)
  if (buyer.postcode && !POSTCODE.test(buyer.postcode)) return error(400, 'The postcode must be 5 digits.')
  if (witness.mobile && !MOBILE.test(witness.mobile))
    return error(400, 'The witness mobile number does not look right.')
  if (witness.email && !EMAIL.test(witness.email)) return error(400, 'The witness email address does not look right.')
  if (witness.ic && !WITNESS_IC.test(witness.ic))
    return error(400, 'The witness IC looks like 000000-00-0000, or give a passport number.')
  return { buyer: buyer as unknown as EspaBuyerDetails, witness: witness as unknown as EspaWitnessDetails }
}

const SLIP_MIME = {
  pdf: 'application/pdf',
  jpeg: 'image/jpeg',
  png: 'image/png',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
} as const
const SLIP_EXT: Record<keyof typeof SLIP_MIME, string[]> = {
  pdf: ['pdf'],
  jpeg: ['jpg', 'jpeg'],
  png: ['png'],
  docx: ['docx']
}
const SLIP_TYPES = 'Upload a JPG, PNG, PDF or Word file.'

type OptionRecord = Extract<FlowRecord, { kind: 'option' }>
const optionOf = (state: OptionState): OptionRecord | null =>
  state.latest ? (toFlowRecord(state.latest) as OptionRecord) : null
/** The deposit is confirmed while the newest confirmation names the newest total. */
const confirmedIn = (state: OptionState) =>
  optionConfirmed([state.confirmedRow, state.latest].filter((r) => r !== null).map(toFlowRecord))
/** Every option write is a full snapshot: the latest record plus the change. */
const snapshot = (
  latest: OptionRecord | null,
  change: Partial<OptionRecord>,
  by: string,
  at: IsoDateTime
): OptionRecord => ({
  kind: 'option',
  id: flowId(),
  createdAt: at,
  paidSen: latest?.paidSen ?? null,
  slipDocumentIds: latest?.slipDocumentIds ?? [],
  slipDate: latest?.slipDate ?? null,
  reference: latest?.reference ?? null,
  endsOn: latest?.endsOn ?? null,
  ...change,
  by
})
/** Any run of 6 or more digits (spaces and dashes inside allowed) is IC or phone shaped: stored masked, last 4 kept. */
const maskReference = (ref: string | null) =>
  ref === null ? null : ref.replace(/\d(?:[ -]?\d){5,}/g, (run) => maskDigits(run))
const REFUSE_SIGNED = 'The signed eSPA is already recorded.'
const REFUSE_CONFIRMED = 'The deposit is already confirmed.'

/** A signing-step write refused by the state the database re-read under its lock. */
const refusal = (e: unknown) =>
  e instanceof FlowRefusedError ||
  e instanceof CaseClosedError ||
  e instanceof SigningDateTakenError ||
  e instanceof SpaReviewTakenError ||
  e instanceof SpaNotApprovedError
    ? error(409, e.message)
    : null
/** An attachment is named from its paper kind, never from the file name a person gave it. */
const PAPER_LABELS: Record<DocumentKind, string> = {
  payslip: 'Payslip',
  epf_statement: 'EPF Statement',
  bank_statement: 'Bank Statement',
  ic_copy: 'IC Copy',
  employment_letter: 'Employment Letter',
  tax_form: 'Tax Form'
}
const CHOICES: readonly OfferChoice[] = [
  'says_yes',
  'better_rate',
  'says_no',
  'wait',
  'still_wait',
  'keep_trying',
  'release'
]

const sen = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100)
const money = (v: unknown, max: number) =>
  v === null || (typeof v === 'number' && Number.isFinite(v) && v > 0 && sen(v)! > 0 && v <= max)

/** The 5 banks most used across all applications, with the banker of the latest submission to each. */
function topBanks(apps: { id: string; bank: string; banker: string }[], events: CaseEvent[]) {
  const sentAt = new Map(events.filter((e) => e.kind === 'loan_submitted').map((e) => [e.applicationId, e.occurredAt]))
  const byBank = new Map<string, { bank: string; banker: string; count: number; at: string }>()
  for (const a of apps) {
    const key = a.bank.trim().toLowerCase()
    const at = sentAt.get(a.id) ?? ''
    const cur = byBank.get(key)
    if (!cur) byBank.set(key, { bank: a.bank, banker: a.banker, count: 1, at })
    else {
      cur.count++
      if (at >= cur.at) Object.assign(cur, { banker: a.banker, at })
    }
  }
  return [...byBank.values()]
    .sort((x, y) => y.count - x.count || x.bank.localeCompare(y.bank))
    .slice(0, 5)
    .map(({ bank, banker }) => ({ bank, banker }))
}

/**
 * A stored paper counts once a person confirmed that file itself as a receipt: it is a real file (not a
 * pasted `text/plain` message), its own link event is a confirmed `documents_received`, and no proposal
 * still waits on it. A confirmed receipt of the same kind from elsewhere, and a confirmed pasted request
 * for the paper, do not vouch for it.
 */
const confirmedPaper = (d: {
  docType: string | null
  mime: string
  linkEventId: string | null
  linkEventKind?: string | null
  proposalEventId: string | null
}) =>
  d.docType !== null &&
  KINDS.has(d.docType) &&
  d.mime !== 'text/plain' &&
  d.linkEventKind === 'documents_received' &&
  d.linkEventId !== null &&
  d.proposalEventId === null

export function flowRoutes(deps: FlowRouteDeps): [string, string, Handler][] {
  const { db } = deps
  const noStore = (res: Response) => {
    res.headers.set('cache-control', 'private, no-store')
    res.headers.set('x-content-type-options', 'nosniff')
    return res
  }

  type Loaded = {
    booking: Booking
    summary: CaseSummary
    facts: FlowFacts
    docs: Awaited<ReturnType<Database['documentsForBooking']>>
  }

  /** The facts of one booking from data already read; the one place both the flow page and the needs list build them. */
  function factsFor(
    booking: Booking,
    summary: CaseSummary,
    data: Awaited<ReturnType<Database['caseData']>>,
    stored: Awaited<ReturnType<NonNullable<Database['flow']>['list']>>,
    docs: Loaded['docs'],
    candidates = topBanks(data.applications, data.events)
  ) {
    const id = booking.id
    const events = data.events.filter((e) => e.bookingId === id)
    const live = docs.filter((d) => d.bookingId === id && !d.removedAt && !d.undoneAt && !d.dismissedAt)
    const papersWithFile = live.filter(confirmedPaper).map((d) => d.docType as DocumentKind)
    const papers = new Set<DocumentKind>(papersWithFile)
    for (const p of summary.papersOnFile ?? []) papers.add(p.document)
    for (const e of events)
      if (e.kind === 'documents_received' && e.status === 'confirmed' && e.document) papers.add(e.document)
    const facts: FlowFacts = {
      booking,
      summary,
      applications: data.applications.filter((a) => a.bookingId === id),
      candidates,
      events,
      tasks: data.tasks.filter((t) => t.bookingId === id),
      records: stored.map(toFlowRecord),
      replaced: new Set(stored.flatMap((x) => (typeof x.data.replaces === 'string' ? [x.data.replaces] : []))),
      papersOnFile: [...papers],
      papersWithFile,
      linkedDocumentIds: live.map((d) => d.id),
      documentNames: Object.fromEntries(live.map((d) => [d.id, d.fileName])),
      today: deps.today(),
      now: deps.stamp()
    }
    return { facts, live }
  }

  /** Steps 1 and 2 of the check order: the booking, then its desk. Returns the facts, or the 404. */
  async function load(id: string, profile: StaffProfile): Promise<Loaded | Response> {
    const booking = await db.getBooking(id)
    if (!booking || !(await deps.canAccess(booking, profile))) return error(404, `booking ${id} not found`)
    if (!db.flow) return error(503, 'The booking flow is not available on this server.')
    const summary = await deps.summaryFor(id)
    if (!summary) return error(404, `booking ${id} not found`)
    const [data, stored, docs] = await Promise.all([db.caseData(), db.flow.list(id), db.documentsForBooking(id)])
    const { facts, live } = factsFor(booking, summary, data, stored, docs)
    return { booking, summary, facts, docs: live }
  }

  const view = (l: Loaded, profile: StaffProfile) => buildView(l.facts, profile.persona)
  const reload = async (id: string, profile: StaffProfile) => {
    const l = await load(id, profile)
    return l instanceof Response ? l : json(view(l, profile))
  }
  /** The cheap 409s of every option route, before anything is stored; the database repeats them inside the lock. */
  const optionBlocked = (l: Loaded) => {
    if (l.facts.events.some((e) => (e.kind === 'cancelled' || e.kind === 'lapsed') && e.status === 'confirmed'))
      return error(409, 'This booking is closed.')
    if (l.facts.events.some((e) => e.kind === 'spa_signed')) return error(409, 'The signed eSPA is already recorded.')
    return null
  }
  const forbidden = (what: string) => error(403, `Your role cannot ${what}.`)
  const record = (l: Loaded, profile: StaffProfile, r: FlowRecord) =>
    db.flow!.insert(toStored(l.booking.id, r, profile.name))
  /** One checklist write: the records are built from the rows re-read inside the booking lock, in one transaction. */
  const espaWrite = async (
    l: Loaded,
    profile: StaffProfile,
    build: (c: EspaCtx) => FlowRecord[],
    via: 'saveEspaItems' | 'saveEspaDetails' = 'saveEspaItems'
  ) => {
    try {
      await db.flow![via]({
        bookingId: l.booking.id,
        make: (rows) => {
          const out = build({ records: rows.map(toFlowRecord), now: deps.stamp(), id: flowId })
          return out.length === 0 ? null : out.map((r) => toStored(l.booking.id, r, profile.name))
        }
      })
    } catch (e) {
      const refused = refusal(e)
      if (refused) return refused
      throw e
    }
    return reload(l.booking.id, profile)
  }

  /**
   * The booking's papers as attachments: linked, not removed, of a usual kind, covered by a confirmed
   * `documents_received` event (a pending proposal or a pasted message never goes to a bank), with names
   * from the paper kind and the file's extension only.
   */
  async function papersFor(l: Loaded) {
    const taken = new Set<string>()
    const out: { name: string; mime: string; bytes: Uint8Array }[] = []
    let total = 0
    // The usual papers' order, so the bank email always lists them the same way.
    const order = (d: Loaded['docs'][number]) => USUAL_PAPERS.indexOf(d.docType as DocumentKind)
    for (const d of l.docs.filter(confirmedPaper).sort((a, b) => order(a) - order(b))) {
      const bytes = await db.getDocumentBytes(d.id)
      if (!bytes) continue
      total += bytes.length
      if (total > MAX_PAPERS_BYTES) return null
      out.push({ name: paperName(PAPER_LABELS[d.docType as DocumentKind], d.fileName, taken), mime: d.mime, bytes })
    }
    return out
  }

  const draftRecord = (l: Loaded, bank: string) =>
    [...l.facts.records].reverse().find((r) => r.kind === 'bank_draft' && sameBank(r.bank, bank))

  const makeTask = (l: Loaded, action: 'call_buyer' | 'schedule_spa', title: string, dueOn: IsoDate): Task => ({
    id: newId('TSK'),
    bookingId: l.booking.id,
    action,
    title,
    ownerRole: 'sales_admin',
    ownerName: l.booking.salesOwner,
    dueOn,
    status: 'open',
    origin: 'staff',
    createdAt: deps.stamp(),
    completedAt: null
  })

  const routes: [string, string, Handler][] = [
    [
      'GET',
      '/api/bookings/:id/flow',
      async ({ params, profile }) => {
        const l = await load(params.id, profile)
        return l instanceof Response ? l : json(view(l, profile))
      }
    ],

    [
      'GET',
      '/api/flow/needs',
      async ({ profile }) => {
        if (!db.flow) return error(503, 'The booking flow is not available on this server.')
        // Fixed reads: the case data (4), then the records and documents of all scoped bookings (2). Cards are built in memory.
        const data = await db.caseData()
        const context = createAssignmentAccessContext(data, deps.today())
        // The same rule every flow route applies through `canAccess`, evaluated once over one context.
        const scoped = data.bookings.filter((b) => canAccessBooking(b, profile, context))
        const ids = scoped.map((b) => b.id)
        const [stored, docs] = await Promise.all([db.flow.listForBookings(ids), db.flow.documentsForBookings(ids)])
        const summaries = new Map(context.summaries.map((x) => [x.bookingId, x]))
        const candidates = topBanks(data.applications, data.events)
        const out: NeedsResponse = { bookings: [], nothingCount: 0 }
        for (const booking of scoped) {
          const summary = summaries.get(booking.id)
          if (!summary) continue
          const mine = (r: { bookingId: string | null }) => r.bookingId === booking.id
          const { facts } = factsFor(booking, summary, data, stored.filter(mine), docs.filter(mine), candidates)
          const v = buildView(facts, profile.persona)
          const needs = filterNeeds(needsFrom(v.card), v.actions)
          if (needs.length === 0) {
            out.nothingCount++
            continue
          }
          out.bookings.push({
            bookingId: booking.id,
            buyerFirstName: booking.buyer.name.split(/\s+/)[0] ?? '',
            unit: booking.unit,
            card: v.card,
            actions: v.actions,
            needs,
            espaMissing: v.espaDetails?.missing ?? [],
            ...(v.option ? { option: { paidSen: v.option.paidSen, limitSen: v.option.limitSen } } : {})
          })
        }
        return noStore(json(out))
      }
    ],

    [
      'PUT',
      '/api/bookings/:id/flow/drafts',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!WORK_PERSONAS.includes(profile.persona)) return forbidden('save drafts')
        const b = await body(req)
        if (!b || !Array.isArray(b.banks) || b.banks.length < 1 || b.banks.length > MAX_BANKS)
          return error(400, `Pick between 1 and ${MAX_BANKS} banks.`)
        const banks: { bank: string; banker: string; bankerEmail: string | null }[] = []
        for (const x of b.banks as Record<string, unknown>[]) {
          if (!x || !isString(x.bank) || !isString(x.banker))
            return error(400, 'Each bank needs a bank name and a banker.')
          if (x.bank.length > deps.maxName || x.banker.length > deps.maxName)
            return error(400, 'A bank or banker name is too long.')
          const email = x.bankerEmail == null || x.bankerEmail === '' ? null : x.bankerEmail
          if (email !== null && !(isString(email) && email.length <= 254 && EMAIL.test(email)))
            return error(400, 'That banker email address does not look right.')
          if (banks.some((y) => sameBank(y.bank, x.bank as string))) return error(400, 'A bank is listed twice.')
          banks.push({ bank: x.bank.trim(), banker: x.banker.trim(), bankerEmail: email })
        }
        const papers = await papersFor(l)
        if (!papers) return error(413, 'The papers are too big to send together. Send them in two emails.')
        const at = deps.stamp()
        const drafts: DraftsResponse['drafts'] = []
        for (const d of banks) {
          await record(l, profile, { kind: 'bank_draft', id: flowId(), createdAt: at, ...d })
          drafts.push({
            bank: d.bank,
            ...bankDraft({
              booking: l.booking,
              bank: d.bank,
              bankerName: d.banker,
              bankerEmail: d.bankerEmail,
              senderName: profile.name,
              papers: papers.map((p) => p.name)
            })
          })
        }
        return json({ drafts } satisfies DraftsResponse)
      }
    ],

    [
      'GET',
      '/api/bookings/:id/flow/drafts/:bank/eml',
      async ({ params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (params.bank.length > deps.maxName || !params.bank.trim() || /[\u0000-\u001f\u007f]/.test(params.bank))
          return error(400, 'That bank name is not right.')
        // With no saved draft the file still opens, with no banker or address to fill in.
        const found = draftRecord(l, params.bank)
        const saved =
          found?.kind === 'bank_draft'
            ? found
            : { bank: params.bank.trim(), banker: '', bankerEmail: null as string | null }
        const papers = await papersFor(l)
        if (!papers) return error(413, 'The papers are too big to send together. Send them in two emails.')
        const draft = bankDraft({
          booking: l.booking,
          bank: saved.bank,
          bankerName: saved.banker,
          bankerEmail: saved.bankerEmail,
          senderName: profile.name,
          papers: papers.map((p) => p.name)
        })
        const eml = buildEml(draft, papers)
        const file = safeName(`draft-${saved.bank}.eml`, new Set())
        return noStore(
          new Response(eml, {
            headers: { 'content-type': 'message/rfc822', 'content-disposition': `attachment; filename="${file}"` }
          })
        )
      }
    ],

    [
      'GET',
      '/api/bookings/:id/flow/papers.zip',
      async ({ params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        const papers = await papersFor(l)
        if (!papers) return error(413, 'The papers are too big to download together.')
        if (papers.length === 0) return error(404, 'No papers are on file yet.')
        const zip = zipStored(papers.map((p) => ({ name: p.name, bytes: p.bytes })))
        return noStore(
          new Response(zip, {
            headers: {
              'content-type': 'application/zip',
              'content-disposition': `attachment; filename="${safeName(`papers-${l.booking.id}.zip`, new Set())}"`
            }
          })
        )
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/mark-sent',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!WORK_PERSONAS.includes(profile.persona)) return forbidden('mark papers as sent')
        const b = await body(req)
        if (!b || !Array.isArray(b.banks) || b.banks.length < 1 || b.banks.length > MAX_BANKS)
          return error(400, `Pick between 1 and ${MAX_BANKS} banks.`)
        const banks: { bank: string; banker: string }[] = []
        for (const x of b.banks as Record<string, unknown>[]) {
          if (!x || !isString(x.bank) || !isString(x.banker))
            return error(400, 'Each bank needs a bank name and a banker.')
          if (x.bank.length > deps.maxName || x.banker.length > deps.maxName)
            return error(400, 'A bank or banker name is too long.')
          if (banks.some((y) => sameBank(y.bank, x.bank as string))) return error(400, 'A bank is listed twice.')
          banks.push({ bank: x.bank, banker: x.banker })
        }
        const results: MarkSentResponse['results'] = []
        for (const x of banks) {
          try {
            const done = await deps.recordApplication(l.booking, profile, x.bank, x.banker, null, null)
            if (done instanceof Response) return done
            results.push({ bank: x.bank.trim(), status: 'recorded' })
          } catch (e) {
            // A second click or a second tab meets the first one's application: that bank is already done.
            if (!(e instanceof OpenApplicationError)) throw e
            results.push({ bank: x.bank.trim(), status: 'already_open' })
          }
        }
        await deps.useWaitingPapers(l.booking.id)
        return json({ results } satisfies MarkSentResponse)
      }
    ],

    [
      'PUT',
      '/api/bookings/:id/flow/offers/:offerId',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!WORK_PERSONAS.includes(profile.persona)) return forbidden('edit an offer')
        const b = (await body(req)) as (OfferEditRequest & Record<string, unknown>) | null
        if (!b) return error(400, 'Send the offer fields to change.')
        const old = l.facts.records.find((r) => r.kind === 'offer' && r.offer.id === params.offerId)
        if (!old || old.kind !== 'offer') return error(404, 'That offer was not found.')
        if (!['bank', 'amountRm', 'ratePct', 'monthlyRm', 'acceptBy'].some((f) => f in b))
          return error(400, 'Send the offer fields to change.')
        const next: FlowOffer = { ...old.offer }
        const touched: (typeof next.aiRead)[number][] = []
        if ('bank' in b) {
          if (!isString(b.bank) || b.bank.length > deps.maxName)
            return error(400, 'Name the bank in 300 characters or fewer.')
          next.bank = b.bank.trim()
        }
        if ('amountRm' in b) {
          if (!money(b.amountRm, 5_000_000)) return error(400, 'The loan amount must be a number up to 5,000,000.')
          next.amountRm = sen(b.amountRm ?? null)
          touched.push('amountRm')
        }
        if ('ratePct' in b) {
          if (!money(b.ratePct, 20)) return error(400, 'The rate must be a number up to 20.')
          next.ratePct = sen(b.ratePct ?? null)
          touched.push('ratePct')
        }
        if ('monthlyRm' in b) {
          if (!money(b.monthlyRm, 1_000_000)) return error(400, 'The monthly payment must be a number up to 1,000,000.')
          next.monthlyRm = sen(b.monthlyRm ?? null)
          touched.push('monthlyRm')
        }
        if ('acceptBy' in b) {
          if (b.acceptBy !== null && !isIsoDate(b.acceptBy))
            return error(400, 'The accept-by date must look like 2026-12-31.')
          next.acceptBy = (b.acceptBy ?? null) as IsoDate | null
          touched.push('acceptBy')
        }
        // A person edited these fields, so they are no longer the AI's reading.
        next.aiRead = old.offer.aiRead.filter((f) => !touched.includes(f))
        next.source = 'staff'
        const id = flowId()
        const at = deps.stamp()
        next.id = id
        next.receivedAt = at
        // `replaces` keeps the old row stored but off the card; it is not part of the core offer.
        const row = toStored(l.booking.id, { kind: 'offer', id, createdAt: at, offer: next }, profile.name)
        try {
          await db.flow!.insert({ ...row, data: { ...row.data, replaces: old.offer.id } })
        } catch (e) {
          // A second edit of the same offer, stale or at the same moment: the unique index on `replaces` lets only the first land.
          if (e instanceof SQL.PostgresError && e.errno === '23505')
            return error(409, 'That offer was already changed. Refresh the page.')
          throw e
        }
        return json(next)
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/decision',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!WORK_PERSONAS.includes(profile.persona)) return forbidden('record this decision')
        const b = (await body(req)) as (DecisionRequest & Record<string, unknown>) | null
        if (!b || !isOneOf(b.choice, CHOICES)) return error(400, 'Pick one of the offer choices.')
        const choice = b.choice
        if ((choice === 'keep_trying' || choice === 'release') && profile.persona !== 'manager')
          return forbidden('release the unit or keep trying')
        if (b.note != null && (typeof b.note !== 'string' || b.note.length > MAX_NOTE || b.note.includes('\0')))
          return error(400, `A note can be up to ${MAX_NOTE} characters.`)
        if (b.until != null && !isIsoDate(b.until)) return error(400, 'The date must look like 2026-12-31.')
        const note = typeof b.note === 'string' && b.note.trim() ? b.note.trim() : undefined
        const facts = l.facts
        // An offer whose letter was dismissed, removed or moved away is not selectable, here again.
        // Replaced rows and offers without a live letter are dropped before each bank's latest offer is
        // picked, exactly as the view and the locked store pick it, so an older linked letter stands
        // again when a newer one was dismissed.
        const linked = new Set(l.docs.map((d) => d.id))
        const selectable = (o: FlowOffer) => !o.documentId || linked.has(o.documentId)
        const offers = latestOffers(
          facts.records.filter(
            (x) =>
              !(x.kind === 'offer' && facts.replaced.has(x.offer.id)) &&
              !(x.kind === 'offer' && x.offer.documentId && !linked.has(x.offer.documentId))
          )
        )
        const picked =
          b.offerId == null
            ? null
            : (offers.find((o) => o.id === b.offerId) ??
              facts.records.flatMap((r) => (r.kind === 'offer' && r.offer.id === b.offerId ? [r.offer] : []))[0])
        // A yes names one offer: it must be that bank's current offer, not an older row standing in for it.
        if (choice === 'says_yes' && picked && !offers.some((o) => o.id === picked.id))
          return error(409, 'That offer changed. Check it again.')
        // An older row of a bank stands in for its latest one.
        const offer = picked
          ? (offers.find((o) => sameBank(o.bank, picked.bank)) ?? (selectable(picked) ? picked : null))
          : null
        const needsOffer = choice === 'says_yes' || choice === 'better_rate' || choice === 'says_no'
        if (needsOffer && !offer) return error(400, 'Pick the offer first.')
        const at = deps.stamp()
        const decision: FlowRecord = {
          kind: 'offer_decision',
          id: flowId(),
          createdAt: at,
          offerId: offer?.id ?? null,
          choice,
          ...(b.until ? { until: b.until } : {}),
          ...(note ? { note } : {})
        }

        if (choice === 'says_yes') {
          if (!offer || !offer.bank.trim() || offer.amountRm === null)
            return error(400, 'Fill in the bank and the loan amount first.')
          const app = facts.summary.applications.find(
            (a) => sameBank(a.bank, offer.bank) && a.status !== 'rejected' && a.status !== 'withdrawn'
          )
          if (!app) return error(409, `No application to ${offer.bank} is on record for this booking.`)
          const refused = deps.caseRuleProblem(facts.summary, 'loan_approved', app.id)
          if (refused) return error(409, refused)
          const event: CaseEvent = {
            id: newId('EV'),
            bookingId: l.booking.id,
            applicationId: app.id,
            track: 'loan',
            kind: 'loan_approved',
            occurredAt: deps.occurredAtFor(null, at, facts.events),
            recordedAt: at,
            reportedBy: profile.name,
            verifiedBy: profile.name,
            status: 'confirmed',
            source: 'staff',
            messageId: null,
            document: null,
            note: `Approved by ${offer.bank}, loan amount RM ${offer.amountRm}. The buyer said yes.`
          }
          try {
            await db.flow!.decideYes({
              bookingId: l.booking.id,
              applicationId: app.id,
              offerId: offer.id,
              event,
              record: toStored(l.booking.id, decision, profile.name),
              reviewer: profile.name,
              at
            })
          } catch (e) {
            if (
              e instanceof YesTakenError ||
              e instanceof OfferChangedError ||
              e instanceof CaseClosedError ||
              e instanceof ApplicationNotOpenError
            )
              return error(409, e.message)
            throw e
          }
          // The yes wrote an event outside the cached snapshot's own methods.
          db.forgetSnapshot()
          await deps.useWaitingPapers(l.booking.id)
          const after = await reload(l.booking.id, profile)
          // The approval handed the case to another desk: this person can no longer open it, but their yes landed.
          if (after instanceof Response && after.status === 404) return json({ ok: true, moved: true })
          return after
        }

        if (choice === 'wait' || choice === 'still_wait') {
          const due = b.until ?? (choice === 'wait' ? earliestReminderDay(offers, facts.today) : null)
          if (!due || due <= facts.today) return error(400, 'Pick a reminder date after today.')
          const task = makeTask(l, 'call_buyer', WAIT_TITLE, due)
          const stored = toStored(l.booking.id, { ...decision, until: due } as FlowRecord, profile.name)
          stored.data.reminderTaskId = task.id
          await db.flow!.setWaitReminder({ bookingId: l.booking.id, record: stored, task, at: deps.stamp() })
          return reload(l.booking.id, profile)
        }

        if (choice === 'keep_trying' || choice === 'release') {
          const latest = [...facts.records].reverse().find((r) => r.kind === 'offer_decision')
          if (!latest || latest.kind !== 'offer_decision' || latest.choice !== 'says_no')
            return error(409, 'There is no "no" waiting for a decision.')
        }
        await record(l, profile, decision)
        return reload(l.booking.id, profile)
      }
    ],

    [
      'GET',
      '/api/bookings/:id/flow/spa-draft',
      async ({ params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        const draft = spaDraftFor(l.facts)
        if (!draft) return error(404, 'The eSPA details are not ready yet.')
        return json(draft satisfies SpaDraftResponse)
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/spa-review',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!LEGAL_PERSONAS.includes(profile.persona)) return forbidden('check the eSPA details')
        const b = await body(req)
        if (!b || !isOneOf(b.decision, ['approve', 'send_back'] as const))
          return error(400, 'Choose Approve or Send Back.')
        if (b.note != null && typeof b.note !== 'string') return error(400, 'Write the note as text.')
        const note = typeof b.note === 'string' ? b.note.trim() : ''
        if (note.length > MAX_NOTE || note.includes('\0'))
          return error(400, `A note can be up to ${MAX_NOTE} characters.`)
        if (b.decision === 'send_back' && !note) return error(400, 'Say what to fix when you send the details back.')
        if (!spaDraftFor(l.facts)) return error(409, 'The eSPA details are not ready yet.')
        const last = [...l.facts.records].reverse().find((r) => r.kind === 'spa_draft_review')
        const verdict = last && last.kind === 'spa_draft_review' ? last.verdict : null
        if (verdict === 'approved') return error(409, 'The eSPA details are already checked.')
        if (verdict === 'sent_back')
          return error(409, 'The draft was sent back. Sales has to send it to Legal again first.')
        // The check and the write are one step under the booking lock, so a second review at the same
        // moment meets the first one's verdict, re-read inside the lock, and changes nothing. An approval
        // also meets the eSPA details saved by then, re-read there: a gap refuses it.
        try {
          await db.flow!.spaReview({
            bookingId: l.booking.id,
            detailsMissing: (rows) =>
              espaDetailsMissing(
                l.facts,
                rows.map(toFlowRecord).filter((r) => r.kind === 'espa_details' || r.kind === 'espa_tick')
              ),
            record: toStored(
              l.booking.id,
              {
                kind: 'spa_draft_review',
                id: flowId(),
                createdAt: deps.stamp(),
                verdict: b.decision === 'approve' ? 'approved' : 'sent_back',
                ...(note ? { note } : {})
              },
              profile.name
            )
          })
        } catch (e) {
          const refused = refusal(e)
          if (refused) return refused
          throw e
        }
        return reload(l.booking.id, profile)
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/spa-resend',
      async ({ params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!WORK_PERSONAS.includes(profile.persona)) return forbidden('send the draft to Legal again')
        const last = [...l.facts.records].reverse().find((r) => r.kind === 'spa_draft_review')
        if (!last || last.kind !== 'spa_draft_review' || last.verdict !== 'sent_back')
          return error(409, 'The draft was not sent back, so there is nothing to send again.')
        await record(l, profile, { kind: 'spa_draft_review', id: flowId(), createdAt: deps.stamp(), verdict: 'resent' })
        return reload(l.booking.id, profile)
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/espa-details',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!ESPA_TYPE_PERSONAS.includes(profile.persona)) return forbidden('save the eSPA details')
        const b = await body(req)
        // What the person sent for the witness IC and mobile, before a masked value is read as "unchanged".
        const sent = { ...(b?.witness && typeof b.witness === 'object' ? (b.witness as Record<string, unknown>) : {}) }
        const latest = [...l.facts.records].reverse().find((r) => r.kind === 'espa_details')
        const checked = checkEspaDetails(b, latest?.kind === 'espa_details' ? latest.witness : null)
        if (checked instanceof Response) return checked
        // A blank or missing detail keeps what is stored; only typed details are set, and ticked. A masked
        // witness IC or mobile means "unchanged", judged here, never against the pre-lock copy: the stored
        // values are re-read inside the lock by `make`.
        const changes: Partial<Record<EspaDetailKey, string>> = {}
        for (const g of ['buyer', 'witness'] as const)
          for (const [k, v] of Object.entries(checked[g])) {
            const masked = g === 'witness' && (k === 'ic' || k === 'mobile') && /[*\u2022]/.test(String(sent[k] ?? ''))
            if (v !== null && !masked) changes[`${g}.${k}` as EspaDetailKey] = v
          }
        return espaWrite(l, profile, (c) => valuesItems(c, changes), 'saveEspaDetails')
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/espa-items/:key/:op',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        const op = params.op
        if (!['tick', 'untick', 'undo', 'request', 'value'].includes(op)) return error(404, 'Not found')
        const allowed = op === 'request' ? ESPA_REQUEST_PERSONAS : op === 'value' ? ESPA_TYPE_PERSONAS : ESPA_PERSONAS
        if (!allowed.includes(profile.persona))
          return forbidden(op === 'request' ? 'ask for a new document' : 'change the eSPA details')
        const key = params.key as EspaDetailKey
        if (!ESPA_KEYS.includes(key)) return error(400, 'That is not an eSPA detail.')
        if (op === 'request' && HAND_ONLY.includes(key))
          return error(400, 'That detail has no document to ask for. Type it in.')
        if (op === 'value') {
          const b = await body(req)
          const v = detail(b?.value)
          if (v === undefined || v === null)
            return error(400, `Each eSPA detail is text of up to ${MAX_DETAIL} characters.`)
          const bad = espaValueProblem(key, v)
          if (bad) return error(400, bad)
          return espaWrite(l, profile, (c) => valuesItems(c, { [key]: v }))
        }
        const build = { tick: tickItem, untick: untickItem, undo: undoItem, request: requestItem }[
          op as 'tick' | 'untick' | 'undo' | 'request'
        ]
        return espaWrite(l, profile, (c) => build(c, key))
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/keyed-into-hims',
      async ({ params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!WORK_PERSONAS.includes(profile.persona)) return forbidden('mark the eSPA as keyed into HIMS')
        // The summary's case rules are not re-read by the database; approval and "already keyed" are.
        const refused = deps.caseRuleProblem(l.summary, 'spa_appointment_set', null)
        if (refused) return error(409, refused)
        const at = deps.stamp()
        const today = l.facts.today
        const event: CaseEvent = {
          id: newId('EV'),
          bookingId: l.booking.id,
          applicationId: null,
          track: 'legal',
          // shortcut: the kind keeps its old name; rename it with a migration only if a second meaning ever appears
          kind: 'spa_appointment_set',
          occurredAt: deps.occurredAtFor(null, at, l.facts.events),
          recordedAt: at,
          reportedBy: profile.name,
          verifiedBy: profile.name,
          status: 'confirmed',
          source: 'staff',
          messageId: null,
          document: null,
          note: `Sent For Signing On ${today}`
        }
        // The checks and the write are one step under the booking lock, so a second click at the same
        // moment meets the first one's confirmed event, re-read inside the lock, and records nothing.
        try {
          await db.flow!.setSigningDate({
            bookingId: l.booking.id,
            event,
            task: makeTask(l, 'schedule_spa', SIGNING_TITLE, addWorkingDays(today, 3)),
            at
          })
        } catch (e) {
          const bad = refusal(e)
          if (bad) return bad
          throw e
        }
        // The event was written outside the cached snapshot's own methods.
        db.forgetSnapshot()
        return reload(l.booking.id, profile)
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/buyer-ready',
      async ({ params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!WORK_PERSONAS.includes(profile.persona)) return forbidden('mark the buyer as ready')
        try {
          await db.flow!.buyerReady({
            bookingId: l.booking.id,
            record: toStored(
              l.booking.id,
              { kind: 'buyer_ready', id: flowId(), createdAt: deps.stamp(), by: profile.name },
              profile.name
            )
          })
        } catch (e) {
          const refused = refusal(e)
          if (refused) return refused
          throw e
        }
        return reload(l.booking.id, profile)
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/signers',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!WORK_PERSONAS.includes(profile.persona)) return forbidden('tick who signed')
        const b = await body(req)
        if (!b || !isOneOf(b.who, SIGNERS)) return error(400, 'Choose who signed.')
        if (b.on != null && !isIsoDate(b.on)) return error(400, 'The day must look like 2026-12-31.')
        const on = (b.on ?? l.facts.today) as IsoDate
        if (on > l.facts.today) return error(400, 'The day cannot be in the future.')
        try {
          await db.flow!.tickSigner({
            bookingId: l.booking.id,
            record: toStored(
              l.booking.id,
              {
                kind: 'signer_signed',
                id: flowId(),
                createdAt: deps.stamp(),
                who: b.who,
                on,
                source: 'ticked',
                by: profile.name
              },
              profile.name
            )
          })
        } catch (e) {
          const refused = refusal(e)
          if (refused) return refused
          throw e
        }
        return reload(l.booking.id, profile)
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/signers/untick',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!WORK_PERSONAS.includes(profile.persona)) return forbidden('take a tick back')
        const b = await body(req)
        if (!b || !isOneOf(b.who, SIGNERS)) return error(400, 'Choose who to take the tick back for.')
        const at = deps.stamp()
        try {
          await db.flow!.untickSigner({
            bookingId: l.booking.id,
            now: at,
            record: toStored(
              l.booking.id,
              { kind: 'signer_unticked', id: flowId(), createdAt: at, who: b.who, by: profile.name },
              profile.name
            )
          })
        } catch (e) {
          const refused = refusal(e)
          if (refused) return refused
          throw e
        }
        return reload(l.booking.id, profile)
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/option/slip',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!OPTION_PERSONAS.includes(profile.persona)) return forbidden('add a deposit slip')
        const blocked = optionBlocked(l)
        if (blocked) return blocked
        if (optionConfirmed(l.facts.records)) return error(409, REFUSE_CONFIRMED)
        const length = Number(req.headers.get('content-length'))
        if (Number.isFinite(length) && length > MAX_FILE_BYTES + 64 * 1024)
          return error(413, 'That file is too big. Upload a file of 15 MB or less.')
        if (!(req.headers.get('content-type') ?? '').startsWith('multipart/form-data'))
          return error(400, 'Send the slip as a file upload.')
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
        if (!kind) return error(415, SLIP_TYPES)
        const fileName = safeFileName(file.name)
        const ext = fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : null
        if (ext !== null && !SLIP_EXT[kind].includes(ext))
          return error(415, `The file name ends in .${ext} but the file is not that kind. ${SLIP_TYPES}`)
        // Plain text extraction only (OCR is not AI). The text is read here and dropped: never logged, stored or sent anywhere.
        let reading: ReturnType<typeof readSlip>
        try {
          reading = readSlip((await extractText(bytes, SLIP_MIME[kind])).text)
        } catch {
          reading = { amountSen: null, date: null, reference: null }
        }
        const sha256 = new Bun.CryptoHasher('sha256').update(bytes).digest('hex')
        const at = deps.stamp()
        const documentId = newId('DOC')
        await db.insertDocument(
          {
            id: documentId,
            fileName,
            mime: SLIP_MIME[kind],
            size: bytes.length,
            sha256,
            uploadedBy: profile.name,
            uploadedById: profile.id,
            uploadedAt: at
          },
          bytes
        )
        try {
          await db.flow!.writeOption({
            bookingId: l.booking.id,
            linkDocumentId: documentId,
            make: (state) => {
              if (state.signed) throw new FlowRefusedError(REFUSE_SIGNED)
              if (confirmedIn(state)) throw new FlowRefusedError(REFUSE_CONFIRMED)
              if (state.slipShas.includes(sha256)) throw new FlowRefusedError('That slip is already added.')
              const latest = optionOf(state)
              // A total with an unreadable part is unknown: staff type the true total (R11).
              const paidSen =
                latest === null
                  ? reading.amountSen
                  : latest.paidSen === null || reading.amountSen === null
                    ? null
                    : latest.paidSen + reading.amountSen
              return toStored(
                l.booking.id,
                snapshot(
                  latest,
                  {
                    paidSen,
                    slipDocumentIds: [...(latest?.slipDocumentIds ?? []), documentId],
                    slipDate: (reading.date as IsoDate | null) ?? latest?.slipDate ?? null,
                    reference: maskReference(reading.reference) ?? latest?.reference ?? null
                  },
                  profile.name,
                  at
                ),
                profile.name
              )
            }
          })
        } catch (e) {
          // No orphan slip: the document was never linked, so dismissing it deletes its bytes.
          // Retry once; a failure leaves the bytes to the 72-hour purge and says so (fixed line, no text).
          for (let tries = 0; tries < 2; tries++) {
            try {
              await db.dismissDocument(documentId, at)
              break
            } catch {
              if (tries === 1) console.error('option slip: refused slip could not be removed, the purge will take it')
            }
          }
          const refused = refusal(e)
          if (refused) return refused
          throw e
        }
        return reload(l.booking.id, profile)
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/option',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!OPTION_PERSONAS.includes(profile.persona)) return forbidden('save the option deposit')
        const b = await body(req)
        if (!b) return error(400, 'Send the deposit details.')
        const has = (k: string) => b[k] !== undefined
        if (
          has('paidSen') &&
          !(Number.isInteger(b.paidSen) && (b.paidSen as number) > 0 && (b.paidSen as number) <= MAX_PAID_SEN)
        )
          return error(400, 'The amount paid must be a whole number of sen above zero.')
        if (has('slipDate') && !isIsoDate(b.slipDate)) return error(400, 'The slip date must look like 2026-12-31.')
        if (has('endsOn') && !isIsoDate(b.endsOn)) return error(400, 'The option end date must look like 2026-12-31.')
        // The reference may be personal data: its text is never echoed back.
        if (
          has('reference') &&
          !(typeof b.reference === 'string' && b.reference.length <= 60 && !b.reference.includes('\0'))
        )
          return error(400, 'The reference is text of up to 60 characters.')
        if (!['paidSen', 'slipDate', 'reference', 'endsOn'].some(has)) return error(400, 'Send at least one detail.')
        const blocked = optionBlocked(l)
        if (blocked) return blocked
        const at = deps.stamp()
        try {
          await db.flow!.writeOption({
            bookingId: l.booking.id,
            make: (state) => {
              if (state.signed) throw new FlowRefusedError(REFUSE_SIGNED)
              if (confirmedIn(state) && (has('paidSen') || has('slipDate') || has('reference')))
                throw new FlowRefusedError(REFUSE_CONFIRMED)
              if (!state.latest && !has('paidSen') && !has('slipDate') && !has('reference'))
                throw new FlowRefusedError('Add the slip or the amount paid before the option end date.')
              const change: Partial<OptionRecord> = {}
              if (has('paidSen')) change.paidSen = b.paidSen as number
              if (has('slipDate')) change.slipDate = b.slipDate as IsoDate
              if (has('reference')) change.reference = maskReference((b.reference as string).trim() || null)
              if (has('endsOn')) change.endsOn = b.endsOn as IsoDate
              return toStored(l.booking.id, snapshot(optionOf(state), change, profile.name, at), profile.name)
            }
          })
        } catch (e) {
          const refused = refusal(e)
          if (refused) return refused
          throw e
        }
        return reload(l.booking.id, profile)
      }
    ],

    [
      'POST',
      '/api/bookings/:id/flow/option/confirm',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!OPTION_PERSONAS.includes(profile.persona)) return forbidden('confirm the deposit')
        const b = await body(req)
        if (!b || typeof b.optionId !== 'string' || !Number.isInteger(b.paidSen))
          return error(400, 'Send the deposit you checked.')
        const blocked = optionBlocked(l)
        if (blocked) return blocked
        const seen = { optionId: b.optionId, paidSen: b.paidSen as number }
        const at = deps.stamp()
        try {
          await db.flow!.writeOption({
            bookingId: l.booking.id,
            make: (state) => {
              if (state.signed) throw new FlowRefusedError(REFUSE_SIGNED)
              const latest = optionOf(state)
              if (!latest) throw new FlowRefusedError('There is no deposit to confirm.')
              if (latest.id !== seen.optionId || latest.paidSen !== seen.paidSen)
                throw new FlowRefusedError('The deposit changed. Check it again.')
              if (latest.paidSen === null || latest.paidSen <= 0)
                throw new FlowRefusedError('Enter the amount paid before confirming.')
              if (confirmedIn(state)) throw new FlowRefusedError(REFUSE_CONFIRMED)
              if (overOptionLimit(latest.paidSen, state.priceRm))
                throw new FlowRefusedError('This is over the 5% limit. Check before accepting.')
              return toStored(
                l.booking.id,
                {
                  kind: 'option_confirmed',
                  id: flowId(),
                  createdAt: at,
                  optionId: latest.id,
                  paidSen: latest.paidSen,
                  by: profile.name
                },
                profile.name
              )
            }
          })
        } catch (e) {
          const refused = refusal(e)
          if (refused) return refused
          throw e
        }
        return reload(l.booking.id, profile)
      }
    ],

    [
      'GET',
      '/api/flow/options',
      async ({ profile }) => {
        if (!db.flow || !OPTION_PERSONAS.includes(profile.persona)) return json({ options: {} })
        const [rows, data] = await Promise.all([db.flow.latestOptions(), db.caseData()])
        const options: Record<string, { paidSen: number | null; limitSen: number }> = {}
        for (const row of rows) {
          const booking = data.bookings.find((x) => x.id === row.bookingId)
          if (!booking || !(await deps.canAccess(booking, profile))) continue
          const o = toFlowRecord(row) as OptionRecord
          options[row.bookingId] = { paidSen: o.paidSen, limitSen: optionLimitSen(booking.priceRm) }
        }
        return json({ options })
      }
    ]
  ]
  return routes
}
