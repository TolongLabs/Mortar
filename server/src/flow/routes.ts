/**
 * `/api/bookings/:id/flow...`: the simple booking flow. Every route checks, in this order: the session
 * (the dispatcher), that the booking exists and the person may open it (404), their role (403), the input
 * (400), then the state of the case (409). Nothing here sends mail; drafts are files and text a person sends.
 * Errors are plain English and never carry a name, IC, phone, email body or document text.
 */
import { SQL } from 'bun'
import {
  bankDraft,
  earliestReminderDay,
  requiredPapers,
  summarizeCases,
  USUAL_PAPERS,
  workingDayBefore
} from '@mortar/core'
import type {
  Booking,
  CaseEvent,
  CaseSummary,
  DocumentKind,
  FlowOffer,
  FlowRecord,
  IsoDate,
  IsoDateTime,
  OfferChoice,
  ReadyEmail,
  Snapshot,
  StaffProfile,
  Task
} from '@mortar/core'
import { OpenApplicationError, type Database } from '../../db/index'
import {
  ApplicationNotOpenError,
  CaseClosedError,
  OfferChangedError,
  SigningDateTakenError,
  SpaNotApprovedError,
  SpaReviewTakenError,
  YesTakenError
} from '../../db/flow'
import { body, error, isIsoDate, isOneOf, isString, json, newId } from '../util'
import { buildEml, paperName, safeName } from './eml'
import { flowId, latestOffers, sameBank, toFlowRecord, toStored } from './records'
import type { DecisionRequest, DraftsResponse, MarkSentResponse, OfferEditRequest, SpaDraftResponse } from './types'
import { buildView, LEGAL_PERSONAS, spaDraftFor, WORK_PERSONAS, type FlowFacts } from './view'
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

/** The wait reminder and the signing reminder titles. Tasks are found again by recorded id, never by these. */
const WAIT_TITLE = 'Ask whether the buyer is still waiting for the other offers'
const SIGNING_TITLE = 'Get ready for the signing day'
const MAX_PAPERS_BYTES = 40 * 1024 * 1024
const MAX_BANKS = 8
const MAX_NOTE = 300
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/
const KINDS = new Set<string>(USUAL_PAPERS)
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

