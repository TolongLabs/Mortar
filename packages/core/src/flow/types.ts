import type { Booking, CaseEvent, CaseSummary, DocumentKind, IsoDate, IsoDateTime, Persona, Task } from '../types'

/** The progress line on the flow page, in order. The bank drafts screen and the drafts-saved card are on `banks`. */
export type FlowStep =
  'option' | 'papers' | 'banks' | 'offer' | 'client_yes' | 'spa_draft' | 'buyer_ready' | 'signing' | 'signed'
export type FlowRecordKind =
  | 'bank_draft'
  | 'offer'
  | 'offer_decision'
  | 'spa_draft_review'
  | 'espa_details'
  | 'espa_tick'
  | 'buyer_ready'
  | 'signer_signed'
  | 'signer_unticked'
  | 'option'
  | 'option_confirmed'
export type Signer = 'buyer' | 'buyer_witness' | 'developer'
export type NameUnitCheck = 'match' | 'mismatch' | 'unverified'
export type OfferField = 'amountRm' | 'ratePct' | 'monthlyRm' | 'acceptBy'

export interface EspaBuyerDetails {
  address: string | null
  postcode: string | null
  city: string | null
  state: string | null
  country: string | null
  citizenship: string | null
  race: string | null
}

export interface EspaWitnessDetails {
  name: string | null
  ic: string | null
  mobile: string | null
  email: string | null
}

export type EspaDetailKey = `buyer.${keyof EspaBuyerDetails}` | `witness.${keyof EspaWitnessDetails}`

export type EspaItemState = 'ticked' | 'todo' | 'not_found' | 'requested'

/** One tick state of one detail, as an `espa_tick` row held it. Never carries a value. */
export interface EspaTickState {
  ticked: boolean
  by: 'mortar' | 'person'
  documentId: string | null
  requested: boolean
}

export interface EspaItem {
  key: EspaDetailKey
  label: string
  value: string | null
  state: EspaItemState
  /** Who ticked or last handled it; null while nothing was found or requested. */
  by: 'mortar' | 'person' | null
  /** The document that backs the value. */
  documentId: string | null
}

export interface EspaGroups {
  buyer: { name: string; phone: string; ic: string } & EspaBuyerDetails
  witness: EspaWitnessDetails
  sale: { firstNamedBuyer: string; financing: 'loan' | 'cash'; priceRm: number }
  unit: { unit: string; project: string }
  /** Shown as "From your project records": sale.spaDate, sale.developerDiscount, sale.pricePerSqm, and the unit's schedules. */
  fromProjectRecords: ('spaDate' | 'developerDiscount' | 'pricePerSqm' | 'schedules')[]
}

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
  | { kind: 'espa_details'; id: string; createdAt: IsoDateTime; buyer: EspaBuyerDetails; witness: EspaWitnessDetails }
  | ({
      kind: 'espa_tick'
      id: string
      createdAt: IsoDateTime
      key: EspaDetailKey
      /** The tick state before this write (null when the key had no tick), and the `espa_details` row that held the value then. */
      prev: EspaTickState | null
      prevDetailsId: string | null
      /** Written by an undo: it is not taken back again. */
      isUndo?: boolean
    } & EspaTickState)
  | { kind: 'buyer_ready'; id: string; createdAt: IsoDateTime; by: string }
  | {
      kind: 'signer_signed'
      id: string
      createdAt: IsoDateTime
      who: Signer
      on: IsoDate
      source: 'ticked'
      by: string
    }
  | { kind: 'signer_unticked'; id: string; createdAt: IsoDateTime; who: Signer; by: string }
  | {
      kind: 'option'
      id: string
      createdAt: IsoDateTime
      paidSen: number | null
      slipDocumentIds: string[]
      slipDate: IsoDate | null
      reference: string | null
      endsOn: IsoDate | null
      by: string
    }
  | { kind: 'option_confirmed'; id: string; createdAt: IsoDateTime; optionId: string; paidSen: number; by: string }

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
  | 'espa_details_missing'
  | 'spa_review'
  | 'spa_with_legal'
  | 'sent_back'
  | 'key_into_hims'
  | 'buyer_not_ready'
  | 'signing_waiting'
  | 'signed_check'
  | 'signed'
  | 'option_needs_amount'
  | 'option_waiting'
  | 'option_over_limit'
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
  | 'save_espa_details'
  | 'review_spa'
  | 'resend_to_legal'
  | 'key_into_hims'
  | 'buyer_ready'
  | 'drop_signed_spa'
  | 'confirm_signed'
  | 'record_option'
  | 'confirm_deposit'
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
  missingDetails?: EspaDetailKey[]
  signers?: { who: Signer; signedOn: IsoDate | null; tickedAt: IsoDateTime | null; nudge: boolean }[]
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
