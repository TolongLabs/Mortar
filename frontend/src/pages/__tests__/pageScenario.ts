/**
 * Shared by the Usual Papers page tests (T7, T8): one made-up booking, BK-9001, with two banks deciding,
 * built event by event so the Usual Papers states are known. All data is invented.
 */
import type { BuyerSignals, CaseEvent, EventKind, LoanApplication, Snapshot } from '@mortar/core'
import { buildSnapshot, SIGNALS_9001 } from '@/components/bookings/__tests__/snapshotFixture'

export const BOOKING_ID = 'BK-9001'
export const APEX: LoanApplication = { id: 'APP-U-A', bookingId: BOOKING_ID, bank: 'Apex Bank', banker: 'Kelvin Teo' }
export const BUMI: LoanApplication = { id: 'APP-U-B', bookingId: BOOKING_ID, bank: 'Bumi Bank', banker: 'Aida Rahman' }

let seq = 0
export function ev(kind: EventKind, on: string, extra: Partial<CaseEvent> = {}): CaseEvent {
  seq += 1
  return {
    id: `EV-U-${seq}`,
    bookingId: BOOKING_ID,
    applicationId: null,
    track: 'loan',
    kind,
    occurredAt: `${on}T12:00:00+08:00`,
    recordedAt: `${on}T18:00:00+08:00`,
    reportedBy: 'Tan Mei Ling',
    verifiedBy: 'Tan Mei Ling',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null,
    ...extra
  }
}

const booked = () => ev('booked', '2026-08-25', { track: 'sales' })
const submitted = (app: LoanApplication) => ev('loan_submitted', '2026-08-27', { applicationId: app.id })
export const received = (document: NonNullable<CaseEvent['document']>, on = '2026-08-26') =>
  ev('documents_received', on, { document })
export const asks = (app: LoanApplication, document: NonNullable<CaseEvent['document']>, on: string) =>
  ev('documents_requested', on, { applicationId: app.id, document })

/**
 * Mixed: needed Bank Statement (asked 2 Sep), plus EPF Statement, Employment Letter and Tax Form by the
 * "otherwise needed" rule; Payslip to send to Apex Bank; IC Copy on file. Both banks still deciding.
 * Label for a folded view: `Papers: 4 Needed, 1 To Send, 1 On File`.
 */
export const mixedEvents = () => [
  booked(),
  received('ic_copy'),
  received('payslip'),
  submitted(APEX),
  submitted(BUMI),
  asks(APEX, 'payslip', '2026-08-28'),
  asks(APEX, 'bank_statement', '2026-09-02')
]

/** Every paper on file and no bank has asked for anything: nothing to ask the buyer. */
export const calmEvents = () => [
  booked(),
  submitted(APEX),
  ...(['payslip', 'epf_statement', 'bank_statement', 'ic_copy', 'employment_letter', 'tax_form'] as const).map((d) =>
    received(d)
  )
]

/** Apex Bank said no, Bumi Bank is still deciding. */
export const rejectedEvents = () => [...mixedEvents(), ev('loan_rejected', '2026-09-10', { applicationId: APEX.id })]

/** Apex Bank approved; Bank Statement still asked for, Payslip still to send. */
export const approvedEvents = () => [...mixedEvents(), ev('loan_approved', '2026-09-10', { applicationId: APEX.id })]

/** A paper a person has not yet confirmed: the reading waiting for review. */
export const readingEvent = () =>
  ev('loan_approved', '2026-09-16', {
    applicationId: BUMI.id,
    status: 'provisional',
    source: 'document',
    reportedBy: 'Nurul Aina',
    verifiedBy: null,
    note: 'Read from approval-letter.pdf.'
  })

export function scenarioSnapshot(
  events: CaseEvent[],
  applications: LoanApplication[] = [APEX, BUMI],
  maskedPhone?: string
): Snapshot {
  const base = buildSnapshot()
  return {
    ...base,
    bookings: base.bookings.map((b) =>
      b.id === BOOKING_ID
        ? {
            ...b,
            financing: 'bank_loan' as const,
            loanOwner: 'Tan Mei Ling',
            buyer: { ...b.buyer, phone: maskedPhone ?? b.buyer.phone }
          }
        : b
    ),
    applications: [...base.applications.filter((a) => a.bookingId !== BOOKING_ID), ...applications],
    events: [...base.events.filter((e) => e.bookingId !== BOOKING_ID), ...events],
    // One buyer message, so the buyer signals have something to read.
    messages: [
      ...base.messages.filter((m) => m.bookingId !== BOOKING_ID),
      {
        id: 'MSG-U-1',
        bookingId: BOOKING_ID,
        senderRole: 'buyer' as const,
        senderName: 'Raymond Tan Wei Hong',
        language: 'en' as const,
        sentAt: '2026-09-10T10:00:00+08:00',
        body: 'I will send the papers soon.',
        origin: 'fixture' as const
      }
    ],
    extractions: [],
    tasks: base.tasks
  }
}

export const signalsWith = (hesitation: 0 | 1 | 2): BuyerSignals => ({
  ...SIGNALS_9001,
  responsiveness: { score: 2, confidence: 0.9 },
  hesitation: { score: hesitation, confidence: 0.85 }
})

export const PROFILES = {
  sales: 'sales-nurul-aina',
  loan: 'loan-tan-mei-ling',
  manager: 'manager',
  legal: 'legal-admin'
} as const
export type ProfileKey = keyof typeof PROFILES

/** True when nothing between the element and the page hides it from sight, tab and screen reader. */
export function reachable(el: Element | null): boolean {
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node.hasAttribute('hidden') || node.hasAttribute('inert') || node.getAttribute('aria-hidden') === 'true')
      return false
    const style = (node as HTMLElement).style
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false
  }
  return el !== null
}

/** Words a person can see in `root`: text nodes whose parents are reachable. */
export function visibleWords(root: Element): number {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let words = 0
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (
      node.parentElement &&
      reachable(node.parentElement) &&
      !['SCRIPT', 'STYLE'].includes(node.parentElement.tagName)
    )
      words += (node.textContent ?? '').trim().split(/\s+/).filter(Boolean).length
  }
  return words
}
