/**
 * One plain next action per open case: who to contact, how, why it comes first and what to say.
 * Pure rules over the confirmed case summary; no AI picks anything here (AI may only reword `say`).
 * The queue order is fixed: a loan offer about to end, a buyer in doubt, papers missing, a bank gone
 * quiet, an SPA signing not set, then the unit's value.
 */
import { ballInCourt } from './ball'
import { DOCUMENT_LABELS } from './sim/cases'
import type { Booking, CaseSummary, DocumentKind, IsoDate, Task } from './types'
import { requiredPapers } from './flow/nextCard'

export type ActionKind = 'call' | 'whatsapp' | 'documents' | 'bank' | 'signing' | 'decide' | 'none'
export type ActionWhy =
  'offer_expiring' | 'buyer_doubt' | 'papers_missing' | 'bank_silent' | 'signing_not_set' | 'value' | 'other'

export interface TellAction {
  bookingId: string
  kind: ActionKind
  /** How to reach the person; `null` when the action is not a message or call, or the buyer has no phone on record. */
  channel: 'call' | 'whatsapp' | null
  /** Who to contact, or who decides. */
  who: string
  sentence: string
  /** The "Why first" chip, plain words. */
  why: string
  whyKind: ActionWhy
  /** The rule's own wording of what to say; never holds an IC, phone or account number, only the buyer's first name. */
  say: string | null
  /** Higher comes first. Whole tiers of 100 per rule, so a rule always outranks the one below it. */
  urgency: number
  valueRm: number
}

/** What the summary does not hold: loan offers with their accept-by day, and the banker's name per bank. */
export interface NextActionFacts {
  /** The accept-by day of the loan offer on the table; the offer rule needs it. */
  offerAcceptBy?: IsoDate | null
  /** The bank that made that offer, named in the sentence when known. */
  offerBank?: string | null
  /** The banker's name per bank, named in the bank row when known. */
  bankers?: Record<string, string>
}

/** A bank that has not decided for this many working days is silent (the existing bank stall rule). */
const SILENT_WORK_DAYS = 9
/** An offer ending within this many days is expiring. */
const OFFER_DAYS = 7
const HIGH_VALUE_RM = 500_000

const DAY = 86_400_000
const dayNumber = (d: IsoDate) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY)
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function niceDay(d: IsoDate): string {
  const t = new Date(`${d}T00:00:00Z`)
  return `${WEEKDAYS[t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`
}
export const listOf = (items: string[]) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
const cap = (n: number, max = 99) => Math.max(0, Math.min(n, max))

const TITLES = /^(?:encik|puan|cik|mr|mrs|ms|dr|dato'?\s+se?ri|datuk(?:\s+se?ri)?|dato'?|datin|tan sri)\.?(?:\s+|$)/i
const CONNECTOR = '(?:bin|binti|a\\/l|a\\/p|s\\/o|d\\/o|b\\.|bt\\.?)'
const PATRONYM = new RegExp(` ${CONNECTOR}(?= |$)`, 'i')
const ONLY_CONNECTOR = new RegExp(`^${CONNECTOR}$`, 'i')

/** How to address a buyer: a leading title and a "bin", "binti", "a/l", "a/p", "s/o", "d/o", "b." or "bt" tail are dropped; otherwise the full name. */
export function callName(name: string): string {
  let n = name.trim().replace(/\s+/g, ' ')
  for (let t = TITLES.exec(n); t; t = TITLES.exec(n)) n = n.slice(t[0].length)
  const cut = n.search(PATRONYM)
  if (cut > 0) return n.slice(0, cut).trim()
  return ONLY_CONNECTOR.test(n) ? '' : n
}

/** The sentence for a case that needs no action from us: who it waits on, proper nouns as stored. */
function waitingSentence(summary: CaseSummary, holder: string | null, waitingFor: string): string {
  if (holder === 'bank') {
    const banks = summary.applications.filter((a) => a.status === 'submitted').map((a) => a.bank)
    if (banks.length > 0) return `Waiting for ${listOf(banks)} to decide.`
  }
  if (holder === 'solicitor') return 'Waiting for the solicitor to get the SPA signed.'
  return `Waiting for ${waitingFor}.`
}

