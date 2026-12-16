import type {
  Booking,
  CaseEvent,
  CaseSummary,
  DocumentKind,
  EventKind,
  IsoDate,
  LoanApplication,
  Track
} from '../types'

export type DocType =
  | 'signed_spa'
  | 'letter_of_offer'
  | 'payslip'
  | 'epf_statement'
  | 'bank_statement'
  | 'ic_copy'
  | 'employment_letter'
  | 'tax_form'
  | 'loan_agreement_signed'
  | 'spa_appointment_letter'

export type Found<T> = { value: T; confidence: 'high' | 'low' }

export interface Reading {
  ics: Found<string>[]
  name: Found<string> | null
  /** Every labelled name in the file, in order, one per distinct value; `name` is the first. */
  names?: Found<string>[]
  unit: Found<string> | null
  docType: Found<DocType> | null
  bank: Found<string> | null
  dates: Found<IsoDate>[]
  appointmentDate: Found<IsoDate> | null
}

/** One booking the uploader may see, with what the rules need to judge an update on it. */
export interface VisibleBooking {
  booking: Booking
  applications: LoanApplication[]
  summary: CaseSummary
  /** Confirmed and provisional events. */
  events: CaseEvent[]
}

export interface DocEventDraft {
  kind: EventKind
  track: Track
  applicationId: string | null
  document: DocumentKind | null
  occurredOn: IsoDate | null
}

export type Decision =
  | { kind: 'auto'; bookingId: string; event: DocEventDraft }
  | { kind: 'proposal'; bookingId: string; event: DocEventDraft; reasons: string[] }
  /** The booking is clear but a step before this paper is missing: keep the file and read it again once that lands. */
  | { kind: 'waiting'; bookingId: string; waitingFor: string }
  | { kind: 'no_match'; reasons: string[] }
