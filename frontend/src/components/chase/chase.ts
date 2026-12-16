/**
 * Chase-queue presentation helpers: labels for Jev's next actions, the due
 * date an urgency score implies, and the staff name an owner role resolves to
 * for a booking. Kept component-free so cards and tests share them.
 */
import type { LucideIcon } from 'lucide-react'
import {
  Calculator,
  CalendarCheck,
  Clock,
  Eye,
  FileSignature,
  FileText,
  FileWarning,
  Landmark,
  Phone,
  Scale,
  Send,
  UserRound
} from 'lucide-react'
import type { Booking, DocumentKind, NextAction, NextActionSuggestion, OwnerRole } from '@mortar/core'
import { profileForPersona } from '@mortar/core'
import { OWNER_ROLE_LABELS } from '@/components/case'

/**
 * What each next action is called on screen: a verb a person says at work.
 * "Call The Banker", not "Chase Banker". The user acts on the thing, the
 * record type is ours (DESIGN.md Plain Language).
 *
 * `request_document` reads "Ask For The Missing Document" rather than "Ask For
 * The Document": what a person asks for is a document that is missing, and the
 * `documentStepLabel` helper below names the one when the case names it.
 */
export const NEXT_ACTION_LABELS: Record<NextAction, string> = {
  request_document: 'Ask For The Missing Document',
  send_documents: 'Send The Papers To The Bank',
  chase_banker: 'Call The Banker',
  submit_another_bank: 'Submit To Another Bank',
  review_financing: 'Hold A Financing Review',
  call_buyer: 'Call The Buyer',
  schedule_spa: 'Book The SPA Signing',
  escalate_legal: 'Follow Up On SPA Signing',
  review_release: 'Decide Whether To Release The Unit',
  wait: 'Wait For The Bank'
}

export const DOCUMENT_LABELS: Record<DocumentKind, string> = {
  payslip: 'Payslip',
  epf_statement: 'EPF Statement',
  bank_statement: 'Bank Statement',
  ic_copy: 'IC Copy',
  employment_letter: 'Employment Letter',
  tax_form: 'Tax Form'
}

/**
 * A request-document step as a person says it, in one place: "Ask For
 * Payslip" once the case names the document, and "Ask For The Missing Document"
 * while it does not. A step is a sentence, so the label itself carries the
 * document rather than a "· Payslip" tail bolted on after it.
 *
 * Every other step passes through untouched, so a caller can hand it any
 * step's label without checking which one it is.
 */
export function documentStepLabel(label: string, document?: DocumentKind): string {
  if (document && label === NEXT_ACTION_LABELS.request_document) return `Ask For ${DOCUMENT_LABELS[document]}`
  return label
}

/** Urgency pill copy: Jev's 0–2 score, or staleness when no suggestion exists. */
export type Urgency = { label: string; tone: 'danger' | 'warning' | 'neutral'; score: number }

export function urgencyFor(suggestion: NextActionSuggestion | undefined, daysSinceEvidence: number): Urgency {
  if (suggestion) {
    const score = Math.min(2, Math.max(0, Math.round(suggestion.urgency.score)))
    if (score === 2) return { label: 'Due Today', tone: 'warning', score }
    if (score === 1) return { label: 'In 2 Days', tone: 'neutral', score }
    return { label: 'In 7 Days', tone: 'neutral', score }
  }
  if (daysSinceEvidence >= 10) return { label: `Overdue ${daysSinceEvidence} d`, tone: 'danger', score: -1 }
  if (daysSinceEvidence >= 7) return { label: `Overdue ${daysSinceEvidence} d`, tone: 'warning', score: -1 }
  return { label: 'In 2 Days', tone: 'neutral', score: -1 }
}

/** The staff name a suggested owner role resolves to on this booking. */
export function ownerName(role: OwnerRole, booking: Booking): string {
  switch (role) {
    case 'sales':
      return booking.salesOwner
    case 'sales_admin':
      return booking.salesOwner
    case 'loan_admin':
      return booking.loanOwner
    case 'legal':
      return profileForPersona('legal-admin').name
  }
}

/** `YYYY-MM-DD` `days` after `isoDate`. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Task due date from the suggestion's urgency: today, within this week, within a week. */
export function dueOnForUrgency(urgencyScore: number, referenceDate: string): string {
  const score = Math.round(urgencyScore)
  return addDays(referenceDate, score >= 2 ? 0 : score === 1 ? 2 : 7)
}

/**
 * A short task title from the action and case context. Takes the action
 * itself, not a Jev suggestion: Ask raises the same tasks without consulting
 * Jev, and fabricating a suggestion to reach this helper would put Jev's name
 * on work it never did.
 */
export function taskTitle(action: NextAction, booking: Booking, document?: DocumentKind): string {
  const buyer = booking.buyer.name
  switch (action) {
    case 'request_document':
      return `Ask ${buyer} For ${document ? DOCUMENT_LABELS[document] : 'The Documents'}`
    case 'send_documents':
      return `Send ${buyer}'s Papers To The Bank`
    case 'chase_banker':
      return `Call The Banker About ${booking.unit}`
    case 'submit_another_bank':
      return `Submit ${buyer} To Another Bank`
    case 'review_financing':
      return `Hold A Financing Review For ${buyer}`
    case 'call_buyer':
      return `Call ${buyer}`
    case 'schedule_spa':
      return `Book The SPA Signing For ${booking.unit}`
    case 'escalate_legal':
      return `Follow Up On SPA Signing For ${booking.unit}`
    case 'review_release':
      return `Decide Whether To Release ${booking.unit}`
    case 'wait':
      return `Follow Up On ${booking.unit}`
  }
}

/** The label used by the owner filter, shared by suggestions and task groups. */
export function ownerRoleLabel(role: OwnerRole): string {
  return OWNER_ROLE_LABELS[role]
}

/**
 * Glyph per next action. The icon names the kind of action, never its urgency:
 * a call is a phone whether it is overdue or not (DESIGN.md Icons).
 */
export const NEXT_ACTION_ICONS: Record<NextAction, LucideIcon> = {
  request_document: FileText,
  send_documents: Send,
  chase_banker: Landmark,
  submit_another_bank: Landmark,
  review_financing: Calculator,
  call_buyer: Phone,
  schedule_spa: CalendarCheck,
  escalate_legal: Scale,
  review_release: Eye,
  wait: Clock
}

export function actionIcon(action: NextAction): LucideIcon {
  return NEXT_ACTION_ICONS[action] ?? FileText
}

/**
 * Glyph for the blocker sentence, picked from what is actually blocking:
 * a buyer's concern, an outstanding document, a bank that has not moved or a
 * financing problem, an SPA that has not been scheduled or signed, otherwise
 * elapsed time.
 */
export function blockerIcon(stallReasons: readonly string[], document?: DocumentKind): LucideIcon {
  const text = stallReasons.join(' ').toLowerCase()
  if (text.includes('concern')) return UserRound
  if (document) return FileWarning
  if (text.includes('document') || text.includes('payslip') || text.includes('outstanding')) return FileWarning
  if (
    text.includes('bank') ||
    text.includes('not decided') ||
    text.includes('application') ||
    text.includes('undecided') ||
    text.includes('valuation')
  )
    return Landmark
  if (text.includes('spa') || text.includes('appointment')) return FileSignature
  return Clock
}
