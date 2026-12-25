import type { FlowCardId } from '@mortar/core'

/** Cards with nothing to do in them: the plain instruction, when there is one, says more. */
const PASSIVE: ReadonlySet<FlowCardId> = new Set(['waiting_for_banks', 'bank_slow', 'check_case', 'all_rejected'])

/** Cards a buyer's concern may take the place of. Any other card holds a decision that must stay within reach. */
const YIELDS: ReadonlySet<FlowCardId> = new Set([...PASSIVE, 'papers_missing'])

/** Cards where the buyer's answer to an offer is recorded. Says Yes also settles a reading of that same approval. */
const OFFERS: ReadonlySet<FlowCardId> = new Set([
  'offer_ready',
  'offer_unclear',
  'all_answered',
  'better_rate_waiting',
  'wait_ask_again',
  'pick_wait_date',
  'waiting_for_all_offers',
  'says_no_manager',
  'says_no_waiting'
])

/** What waits for a check: a reading that a bank approved the loan, anything else, or nothing. */
export type Waiting = 'approval' | 'other' | null

export type StepSource = 'check' | 'tell' | 'flow'

/**
 * Which of the three sources fills Do This Now, so a booking never says two things at once: a reading or paper that
 * waits for a person, then a buyer's concern, then the flow's own card, with the plain instruction in place of a flow
 * card that only waits.
 */
export function pickStep({
  waiting,
  card,
  concern,
  todo
}: {
  /** A reading or an uploaded paper waits for this person's check. */
  waiting: Waiting
  card: FlowCardId
  /** The buyer raised a concern nobody has settled. */
  concern: boolean
  todo: { kind: string } | null
}): StepSource {
  if (waiting === 'other' || (waiting === 'approval' && !OFFERS.has(card))) return 'check'
  const acts = todo !== null && todo.kind !== 'none'
  return acts && (PASSIVE.has(card) || (concern && YIELDS.has(card))) ? 'tell' : 'flow'
}