export function flowRoutes(deps: FlowRouteDeps): {
  routes: [string, string, Handler][]
  /** `snapshot` is already scoped to the person. */
  readyEmails(snapshot: Snapshot, profile: StaffProfile): Promise<ReadyEmail[]>
} {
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

  /** Steps 1 and 2 of the check order: the booking, then its desk. Returns the facts, or the 404. */
  async function load(
    id: string,
    profile: StaffProfile,
    /** Every booking's records, when many are loaded at once. */
    all?: { data: Awaited<ReturnType<typeof db.caseData>>; summaries: CaseSummary[] }
  ): Promise<Loaded | Response> {
    const booking = await db.getBooking(id)
    if (!booking || !(await deps.canAccess(booking, profile))) return error(404, `booking ${id} not found`)
    if (!db.flow) return error(503, 'The booking flow is not available on this server.')
    const summary = all ? all.summaries.find((s) => s.bookingId === id) : await deps.summaryFor(id)
    if (!summary) return error(404, `booking ${id} not found`)
    const [data, stored, docs] = await Promise.all([
      all?.data ?? db.caseData(),
      db.flow.list(id),
      db.documentsForBooking(id)
    ])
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
      candidates: topBanks(data.applications, data.events),
      events,
      tasks: data.tasks.filter((t) => t.bookingId === id),
      records: stored.map(toFlowRecord),
      replaced: new Set(stored.flatMap((x) => (typeof x.data.replaces === 'string' ? [x.data.replaces] : []))),
      papersOnFile: [...papers],
      papersWithFile,
      linkedDocumentIds: live.map((d) => d.id),
      today: deps.today()
    }
    return { booking, summary, facts, docs: live }
  }

  const view = (l: Loaded, profile: StaffProfile) => buildView(l.facts, profile.persona)
  const reload = async (id: string, profile: StaffProfile) => {
    const l = await load(id, profile)
    return l instanceof Response ? l : json(view(l, profile))
  }
  const forbidden = (what: string) => error(403, `Your role cannot ${what}.`)
  const record = (l: Loaded, profile: StaffProfile, r: FlowRecord) =>
    db.flow!.insert(toStored(l.booking.id, r, profile.name))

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
        // The papers go to the banks, so only the desks that send them may download the bundle.
        if (!WORK_PERSONAS.includes(profile.persona)) return forbidden('download the papers')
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
        // moment meets the first one's verdict, re-read inside the lock, and changes nothing.
        try {
          await db.flow!.spaReview({
            bookingId: l.booking.id,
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
          if (e instanceof SpaReviewTakenError) return error(409, e.message)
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
      '/api/bookings/:id/flow/signing-date',
      async ({ req, params, profile }) => {
        const l = await load(params.id, profile)
        if (l instanceof Response) return l
        if (!WORK_PERSONAS.includes(profile.persona)) return forbidden('set the signing date')
        const b = await body(req)
        if (!b || !isIsoDate(b.date)) return error(400, 'The signing date must look like 2026-12-31.')
        const date = b.date as IsoDate
        if (date < l.facts.today) return error(400, 'Pick a signing date from today on.')
        const last = [...l.facts.records].reverse().find((r) => r.kind === 'spa_draft_review')
        const approved = last?.kind === 'spa_draft_review' && last.verdict === 'approved'
        if (!approved) return error(409, 'Legal has to check the eSPA details before a signing date is set.')
        const refused = deps.caseRuleProblem(l.summary, 'spa_appointment_set', null)
        if (refused) return error(409, refused)
        const at = deps.stamp()
        const event: CaseEvent = {
          id: newId('EV'),
          bookingId: l.booking.id,
          applicationId: null,
          track: 'legal',
          kind: 'spa_appointment_set',
          occurredAt: deps.occurredAtFor(null, at, l.facts.events),
          recordedAt: at,
          reportedBy: profile.name,
          verifiedBy: profile.name,
          status: 'confirmed',
          source: 'staff',
          messageId: null,
          document: null,
          note: `Appointment On ${date}`
        }
        // The appointment check and the write are one step under the booking lock, so a second click at
        // the same moment meets the first one's confirmed appointment, re-read inside the lock, and
        // records nothing.
        try {
          await db.flow!.setSigningDate({
            bookingId: l.booking.id,
            event,
            task: makeTask(l, 'schedule_spa', SIGNING_TITLE, workingDayBefore(date, l.facts.today)),
            at
          })
        } catch (e) {
          if (
            e instanceof SigningDateTakenError ||
            e instanceof SpaReviewTakenError ||
            e instanceof SpaNotApprovedError ||
            e instanceof CaseClosedError
          )
            return error(409, e.message)
          throw e
        }
        // The appointment wrote an event outside the cached snapshot's own methods.
        db.forgetSnapshot()
        return reload(l.booking.id, profile)
      }
    ]
  ]
  /**
   * Worked out on every read, from the same card and facts as the flow page, so whatever takes the card
   * away there takes the email away here.
   */
  async function readyEmails(snapshot: Snapshot, profile: StaffProfile): Promise<ReadyEmail[]> {
    const summaries = summarizeCases(snapshot, snapshot.meta.referenceDate)
    const out: { at: number; row: ReadyEmail }[] = []
    let all: Parameters<typeof load>[2]
    for (const summary of summaries) {
      // A cheap first look, so only bookings that can be ready are read in full.
      if (summary.applications.length > 0 || summary.spaSigned || summary.buyerWithdrew) continue
      if (summary.stage === 'cancelled' || summary.stage === 'lapsed') continue
      const received = snapshot.events.filter(
        (e) => e.bookingId === summary.bookingId && e.kind === 'documents_received' && e.status === 'confirmed'
      )
      const onFile = new Set([...(summary.papersOnFile ?? []), ...received].map((p) => p.document))
      if (!requiredPapers(false).every((d) => onFile.has(d))) continue
      if (!all) {
        const data = await db.caseData()
        all = { data, summaries: summarizeCases(data, deps.today()) }
      }
      const l = await load(summary.bookingId, profile, all)
      // Not this person's to open.
      if (l instanceof Response && l.status === 404) continue
      if (l instanceof Response) throw new Error(`the flow could not be read: ${l.status}`)
      const flow = view(l, profile)
      // Only the `ready_to_submit` card offers this, and only to the desks that submit.
      if (!flow.actions.some((a) => a.id === 'review_drafts')) continue
      const first = flow.banks[0]
      const papers = flow.papers.filter((p) => p.onFile)
      const row: ReadyEmail = {
        bookingId: summary.bookingId,
        sentence: flow.card.sentence,
        bank: first?.bank ?? null,
        banks: flow.banks.length,
        // The flow asks for a missing banker before it writes any email, so there is none to show yet.
        email:
          first && flow.banks.every((b) => b.banker.trim() !== '')
            ? bankDraft({
                booking: l.booking,
                bank: first.bank,
                bankerName: first.banker,
                bankerEmail: null,
                senderName: profile.name,
                papers: papers.filter((p) => p.hasFile).map((p) => p.label)
              })
            : null,
        notAttached: papers.filter((p) => !p.hasFile).map((p) => p.label)
      }
      out.push({ at: Math.max(...received.map((e) => Date.parse(e.recordedAt))), row })
    }
    return out.sort((a, b) => b.at - a.at || a.row.bookingId.localeCompare(b.row.bookingId)).map(({ row }) => row)
  }

  return { routes, readyEmails }
}
