/** Builds the card page's answer: the core card for this person, and what they may do now. Pure over what the routes gathered. */
import { nextCard, requiredPapers, spaChecks } from '@mortar/core'
import type {
  Booking,
  CaseEvent,
  CaseSummary,
  LoanApplication,
  DocumentKind,
  FlowCard,
  FlowOffer,
  FlowRecord,
  IsoDate,
  Persona,
  Task
} from '@mortar/core'
import { latestOffers, sameBank } from './records'
import type { FlowActionId, FlowActionView, FlowView } from './types'

export const WORK_PERSONAS: readonly Persona[] = ['sales-admin', 'loan-admin', 'manager']
export const LEGAL_PERSONAS: readonly Persona[] = ['legal-admin', 'manager']

const LABELS: Record<DocumentKind, string> = {
  payslip: 'Payslip',
  epf_statement: 'EPF Statement',
  bank_statement: 'Bank Statement',
  ic_copy: 'IC Copy',
  employment_letter: 'Employment Letter',
  tax_form: 'Tax Form'
}

export interface FlowFacts {
  booking: Booking
  summary: CaseSummary
  applications: LoanApplication[]
  /** Banks used across all bookings, most used first (at most 5), with the banker last used; staff names only. */
  candidates: { bank: string; banker: string }[]
  events: CaseEvent[]
  tasks: Task[]
  /** Every stored record, replaced offers included. */
  records: FlowRecord[]
  /** Ids of offers that a later edit replaced. */
  replaced: Set<string>
  papersOnFile: DocumentKind[]
  /** Papers with a stored, eligible document: linked to this booking and covered by a confirmed receipt. */
  papersWithFile: DocumentKind[]
  /** Documents still linked to this booking (not dismissed, removed or moved away); an offer's paper must be among them. */
  linkedDocumentIds: string[]
  today: IsoDate
}

/** Who may take a card's main button; the others see the card without it. */
const MAIN_ROLES: Partial<Record<string, readonly Persona[]>> = {
  review_spa: LEGAL_PERSONAS,
  release_or_keep: ['manager'],
  drop_papers: ['sales-admin', 'loan-admin', 'legal-admin', 'manager'],
  open_case: ['sales-admin', 'loan-admin', 'legal-admin', 'manager']
}
const mayDo = (persona: Persona, action: string) => (MAIN_ROLES[action] ?? WORK_PERSONAS).includes(persona)

export const isCash = (booking: Booking) => booking.financing === 'cash'

/** The confirmed approval, if any, with the bank it came from. */
function approval(f: FlowFacts) {
  const event = f.events.find((e) => e.kind === 'loan_approved' && e.status === 'confirmed')
  const bank = event && f.summary.applications.find((a) => a.id === event.applicationId)?.bank
  return event ? { event, bank: bank ?? '' } : null
}

/** The eSPA details are shown only after a confirmed approval, or at once for a cash buyer. */
export function spaDraftFor(f: FlowFacts): FlowView['spaDraft'] {
  const accepted = approval(f)
  if (!accepted && !isCash(f.booking)) return undefined
  // The offer the buyer said yes to stands, even if a later row of that bank arrives or edits it.
  const yes = [...f.records].reverse().find((r) => r.kind === 'offer_decision' && r.choice === 'says_yes')
  const named =
    yes?.kind === 'offer_decision' ? f.records.find((r) => r.kind === 'offer' && r.offer.id === yes.offerId) : undefined
  const found =
    named?.kind === 'offer'
      ? named.offer
      : accepted &&
        latestOffers(f.records.filter((x) => !(x.kind === 'offer' && f.replaced.has(x.offer.id)))).find((o) =>
          sameBank(o.bank, accepted.bank)
        )
  const offer: FlowOffer = found ?? {
    id: '',
    bank: accepted?.bank ?? 'Cash',
    amountRm: accepted ? null : 0,
    ratePct: null,
    monthlyRm: null,
    acceptBy: null,
    nameUnit: accepted ? 'unverified' : 'match',
    documentId: null,
    aiRead: [],
    source: 'staff',
    receivedAt: `${f.today}T00:00:00+08:00`
  }
  const { fields, problems } = spaChecks({ booking: f.booking, offer })
  const acceptedOffer = named?.kind === 'offer' ? named.offer : null
  return {
    fields,
    problems,
    accepted: acceptedOffer ? { nameUnit: acceptedOffer.nameUnit, documentId: acceptedOffer.documentId } : null
  }
}

