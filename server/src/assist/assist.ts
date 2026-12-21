/** What the assist routes answer, from a booking and the AI (or the rules). Reads only; nothing is written. */
import { callName, isClosed, nextAction } from '@mortar/core'
import type { Booking, CaseSummary, IsoDate, NextActionFacts } from '@mortar/core'
import type { AiSettings } from '../assistant/model'
import type { KnownValue } from '../documents/mask'
import { askSay, askUpdateAssist } from './ai'
import { followUpFor, nextSentence, ruleKind, type FollowUp } from './rules'

export interface UpdateAssistAnswer {
  rewrite: string | null
  followUp: FollowUp | null
  nextSentence: string | null
  source: 'ai' | 'rules'
}

/** The buyer's own values, so the mask finds them even where no label or title gives them away. */
/** Titles and name connectors stay readable; every other word of a name is masked on its own too. */
const NAME_SKIP =
  /^(?:dr|mr|mrs|ms|miss|encik|en|puan|pn|cik|dato'?|datuk|datin|tuan|haji|hajjah|bin|binti|bte|bt|b\.|a\/l|a\/p|s\/o|d\/o)\.?$/i

/** The buyer's own values, so the mask finds them even where no label or title gives them away. */
/** `extra` holds the eSPA details saved on the booking (`espaKnownValues`), loaded by the caller. */
export const knownFor = (booking: Booking, extra: KnownValue[] = []): KnownValue[] => {
  const full = booking.buyer.name.trim()
  const words = full.split(/\s+/).filter((w) => w.length >= 2 && !NAME_SKIP.test(w))
  const names = [...new Set([full, callName(full), ...words].filter(Boolean))]
  return [
    ...names.map((value) => ({ kind: 'name' as const, value })),
    { kind: 'ic', value: booking.buyer.ic },
    { kind: 'phone', value: booking.buyer.phone },
    ...extra
  ]
}

export async function updateAssist(i: {
  note: string
  booking: Booking
  summary: CaseSummary
  today: IsoDate
  assistant: AiSettings | undefined
  /** The booking's saved eSPA details as known values, so the mask finds them in the note. */
  extraKnown?: KnownValue[]
}): Promise<UpdateAssistAnswer> {
  // A signed or closed case has nothing left to follow up: the note is still tidied, no follow-up is proposed.
  const finished = i.summary.spaSigned || isClosed(i.summary)
  const ai = await askUpdateAssist(i.assistant, i.note, knownFor(i.booking, i.extraKnown))
  if (ai) {
    const followUp = ai.kind === 'none' || finished ? null : followUpFor(ai.kind, ai.days, i.booking, i.today)
    return { rewrite: ai.rewrite, followUp, nextSentence: followUp ? nextSentence(followUp) : null, source: 'ai' }
  }
  const rule = finished ? null : ruleKind(i.note, i.today)
  const followUp = rule
    ? followUpFor(rule.kind, rule.days, i.booking, i.today, { on: rule.on, reason: rule.reason })
    : null
  return { rewrite: null, followUp, nextSentence: followUp ? nextSentence(followUp) : null, source: 'rules' }
}

/** The rule's say line when the next action is for the buyer (a call, a message, papers or the signing step), else null. */
export function ruleSayForBuyer(i: {
  booking: Booking
  summary: CaseSummary
  today: IsoDate
  facts: NextActionFacts
}): string | null {
  const action = nextAction(i.summary, i.booking, i.today, i.facts)
  return action.say && ['call', 'whatsapp', 'documents', 'signing'].includes(action.kind) ? action.say : null
}

export interface SayAnswer {
  say: string | null
  source: 'ai' | 'rules'
}

/**
 * The line to say for this case: the rule's own wording at once, reworded by the AI when it is on and answers in the schema.
 * Only the masked rule line goes out; a failure of any kind leaves the rule line. `null` when the case has nothing to say.
 */
export async function say(i: {
  booking: Booking
  summary: CaseSummary
  today: IsoDate
  facts: NextActionFacts
  assistant: AiSettings | undefined
  extraKnown?: KnownValue[]
}): Promise<SayAnswer> {
  const line = nextAction(i.summary, i.booking, i.today, i.facts).say
  if (!line) return { say: null, source: 'rules' }
  // The line holds only the name the buyer is called by, so the mask is told that name and puts it back as it was.
  const first = callName(i.booking.buyer.name)
  // A line to a banker names the banker by first name: masked too, so no person's name leaves, and put back locally.
  const bankers = Object.values(i.facts.bankers ?? {})
    .map((b) => b.trim().split(/\s+/)[0] ?? '')
    .filter(Boolean)
  const known: KnownValue[] = [
    { kind: 'name', value: first },
    ...bankers.map((value) => ({ kind: 'name' as const, value })),
    ...knownFor(i.booking, i.extraKnown).filter((k) => k.kind !== 'name'),
    ...(i.extraKnown ?? []).filter((k) => k.kind === 'name')
  ]
  const worded = await askSay(i.assistant, line, known)
  return worded ? { say: worded, source: 'ai' } : { say: line, source: 'rules' }
}
