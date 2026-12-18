import type { Booking, CaseEvent, CaseSummary, DocumentKind, IsoDate, IsoDateTime, Persona, Task } from '../types'

/** The progress line on the flow page, in order. The bank drafts screen and the drafts-saved card are on `banks`. */
export type FlowStep = 'papers' | 'banks' | 'offer' | 'client_yes' | 'spa_draft' | 'signing_date' | 'signed'
export type FlowRecordKind = 'bank_draft' | 'offer' | 'offer_decision' | 'spa_draft_review'
export type NameUnitCheck = 'match' | 'mismatch' | 'unverified'
export type OfferField = 'amountRm' | 'ratePct' | 'monthlyRm' | 'acceptBy'

export interface FlowOffer {
  id: string
  bank: string
  amountRm: number | null
  ratePct: number | null
  monthlyRm: number | null
  acceptBy: IsoDate | null
  nameUnit: NameUnitCheck
  documentId: string | null
  /** Fields an AI reading filled in; an edit by staff removes the field. */
  aiRead: OfferField[]
  source: 'email' | 'upload' | 'staff'
  receivedAt: IsoDateTime
}

export type OfferChoice = 'says_yes' | 'better_rate' | 'says_no' | 'wait' | 'still_wait' | 'keep_trying' | 'release'

export type FlowRecord =
  | { kind: 'bank_draft'; id: string; createdAt: IsoDateTime; bank: string; banker: string; bankerEmail: string | null }
  | { kind: 'offer'; id: string; createdAt: IsoDateTime; offer: FlowOffer }
  | {
      kind: 'offer_decision'
      id: string
      createdAt: IsoDateTime
      offerId: string | null
      choice: OfferChoice
      until?: IsoDate | null
      note?: string
    }
  | {
      kind: 'spa_draft_review'
      id: string
      createdAt: IsoDateTime
      verdict: 'approved' | 'sent_back' | 'resent'
      note?: string
    }

export type FlowCardId =
  | 'papers_missing'
  | 'ready_to_submit'
  | 'drafts_saved'
  | 'waiting_for_banks'
  | 'bank_wants_more'
  | 'bank_slow'
  | 'offer_unclear'
  | 'offer_ready'
  | 'waiting_for_all_offers'
  | 'wait_ask_again'
  | 'pick_wait_date'
  | 'all_answered'
  | 'better_rate_waiting'
  | 'says_no_manager'
  | 'says_no_waiting'
  | 'all_rejected'
  | 'spa_review'
  | 'spa_with_legal'
  | 'sent_back'
  | 'pick_signing_date'
  | 'awaiting_signed_spa'
  | 'confirm_signed'
  | 'signed'
  | 'closed'
  | 'check_case'

export type FlowAction =
  | 'drop_papers'
  | 'review_drafts'
  | 'mark_sent'
  | 'send_more_papers'
  | 'call_banker'
  | 'pick_bank'
  | 'decide_offer'
  | 'pick_wait_date'
  | 'record_rate_call'
  | 'release_or_keep'
  | 'review_financing'
  | 'review_spa'
  | 'resend_to_legal'
  | 'pick_signing_date'
  | 'drop_signed_spa'
  | 'confirm_signed'
  | 'open_case'

export interface FlowCard {
  id: FlowCardId
  step: FlowStep
  sentence: string
  button: { label: string; action: FlowAction } | null
  missing: { document: DocumentKind; label: string }[]
  askWho: string | null
  offerIds: string[]
  waitingFor: Persona | null
  /** Only `sent_back` sets it: Legal's note from the latest review. */
  note?: string
}

export interface FlowInput {
  booking: Booking
  summary: CaseSummary
  events: CaseEvent[]
  tasks: Task[]
  records: FlowRecord[]
  papersOnFile: DocumentKind[]
  today: IsoDate
  persona?: Persona
}

export interface OfferTerms {
  bank: string | null
  amountRm: number | null
  ratePct: number | null
  monthlyRm: number | null
  acceptBy: IsoDate | null
}

export interface SpaFields {
  bookingId: string
  buyerName: string
  unit: string
  priceRm: number
  bank: string
  loanAmountRm: number | null
}