const OFFER_CARDS: FlowCard['id'][] = [
  'waiting_for_banks',
  'bank_slow',
  'waiting_for_all_offers',
  'wait_ask_again',
  'offer_ready',
  'offer_unclear',
  'better_rate_waiting',
  'all_answered'
]

const extras = (card: FlowCard, first: string): [FlowActionId, string][] => {
  const out: [FlowActionId, string][] = []
  const id = card.id
  if (id === 'papers_missing') out.push(['copy_message', 'Copy Message'])
  if (id === 'ready_to_submit' || id === 'drafts_saved') {
    out.push(['save_drafts', 'Save Drafts'], ['download_papers', 'Download Papers'])
  }
  if (['offer_ready', 'all_answered', 'better_rate_waiting', 'wait_ask_again', 'offer_unclear'].includes(id)) {
    out.push(['edit_offer', 'Edit The Offer'])
  }
  if (['offer_ready', 'better_rate_waiting', 'wait_ask_again'].includes(id)) {
    out.push(
      ['better_rate', 'Ask For A Better Rate'],
      ['says_no', `${first} Says No`],
      ['wait', id === 'wait_ask_again' ? 'Keep Waiting' : `${first} Wants To Wait For All Offers`]
    )
  }
  if (id === 'all_answered') out.push(['better_rate', 'Ask For A Better Rate'], ['says_no', `${first} Says No`])
  // A letter of offer can be dropped at any step where an offer may arrive.
  if (OFFER_CARDS.includes(id)) out.push(['drop_papers', 'Choose The Offer Letter'])
  if (id === 'spa_review') out.push(['send_back', 'Send Back'])
  return out
}

const BANK_STATUS: Record<string, string> = {
  submitted: 'Deciding',
  documents_pending: 'Wants more papers',
  approved: 'Approved',
  rejected: 'Said no',
  withdrawn: 'Withdrawn'
}

const EVENT_TEXT: Partial<Record<CaseEvent['kind'], (bank: string, e: CaseEvent) => string>> = {
  documents_received: (_bank, e) => (e.document ? `Filed the ${LABELS[e.document]}` : 'Filed a paper'),
  loan_submitted: (b) => `Recorded the papers sent to ${b}`,
  loan_approved: (b) => `Recorded ${b}'s approval`,
  loan_rejected: (b) => `Recorded ${b}'s answer: no`,
  spa_appointment_set: () => 'Recorded the signing date',
  spa_signed: () => 'Recorded the signed SPA'
}

/** The last three real things: confirmed case updates and flow notes, newest first. */
function didThis(f: FlowFacts) {
  const bankOf = (e: CaseEvent) => f.summary.applications.find((a) => a.id === e.applicationId)?.bank ?? 'the bank'
  const rows: { at: string; text: string }[] = []
  for (const e of f.events) {
    const text = e.status === 'confirmed' ? EVENT_TEXT[e.kind]?.(bankOf(e), e) : undefined
    if (text) rows.push({ at: e.recordedAt, text })
  }
  for (const r of f.records) {
    if (r.kind === 'offer') rows.push({ at: r.createdAt, text: `Read ${r.offer.bank || 'a bank'}'s offer` })
    if (r.kind === 'bank_draft') rows.push({ at: r.createdAt, text: `Saved the draft for ${r.bank}` })
    if (r.kind === 'spa_draft_review') {
      rows.push({
        at: r.createdAt,
        text: {
          approved: 'Legal checked the eSPA details',
          sent_back: 'Legal sent the eSPA details back',
          resent: 'Sent the eSPA details to Legal again'
        }[r.verdict]
      })
    }
  }
  return rows
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, 3)
    .map((r) => ({ at: r.at as FlowView['didThis'][number]['at'], text: r.text }))
}

