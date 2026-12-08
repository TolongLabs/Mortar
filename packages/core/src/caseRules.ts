import type { CaseEvent, CaseSummary, EventKind } from './types'

/** Updates that belong to one bank's application; without it they cannot mark the bank. */
export const NEEDS_APPLICATION: ReadonlySet<EventKind> = new Set([
  'loan_approved',
  'loan_rejected',
  'valuation_shortfall'
])

/** A cancelled or lapsed booking takes no more updates and no more Jev proposals. */
export function isClosed(summary: CaseSummary): boolean {
  return summary.stage === 'cancelled' || summary.stage === 'lapsed'
}

/**
 * Why the case as it stands refuses a `kind` update on `applicationId`, or
 * `null` when it takes it. The forms enforce the same rules; this is the
 * server's copy, so a stale screen or a hand-made request cannot skip them.
 */
export function caseRuleProblem(summary: CaseSummary, kind: EventKind, applicationId: string | null): string | null {
  if (isClosed(summary)) return `This booking is ${summary.stage}, so it takes no more updates.`
  // A bank decides an application once, and a valuation shortfall is part of
  // that decision: after it, neither changes anything, and a shortfall left on
  // a decided application could never be settled.
  if (kind === 'loan_approved' || kind === 'loan_rejected' || kind === 'valuation_shortfall') {
    const application = summary.applications.find((a) => a.id === applicationId)
    if (application && (application.status === 'approved' || application.status === 'rejected')) {
      return `${application.bank} has already ${application.status} this application.`
    }
  }
  // One bank's receipt is not another's: with two banks still deciding, a
  // receipt names the bank it reached, or no bank's request would clear.
  if (kind === 'documents_received' && applicationId === null) {
    const deciding = summary.applications.filter((a) => a.status === 'submitted' || a.status === 'documents_pending')
    if (deciding.length > 1) return 'More than one bank is deciding. Say which bank received the document.'
  }
  return null
}

/**
 * A loan agreement or a disbursement stands on a signed SPA; recorded before
 * one, the case would read as past a signing that is not on the log.
 */
export function signedSpaProblem(kind: EventKind, bookingId: string, events: CaseEvent[]): string | null {
  if (kind !== 'loan_agreement_signed' && kind !== 'disbursed') return null
  const signed = events.some((e) => e.bookingId === bookingId && e.kind === 'spa_signed' && e.status === 'confirmed')
  return signed ? null : `${kind} needs a signed SPA: record spa_signed on ${bookingId} first`
}