/** The one action for a case. Same input, same answer. */
export function nextAction(
  summary: CaseSummary,
  booking: Booking,
  today: IsoDate,
  facts: NextActionFacts = {}
): TellAction {
  const name = booking.buyer.name.trim() || 'the buyer'
  const nameCalled = callName(booking.buyer.name)
  const call = nameCalled || 'the buyer'
  const hello = nameCalled ? `Hi ${nameCalled},` : 'Hi,'
  const hasPhone = booking.buyer.phone.trim() !== ''
  const reach = (channel: 'call' | 'whatsapp') => (hasPhone ? channel : null)
  const make = (
    kind: ActionKind,
    channel: TellAction['channel'],
    who: string,
    sentence: string,
    why: string,
    whyKind: ActionWhy,
    say: string | null,
    urgency: number
  ): TellAction => ({
    bookingId: booking.id,
    kind,
    channel,
    who,
    sentence,
    why,
    whyKind,
    say,
    urgency,
    valueRm: booking.priceRm
  })
  const ball = ballInCourt(summary)
  if (ball.holder === null) {
    return make(
      'none',
      null,
      name,
      summary.spaSigned ? 'The SPA is signed.' : 'This booking is closed.',
      'Nothing to do',
      'other',
      null,
      0
    )
  }
  const approved = summary.applications.some((a) => a.status === 'approved')
  // A cash buyer has no loan: nothing said to them mentions one.
  const cash = booking.financing === 'cash' && summary.applications.length === 0

  // 1. A loan offer about to end, before the buyer has taken it.
  if (!approved) {
    const acceptBy = facts.offerAcceptBy ?? null
    const days = acceptBy === null ? -1 : dayNumber(acceptBy) - dayNumber(today)
    if (acceptBy !== null && days >= 0 && days <= OFFER_DAYS) {
      const when = niceDay(acceptBy)
      const bank = facts.offerBank ?? 'loan'
      return make(
        'call',
        reach('call'),
        name,
        `Call ${call}: the ${bank === 'loan' ? 'loan' : `${bank} loan`} offer ends ${when}. Ask if they accept it.`,
        days === 0 ? 'Loan offer ends today' : `Loan offer ends in ${days} ${days === 1 ? 'day' : 'days'}`,
        'offer_expiring',
        `${hello} ${bank === 'loan' ? 'the bank' : bank} approved your loan. The offer ends on ${when}. Do you want to accept it?`,
        600 + (OFFER_DAYS - days)
      )
    }
  }

  // 2. A buyer in doubt.
  if (summary.buyerConcern) {
    return make(
      'call',
      reach('call'),
      name,
      `Call ${call}: a concern is waiting for an answer. Ask what worries them and what would help.`,
      'Buyer is doubting',
      'buyer_doubt',
      `${hello} thank you for telling us about your concern. Can we speak today about what would help?`,
      500 + cap(summary.daysSinceEvidence)
    )
  }

  // 3. Papers missing: what a bank asked for, else the usual papers.
  if (ball.nextMove === 'request_document' && ball.holder === 'buyer') {
    const onFile = new Set((summary.papersOnFile ?? []).map((p) => p.document))
    const missing: DocumentKind[] =
      summary.outstandingDocuments.length > 0
        ? summary.outstandingDocuments
        : requiredPapers(cash).filter((d) => !onFile.has(d))
    if (missing.length > 0) {
      const labels = missing.map((d) => DOCUMENT_LABELS[d])
      const both = missing.length === 2 ? 'both' : missing.length === 1 ? 'it' : 'them'
      return make(
        'documents',
        reach('whatsapp'),
        name,
        `WhatsApp ${call}: the ${listOf(labels)} ${missing.length === 1 ? 'is' : 'are'} missing. Ask them to send ${both} today.`,
        'Papers missing',
        'papers_missing',
        `${hello} please send us your ${listOf(labels.map((l) => (/^(EPF|IC) /.test(l) ? l : l.toLowerCase())))} today so we can move your ${cash ? 'booking' : 'loan'} forward.`,
        400 + cap(summary.daysSinceEvidence)
      )
    }
  }

  // 4. A bank gone quiet.
  const silent = summary.applications
    .filter((a) => a.status === 'submitted' && (a.pendingWorkDays ?? 0) >= SILENT_WORK_DAYS)
    .sort((a, b) => (b.pendingWorkDays ?? 0) - (a.pendingWorkDays ?? 0))[0]
  if (silent && !approved) {
    // The banker by the name a caller uses, as the buyer rules do: a full name with its patronym runs long.
    const banker = callName(facts.bankers?.[silent.bank] ?? '')
    const days = silent.pendingWorkDays ?? SILENT_WORK_DAYS
    const target = banker ? `${banker} at ${silent.bank}` : silent.bank
    return make(
      'bank',
      'call',
      banker || silent.bank,
      `Call ${target}: no answer for ${days} working days on ${call}'s loan. Ask for a decision date.`,
      'Bank is silent',
      'bank_silent',
      `Hi${banker ? ` ${banker.split(/\s+/)[0]}` : ''}, we are still waiting on ${call}'s loan. Could you give us a decision date?`,
      300 + cap(days)
    )
  }

  // 5. An approved loan whose SPA signing is not set.
  if (ball.nextMove === 'schedule_spa') {
    return make(
      'signing',
      reach('whatsapp'),
      name,
      `WhatsApp ${call}: the SPA signing date is not set. Offer two dates.`,
      'SPA signing not set',
      'signing_not_set',
      `${hello} your ${cash ? 'booking is ready for SPA signing' : 'loan is approved'}. Could you sign the SPA on one of two dates? Please tell us which suits you.`,
      200 + cap(summary.daysSinceLoIssued ?? 0)
    )
  }

  // 6. Cases that still need a person at the desk: the unit's value orders them.
  const high = booking.priceRm >= HIGH_VALUE_RM
  const why = high ? `High-value unit, RM ${booking.priceRm.toLocaleString('en-US')}` : 'Needs a decision'
  const whyKind: ActionWhy = high ? 'value' : 'other'
  if (ball.nextMove === 'review_financing' || ball.nextMove === 'review_release') {
    return make(
      'decide',
      null,
      booking.loanOwner,
      ball.nextMove === 'review_release'
        ? `Decide whether to release the unit for ${call}.`
        : `Review the financing for ${call}.`,
      why,
      whyKind,
      null,
      100
    )
  }
  if (ball.nextMove === 'send_documents') {
    const byBank = new Map<string, string[]>()
    for (const p of summary.papersToSend ?? [])
      byBank.set(p.bank, [...(byBank.get(p.bank) ?? []), DOCUMENT_LABELS[p.document]])
    const what = byBank.size
      ? listOf([...byBank].map(([bank, docs]) => `${listOf([...new Set(docs)])} to ${bank}`))
      : 'papers to a bank'
    return make('documents', null, booking.loanOwner, `Send ${call}'s ${what}.`, why, whyKind, null, 100)
  }
  return make(
    'none',
    null,
    name,
    waitingSentence(summary, ball.holder, ball.waitingFor),
    'Nothing to do',
    'other',
    null,
    0
  )
}