export function buildView(f: FlowFacts, persona: Persona): FlowView {
  // An edited offer replaces the row it was made from; the old row stays stored.
  const replacedFree = f.records.filter((r) => !(r.kind === 'offer' && f.replaced.has(r.offer.id)))
  // An offer whose letter was dismissed, removed or moved to another booking is no longer selectable.
  const linked = new Set(f.linkedDocumentIds)
  const records = replacedFree.filter(
    (r) => r.kind !== 'offer' || !r.offer.documentId || linked.has(r.offer.documentId)
  )
  const card = nextCard({ ...f, records, persona })
  const first = f.booking.buyer.name.split(/\s+/)[0] ?? 'The buyer'
  const actions: FlowActionView[] = []
  if (card.button && mayDo(persona, card.button.action)) {
    actions.push({ id: card.button.action, label: card.button.label, main: true })
  }
  for (const [id, label] of extras(card, first)) {
    const allowed =
      id === 'copy_message' || id === 'download_papers'
        ? true
        : id === 'drop_papers'
          ? mayDo(persona, 'drop_papers')
          : id === 'send_back'
            ? LEGAL_PERSONAS.includes(persona)
            : WORK_PERSONAS.includes(persona)
    if (allowed) actions.push({ id, label, main: false })
  }
  const onFile = new Set(f.papersOnFile)
  const withFile = new Set(f.papersWithFile)
  const drafts = new Map<string, { bank: string; banker: string; bankerEmail: string | null }>()
  for (const r of f.records)
    if (r.kind === 'bank_draft')
      drafts.set(r.bank.trim().toLowerCase(), { bank: r.bank, banker: r.banker, bankerEmail: r.bankerEmail })
  const banks: FlowView['banks'] = f.summary.applications.map((a) => ({
    bank: a.bank,
    banker: f.applications.find((x) => x.id === a.id)?.banker ?? '',
    status: BANK_STATUS[a.status] ?? 'Deciding'
  }))
  // Before the papers go out, the banks to pick from: this booking's own, then the most used elsewhere.
  if (card.id === 'ready_to_submit' || card.id === 'drafts_saved') {
    const own = f.booking.bankApplied?.trim()
    const pool = [
      ...(own ? [{ bank: own, banker: f.candidates.find((c) => sameBank(c.bank, own))?.banker ?? '' }] : []),
      ...f.candidates,
      ...[...drafts.values()]
    ]
    for (const c of pool) {
      if (banks.some((b) => sameBank(b.bank, c.bank))) continue
      const d = drafts.get(c.bank.trim().toLowerCase())
      banks.push(
        d
          ? { bank: c.bank, banker: d.banker, status: 'draft_saved', bankerEmail: d.bankerEmail }
          : { bank: c.bank, banker: c.banker, status: 'candidate' }
      )
    }
    // A bank with a saved draft says so, with the draft's banker address; the others keep their own status.
    for (const b of banks) {
      const d = drafts.get(b.bank.trim().toLowerCase())
      if (d) Object.assign(b, { status: 'draft_saved', bankerEmail: d.bankerEmail })
    }
  }
  return {
    card,
    actions,
    progressStep: card.step,
    didThis: didThis(f),
    offers: latestOffers(records),
    banks,
    papers: requiredPapers(isCash(f.booking)).map((document) => ({
      document,
      label: LABELS[document],
      onFile: onFile.has(document),
      hasFile: withFile.has(document)
    })),
    ...(spaDraftFor(f) ? { spaDraft: spaDraftFor(f) } : {})
  }
}
