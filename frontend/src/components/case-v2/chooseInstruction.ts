import { callName, type Booking, type CaseSummary, type NextAction } from '@mortar/core'
import { documentStepLabel } from '@/components/chase/chase'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import type { NextStep } from '@/components/case/nextStep'

const listOf = (items: string[]) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/** The documents still missing, by name ("the Payslip and EPF Statement"), or null when none are listed. */
function missingNames(summary: CaseSummary): string | null {
  const docs = [...new Set(summary.outstandingDocuments)]
  return docs.length ? `the ${listOf(docs.map((d) => DOCUMENT_LABELS[d]))}` : null
}

/** What to send to which bank ("Payslip to Sri Muda Bank"), or null when no bank is waiting on a document on file. */
function toSendNames(summary: CaseSummary): string | null {
  const byBank = new Map<string, string[]>()
  for (const p of summary.papersToSend ?? [])
    byBank.set(p.bank, [...(byBank.get(p.bank) ?? []), DOCUMENT_LABELS[p.document]])
  return byBank.size ? listOf([...byBank].map(([bank, docs]) => `${listOf([...new Set(docs)])} to ${bank}`)) : null
}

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
  const name = callName(booking.buyer.name) || 'the buyer'
  const bank = summary.applications.find((a) => a.status === 'submitted' || a.status === 'documents_pending')?.bank
  const label = documentStepLabel(step.label, step.document)
  const sentence =
    step.action === 'call_buyer'
      ? `Call ${name}.`
      : step.action === 'chase_banker'
        ? `Chase ${bank ?? 'the bank'} for a decision on ${name}'s loan.`
        : step.action === 'request_document'
          ? `Ask ${name} for ${missingNames(summary) ?? 'the documents the bank asked for'}.`
          : step.action === 'send_documents'
            ? `Send ${name}'s ${toSendNames(summary) ?? 'documents to a bank'}.`
            : `${label} for ${name}.`
  return {
    // A send-papers move is a documents instruction, so it gets the same Send Papers To Banks button as the rule's.
    kind: step.action === 'send_documents' ? 'documents' : 'ai',
    channel,
    sentence,
    why: `Mortar AI is ${Math.round(confidence * 100)}% sure of this`,
    whyKind: 'ai',
    say: null
  }
}

/**
 * The one instruction the case page shows, and whether it is Mortar AI's. The card and the update panel both
 * read it, so the panel's "Now" line is the sentence the person sees, never the rule's losing one.
 */
export function instructionFor<R extends { kind: string; whyKind: string; sentence: string }>(
  rule: R | null,
  alternative: NextStep | undefined,
  confidence: number | undefined,
  booking: Booking,
  summary: CaseSummary
) {
  const aiWins =
    rule !== null &&
    alternative !== undefined &&
    confidence !== undefined &&
    chooseInstruction(rule, { action: alternative.action, confidence }) === 'ai'
  const channel = booking.buyer.phone.trim() !== '' && alternative?.action === 'call_buyer' ? 'call' : null
  const todo = aiWins && alternative ? aiInstruction(alternative, confidence ?? 0, booking, summary, channel) : rule
  return { todo, aiWins }
}