/** Urgency first, then the unit's value, then the booking id, so the order never moves between loads. */
export function rankQueue(actions: TellAction[]): TellAction[] {
  return [...actions].sort(
    (a, b) =>
      b.urgency - a.urgency ||
      b.valueRm - a.valueRm ||
      (a.bookingId < b.bookingId ? -1 : a.bookingId > b.bookingId ? 1 : 0)
  )
}

/**
 * Whether a case belongs in today's queue: it has someone to act on it, and no open task (a snooze or a
 * follow-up) puts it off to a later day. It comes back on that task's due day.
 */
export function inQueue(summary: CaseSummary, tasks: Task[], today: IsoDate): boolean {
  if (ballInCourt(summary).holder === null) return false
  return !tasks.some((t) => t.bookingId === summary.bookingId && t.status === 'open' && t.dueOn > today)
}

/**
 * The offer a page should act on: offers that ended before today are ignored, the earliest accept-by day comes
 * first, an offer with no date comes last but is never dropped, and a tie goes to the bank name. `null` when none is open.
 */
export function pickOffer(
  offers: { bank: string; acceptBy: IsoDate | null }[],
  today: IsoDate
): { bank: string; acceptBy: IsoDate | null } | null {
  const open = offers.filter((o) => o.acceptBy === null || o.acceptBy >= today)
  const rank = (o: { acceptBy: IsoDate | null }) => o.acceptBy ?? '9999-12-31'
  const [first] = [...open].sort((a, b) =>
    rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : a.bank < b.bank ? -1 : a.bank > b.bank ? 1 : 0
  )
  return first ? { bank: first.bank, acceptBy: first.acceptBy } : null
}
