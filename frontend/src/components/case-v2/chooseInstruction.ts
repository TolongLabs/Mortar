import type { Booking, CaseSummary, NextAction } from '@mortar/core'
import { documentStepLabel } from '@/components/chase/chase'
import type { NextStep } from '@/components/case/nextStep'

/**
 * Which instruction the case page shows: "the one with more confidence wins" (user, 17 Dec).
 *
 * The rule's confidence comes from its reason, by this table:
 *   offer_expiring, buyer_doubt, papers_missing  high    0.9  (a confirmed fact)
 *   bank_silent, signing_not_set                 medium  0.6
 *   value, other, or no action                   low     0.3
 * The AI's confidence is the one its answer already holds (`action.confidence`, 0 to 1).
 *
 * The AI wins only when it names a different move than the rule and is strictly more confident.
 * The same move, no AI answer, or a tie keeps the rule's. The one that loses is not shown.
 */
export type RuleWhy =
  'offer_expiring' | 'buyer_doubt' | 'papers_missing' | 'bank_silent' | 'signing_not_set' | 'value' | 'other'

const RULE_CONFIDENCE: Record<RuleWhy, number> = {
  offer_expiring: 0.9,
  buyer_doubt: 0.9,
  papers_missing: 0.9,
  bank_silent: 0.6,
  signing_not_set: 0.6,
  value: 0.3,
  other: 0.3
}

export const ruleConfidence = (whyKind: RuleWhy | string, kind: string): number =>
  kind === 'none' ? 0.3 : (RULE_CONFIDENCE[whyKind as RuleWhy] ?? 0.3)

/** The moves each kind of rule action covers, in the task vocabulary the AI answers in. */
const MOVES: Record<string, NextAction[]> = {
  call: ['call_buyer'],
  whatsapp: ['call_buyer'],
  documents: ['request_document', 'send_documents'],
  bank: ['chase_banker', 'submit_another_bank'],
  signing: ['schedule_spa', 'escalate_legal'],
  decide: ['review_financing', 'review_release'],
  none: ['wait']
}

export const sameMove = (kind: string, move: NextAction): boolean => (MOVES[kind] ?? []).includes(move)

export function chooseInstruction(
  rule: { kind: string; whyKind: RuleWhy | string },
  ai: { action: NextAction; confidence: number } | undefined
): 'rule' | 'ai' {
  if (!ai || sameMove(rule.kind, ai.action)) return 'rule'
  return ai.confidence > ruleConfidence(rule.whyKind, rule.kind) ? 'ai' : 'rule'
}

/**
 * The AI's move as one instruction like the rule's: who it is for, what to do and why, in the buyer's own name.
 * Mortar AI gives a move and how sure it is, nothing more, so the reason says exactly that and no wording is made up.
 */
export function aiInstruction(
  step: NextStep,
  confidence: number,
  booking: Booking,
  summary: CaseSummary,
  channel: 'call' | 'whatsapp' | null
) {
  const name = booking.buyer.name.trim() || 'the buyer'
  const bank = summary.applications.find((a) => a.status === 'submitted' || a.status === 'documents_pending')?.bank
  const label = documentStepLabel(step.label, step.document)
  const sentence =
    step.action === 'call_buyer'
      ? `Call ${name}.`
      : step.action === 'chase_banker'
        ? `Chase ${bank ?? 'the bank'} for a decision on ${name}'s loan.`
        : step.action === 'request_document'
          ? `Ask ${name} for the missing papers.`
          : step.action === 'send_documents'
            ? `Send ${name}'s papers to a bank.`
            : `${label} for ${name}.`
  return {
    kind: 'ai',
    channel,
    sentence,
    why: `Mortar AI is ${Math.round(confidence * 100)}% sure of this`,
    whyKind: 'ai',
    say: null
  }
}
