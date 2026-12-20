import { DOCUMENT_LABELS } from '../sim/cases'
import { USUAL_PAPERS } from '../usualPapers'
import type { CaseEvent, DocumentKind, IsoDate, Persona } from '../types'
import { earliestReminderDay, workingDaysBetween } from './reminderDay'
import { formatSen, latestOption, optionConfirmed, optionLimitSen, overOptionLimit } from './option'
import { espaMissing } from './spaChecks'
import type { FlowAction, FlowCard, FlowCardId, FlowInput, FlowOffer, FlowRecord, FlowStep, Signer } from './types'

/** Papers a booking needs before the banks: a cash buyer needs only the IC copy. */
export function requiredPapers(cash: boolean): DocumentKind[] {
  return cash ? ['ic_copy'] : [...USUAL_PAPERS]
}

/** A bank that has not decided for this many working days is slow (the existing bank stall rule). */
const SLOW_WORK_DAYS = 9

type Of<K extends FlowRecord['kind']> = Extract<FlowRecord, { kind: K }>

/** Latest by createdAt; a tie goes to the later record in the array. */
function latest<T extends { createdAt: string }>(rows: T[]): T | undefined {
  return rows.reduce<T | undefined>((a, r) => (a === undefined || r.createdAt >= a.createdAt ? r : a), undefined)
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function niceDate(d: IsoDate): string {
  const [y, m, day] = d.split('-')
  return `${Number(day)} ${MONTHS[Number(m) - 1] ?? m} ${y}`
}
const rm = (n: number) => `RM ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
function listOf(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'The buyer'

function card(
  id: FlowCardId,
  step: FlowStep,
  sentence: string,
  button: { label: string; action: FlowAction } | null,
  extra: Partial<
    Pick<FlowCard, 'missing' | 'askWho' | 'offerIds' | 'waitingFor' | 'note' | 'missingDetails' | 'signers'>
  > = {}
): FlowCard {
  return { id, step, sentence, button, missing: [], askWho: null, offerIds: [], waitingFor: null, ...extra }
}

/** The one card a booking shows. Pure and total: any unreadable combination is the safe `check_case` card. */
export function nextCard(input: FlowInput): FlowCard {
  try {
    return decide(input) ?? checkCase()
  } catch {
    return checkCase()
  }
}

const checkCase = () => card('check_case', 'papers', 'Check the case. Mortar cannot tell what comes next.', null)

function decide(input: FlowInput): FlowCard | null {
  const { booking, summary, events, records, papersOnFile, today } = input
  if (!booking || !summary || summary.bookingId !== booking.id) return null
  const first = firstName(booking.buyer.name)

  if (summary.spaSigned) return card('signed', 'signed', 'The eSPA is signed. Nothing more to do.', null)
  if (summary.buyerWithdrew || summary.stage === 'cancelled' || summary.stage === 'lapsed') {
    return card('closed', 'papers', 'This booking is closed.', null)
  }
  if (events.some((e) => e.kind === 'spa_signed' && e.status === 'provisional')) {
    const { keyedDate } = keyedInfo(events, summary.daysSinceSpaSet, today)
    const signers = signerStates(records, keyedDate, today)
    if (signers === null) return null
    return card(
      'signed_check',
      'signed',
      'Check the eSPA and confirm.',
      { label: 'Confirm Signed eSPA', action: 'confirm_signed' },
      { signers }
    )
  }

  const opt = latestOption(records)
  if (opt && !optionConfirmed(records)) {
    if (opt.paidSen === null) {
      return card('option_needs_amount', 'option', 'Mortar could not read the amount on the slip. Enter it by hand.', {
        label: 'Enter Amount By Hand',
        action: 'record_option'
      })
    }
    if (overOptionLimit(opt.paidSen, booking.priceRm)) {
      return card('option_over_limit', 'option', 'This is over the 5% limit. Check before accepting.', null)
    }
    return card(
      'option_waiting',
      'option',
      `${first} paid ${formatSen(opt.paidSen)} of the ${formatSen(optionLimitSen(booking.priceRm))} deposit.`,
      { label: 'Confirm Deposit Received', action: 'confirm_deposit' }
    )
  }

  const apps = summary.applications
  const approved = apps.some((a) => a.status === 'approved')
  const cash = booking.financing === 'cash' && apps.length === 0

  if (apps.length === 0) {
    const missing = requiredPapers(cash).filter((d) => !papersOnFile.includes(d))
    if (missing.length > 0) {
      const n = missing.length
      return card(
        'papers_missing',
        'papers',
        `${n} ${n === 1 ? 'paper is' : 'papers are'} missing: ${missing.map((d) => DOCUMENT_LABELS[d]).join(', ')}. Ask ${first}, then drop ${n === 1 ? 'it' : 'them'} here.`,
        { label: 'Choose Files', action: 'drop_papers' },
        { missing: missing.map((document) => ({ document, label: DOCUMENT_LABELS[document] })), askWho: first }
      )
    }
  }
  if (approved || cash) return spaPart(input)

  if (apps.length === 0) {
    const drafts = records.filter((r): r is Of<'bank_draft'> => r.kind === 'bank_draft')
    if (drafts.length === 0) {
      return card('ready_to_submit', 'banks', 'All papers are in. Submit to the banks?', {
        label: 'Submit To Banks',
        action: 'review_drafts'
      })
    }
    const n = new Set(drafts.map((d) => d.bank.toLowerCase())).size
    return card(
      'drafts_saved',
      'banks',
      `${n} ${n === 1 ? 'draft is' : 'drafts are'} saved. Press Send in your mail app, then mark ${n === 1 ? 'it' : 'them'} sent.`,
      {
        label: 'Mark As Sent',
        action: 'mark_sent'
      }
    )
  }

  if (
    apps.some((a) => a.status === 'rejected') &&
    apps.every((a) => a.status === 'rejected' || a.status === 'withdrawn')
  ) {
    return card('all_rejected', 'offer', 'Every bank said no. Review the financing.', {
      label: 'Review Financing',
      action: 'review_financing'
    })
  }

  const wantsMore = (summary.papersToSend ?? [])
    .map((p) => p.bank)
    .concat(apps.filter((a) => (a.outstandingDocuments ?? []).length > 0).map((a) => a.bank))
  if (wantsMore.length > 0) {
    return card('bank_wants_more', 'banks', `${listOf([...new Set(wantsMore)])} wants more papers. Send them.`, {
      label: 'Choose Files',
      action: 'send_more_papers'
    })
  }

  // The latest offer per bank, in the order the banks first sent one.
  const byBank = new Map<string, FlowOffer & { createdAt: string }>()
  for (const r of records) {
    if (r.kind !== 'offer') continue
    const key = r.offer.bank.trim().toLowerCase()
    const prev = byBank.get(key)
    if (!prev || r.createdAt >= prev.createdAt) byBank.set(key, { ...r.offer, createdAt: r.createdAt })
  }
  const offers = [...byBank.values()]
  const offerIds = offers.map((o) => o.id)

  if (offers.length === 0) {
    if (summary.buyerConcern || summary.valuationShortfall) {
      return card('check_case', 'banks', 'Something needs a closer look. Open the full case.', {
        label: 'Open The Case',
        action: 'open_case'
      })
    }
    const slow = apps.find((a) => a.status === 'submitted' && (a.pendingWorkDays ?? 0) >= SLOW_WORK_DAYS)
    if (slow) {
      return card('bank_slow', 'banks', `${slow.bank} has not answered yet. Call the banker.`, {
        label: 'Call The Banker',
        action: 'call_banker'
      })
    }
    const banks = apps
      .filter((a) => a.status !== 'rejected' && a.status !== 'withdrawn' && a.status !== 'approved')
      .map((a) => a.bank)
    if (banks.length === 0) return checkCase()
    return card('waiting_for_banks', 'banks', `Waiting for ${listOf(banks)} to answer.`, null)
  }

  if (offers.some((o) => o.bank.trim() === '')) {
    return card(
      'offer_unclear',
      'offer',
      'A bank wrote back but Mortar cannot tell which bank. Pick the bank.',
      {
        label: 'Pick The Bank',
        action: 'edit_offer' as unknown as FlowAction
      },
      { offerIds }
    )
  }

  const decisions = records.filter((r): r is Of<'offer_decision'> => r.kind === 'offer_decision')
  const d = latest(decisions)
  const offerReady = (): FlowCard => {
    const o = offers[0]!
    const terms =
      offers.length > 1
        ? `${offers.length} offers are in.`
        : o.amountRm !== null && o.ratePct !== null
          ? `${o.bank} offers ${rm(o.amountRm)} at ${o.ratePct}%.`
          : `${o.bank} sent an offer.`
    return card(
      'offer_ready',
      'offer',
      `${terms} What does ${first} say?`,
      { label: `${first} Says Yes`, action: 'decide_offer' },
      { offerIds }
    )
  }
  if (!d || d.choice === 'keep_trying' || d.choice === 'says_yes') return offerReady()
  if (d.choice === 'says_no' || d.choice === 'release') {
    return input.persona === 'manager'
      ? card(
          'says_no_manager',
          'client_yes',
          d.choice === 'release'
            ? 'Close the case to release the unit.'
            : `${first} does not want this loan. Release the unit or keep trying.`,
          { label: 'Release Or Keep Trying', action: 'release_or_keep' },
          { offerIds }
        )
      : card('says_no_waiting', 'client_yes', 'Waiting for the Manager to decide about the unit.', null, {
          offerIds,
          waitingFor: 'manager' satisfies Persona
        })
  }

  if (d.choice === 'better_rate') {
    const target = records.find((r) => r.kind === 'offer' && r.offer.id === d.offerId)
    const bank = target && target.kind === 'offer' ? target.offer.bank : null
    const newer =
      bank !== null &&
      records.some(
        (r) => r.kind === 'offer' && r.offer.bank.toLowerCase() === bank.toLowerCase() && r.createdAt > d.createdAt
      )
    if (newer) return offerReady()
    return card(
      'better_rate_waiting',
      'offer',
      `Waiting for ${bank ?? 'the bank'} to answer about the rate.`,
      { label: `${first} Says Yes`, action: 'decide_offer' },
      { offerIds }
    )
  }

  // wait / still_wait; any other choice is not one this card knows
  if (d.choice !== 'wait' && d.choice !== 'still_wait') return null
  const answered = apps.every(
    (a) => a.status === 'rejected' || a.status === 'withdrawn' || byBank.has(a.bank.trim().toLowerCase())
  )
  if (answered)
    return card(
      'all_answered',
      'offer',
      `Every bank has answered. Which offer does ${first} choose?`,
      { label: `${first} Says Yes`, action: 'pick_bank' },
      { offerIds }
    )
  let day: IsoDate | null
  if (d.until) day = d.until
  else if (d.choice === 'still_wait') day = null
  else {
    day = earliestReminderDay(offers, d.createdAt.slice(0, 10) as IsoDate)
  }
  if (day === null)
    return card(
      'pick_wait_date',
      'offer',
      'Pick a day to ask again about the offers.',
      { label: 'Pick A Date', action: 'pick_wait_date' },
      { offerIds }
    )
  if (today < day)
    return card(
      'waiting_for_all_offers',
      'offer',
      `Waiting for all offers. Mortar asks again on ${niceDate(day)}.`,
      null,
      { offerIds }
    )
  return card(
    'wait_ask_again',
    'offer',
    `Ask ${first} whether to take this offer or keep waiting.`,
    { label: `${first} Says Yes`, action: 'decide_offer' },
    { offerIds }
  )
}

const SIGNERS: readonly Signer[] = ['buyer', 'buyer_witness', 'developer']
const isSigner = (who: unknown): who is Signer =>
  typeof who === 'string' && (SIGNERS as readonly string[]).includes(who)
const MYT_OFFSET_MS = 8 * 3_600_000

function malaysiaDate(occurredAt: string): IsoDate | null {
  const ms = new Date(occurredAt).getTime()
  if (Number.isNaN(ms)) return null
  return new Date(ms + MYT_OFFSET_MS).toISOString().slice(0, 10)
}

function subtractDays(date: IsoDate, days: number): IsoDate | null {
  const ms = Date.parse(`${date}T00:00:00Z`)
  if (Number.isNaN(ms) || !Number.isFinite(days)) return null
  return new Date(ms - days * 86_400_000).toISOString().slice(0, 10)
}

function keyedInfo(
  events: CaseEvent[],
  daysSinceSpaSet: number | null,
  today: IsoDate
): { keyed: boolean; keyedDate: IsoDate | null } {
  // shortcut: the kind keeps its old name; rename it with a migration only if a second meaning ever appears
  const event = events.reduce<CaseEvent | undefined>(
    (a, e) =>
      e.kind === 'spa_appointment_set' &&
      e.status === 'confirmed' &&
      (a === undefined || Date.parse(e.occurredAt) >= Date.parse(a.occurredAt))
        ? e
        : a,
    undefined
  )
  const keyed = event !== undefined || daysSinceSpaSet !== null
  if (!keyed) return { keyed: false, keyedDate: null }
  const fromEvent = event ? malaysiaDate(event.occurredAt) : null
  const keyedDate = fromEvent ?? (daysSinceSpaSet !== null ? subtractDays(today, daysSinceSpaSet) : null)
  return { keyed: true, keyedDate }
}

type SignerRow = NonNullable<FlowCard['signers']>[number]
type SignerRecord = Of<'signer_signed'> | Of<'signer_unticked'>

function signerStates(records: FlowRecord[], keyedDate: IsoDate | null, today: IsoDate): SignerRow[] | null {
  const signerRecs = records.filter(
    (r): r is SignerRecord => r.kind === 'signer_signed' || r.kind === 'signer_unticked'
  )
  if (signerRecs.some((r) => !isSigner(r.who))) return null
  const nudgeUnsigned = keyedDate !== null && workingDaysBetween(keyedDate, today) >= 3
  return SIGNERS.map((who) => {
    const last = latest(signerRecs.filter((r) => r.who === who))
    if (last?.kind === 'signer_signed') {
      return { who, signedOn: last.on, tickedAt: last.createdAt, nudge: false }
    }
    return { who, signedOn: null, tickedAt: null, nudge: nudgeUnsigned }
  })
}

function signerName(who: Signer, first: string): string {
  if (who === 'buyer') return first
  return who === 'buyer_witness' ? "the buyer's witness" : 'the developer'
}

/** The SPA part: an approved loan, or a cash buyer with the IC copy on file. */
function spaPart(input: FlowInput): FlowCard | null {
  const { booking, events, records, summary, today, persona } = input
  const first = firstName(booking.buyer.name)
  const { keyed, keyedDate } = keyedInfo(events, summary.daysSinceSpaSet, today)
  const signers = signerStates(records, keyedDate, today)
  if (signers === null) return null

  if (keyed) {
    if (!records.some((r) => r.kind === 'buyer_ready')) {
      return card('buyer_not_ready', 'buyer_ready', `${first} has to set up iDsaya before signing.`, {
        label: `${first} Has Set It Up`,
        action: 'buyer_ready'
      })
    }
    const unsigned = signers.filter((s) => s.signedOn === null)
    if (unsigned.length > 0) {
      const names = unsigned.map((s) => signerName(s.who, first))
      return card('signing_waiting', 'signing', `Waiting for ${listOf(names)} to sign in HIMS.`, null, { signers })
    }
    return card(
      'signed_check',
      'signed',
      'Everyone has signed. Drop the signed eSPA here.',
      { label: 'Choose Files', action: 'drop_signed_spa' },
      { signers }
    )
  }

  const review = latest(records.filter((r): r is Of<'spa_draft_review'> => r.kind === 'spa_draft_review'))
  const verdict = review?.verdict
  if (verdict !== undefined && !['approved', 'sent_back', 'resent'].includes(verdict)) return null
  if (verdict === 'sent_back') {
    return card(
      'sent_back',
      'spa_draft',
      'Legal sent the eSPA details back. Fix them and send them again.',
      {
        label: 'Resend To Legal',
        action: 'resend_to_legal'
      },
      review?.note ? { note: review.note } : {}
    )
  }
  if (verdict === 'approved') {
    return card('key_into_hims', 'spa_draft', 'Legal checked the eSPA details. Key them into HIMS.', {
      label: 'Keyed Into HIMS',
      action: 'key_into_hims'
    })
  }
  const missingDetails = espaMissing(records)
  if (missingDetails.length > 0) {
    return card(
      'espa_details_missing',
      'spa_draft',
      `${missingDetails.length} eSPA ${missingDetails.length === 1 ? 'detail is' : 'details are'} missing. Ask ${first}, then save them.`,
      { label: 'Save eSPA Details', action: 'save_espa_details' },
      { askWho: first, missingDetails }
    )
  }
  return persona === 'legal-admin' || persona === 'manager'
    ? card('spa_review', 'spa_draft', 'The eSPA details are ready. Check them or send them back.', {
        label: 'Approve eSPA Details',
        action: 'review_spa'
      })
    : card('spa_with_legal', 'spa_draft', 'The eSPA details are with Legal.', null, { waitingFor: 'legal-admin' })
}
