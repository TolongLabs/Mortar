/** What `GET /api/bookings/:id/flow` returns, and the bodies of the flow routes. The page renders `actions`; it never decides them. */
import type {
  DocumentKind,
  EspaBuyerDetails,
  EspaDetailKey,
  EspaGroups,
  EspaWitnessDetails,
  FlowAction,
  FlowCard,
  FlowOffer,
  FlowStep,
  Need,
  IsoDate,
  IsoDateTime,
  OfferChoice,
  Signer,
  SpaFields
} from '@mortar/core'

export type FlowActionId =
  | FlowAction
  | 'save_drafts'
  | 'copy_message'
  | 'download_papers'
  | 'edit_offer'
  | 'better_rate'
  | 'says_no'
  | 'wait'
  | 'send_back'
  | 'tick_signer'
  | 'untick_signer'

export interface FlowActionView {
  id: FlowActionId
  label: string
  /** The one main button of the card; at most one action is main. */
  main: boolean
}

export interface SignerView {
  who: Signer
  signedOn: IsoDate | null
  tickedAt: IsoDateTime | null
  nudge: boolean
  /** Within 24 hours of the tick, no signed eSPA recorded, and this person may take a tick back. */
  canUntick: boolean
}

export interface FlowView {
  card: FlowCard
  /** Only what this person may do now. */
  actions: FlowActionView[]
  progressStep: FlowStep
  /** The last three real things that happened, newest first. */
  didThis: { at: IsoDateTime; text: string }[]
  /** How many real things Mortar did: the length of the whole list `didThis` takes its first three from. */
  didCount: number
  offers: FlowOffer[]
  /**
   * On a ready-to-submit or drafts-saved card: the candidate banks (this booking's `bankApplied` first, then the 5 most used
   * across all applications), status 'candidate', or 'draft_saved' with the draft's `bankerEmail`. Otherwise the booking's applications.
   */
  banks: { bank: string; banker: string; status: string; bankerEmail?: string | null }[]
  papers: { document: DocumentKind; label: string; onFile: boolean; hasFile: boolean }[]
  /** Only after a confirmed loan approval, or at once for a cash buyer. */
  spaDraft?: {
    fields: SpaFields
    problems: string[]
    /** The offer the buyer said yes to, or null when no offer was accepted. */
    accepted: { nameUnit: FlowOffer['nameUnit']; documentId: string | null } | null
  }
  /** Same visibility as `spaDraft`: the eSPA details by group, and which stored Buyer or Witness details are missing. */
  espaDetails?: { groups: EspaGroups; missing: EspaDetailKey[] }
  /** Only when the card has signers (`signing_waiting`, `signed_check`). */
  signers?: SignerView[]
  /** Only once an option record exists. */
  option?: {
    id: string
    paidSen: number | null
    limitSen: number
    slipDocumentIds: string[]
    slipDate: IsoDate | null
    reference: string | null
    endsOn: IsoDate | null
    daysLeft: number | null
    confirmedBy: string | null
    confirmedAt: IsoDateTime | null
    confirmed: boolean
  }
  /** Only on `buyer_not_ready`: the iDsaya reminder the person copies and sends; Mortar sends nothing. */
  message?: string
}

/** One booking on the Mortar Needs page: only bookings with at least one need this person may act on. */
export interface NeedsBooking {
  bookingId: string
  buyerFirstName: string
  unit: string
  card: FlowCard
  actions: FlowActionView[]
  needs: Need[]
  espaMissing: EspaDetailKey[]
  option?: { paidSen: number | null; limitSen: number }
}
/** What `GET /api/flow/needs` returns; bookings that need nothing from this person are only counted. */
export interface NeedsResponse {
  bookings: NeedsBooking[]
  nothingCount: number
}

export interface DraftBankInput {
  bank: string
  banker: string
  bankerEmail?: string
}
export interface DraftsRequest {
  banks: DraftBankInput[]
}
export interface DraftView {
  bank: string
  to: string
  subject: string
  body: string
  attachments: string[]
}
export interface DraftsResponse {
  drafts: DraftView[]
}
export interface MarkSentRequest {
  banks: { bank: string; banker: string }[]
}
export interface MarkSentResponse {
  results: { bank: string; status: 'recorded' | 'already_open' }[]
}
export interface OfferEditRequest {
  bank?: string
  amountRm?: number | null
  ratePct?: number | null
  monthlyRm?: number | null
  acceptBy?: IsoDate | null
}
export interface DecisionRequest {
  offerId?: string
  choice: OfferChoice
  until?: IsoDate
  note?: string
}
export interface SpaDraftResponse {
  fields: SpaFields
  problems: string[]
  /** The offer the buyer said yes to, or null when no offer was accepted. */
  accepted: { nameUnit: FlowOffer['nameUnit']; documentId: string | null } | null
}
export interface SpaReviewRequest {
  decision: 'approve' | 'send_back'
  note?: string
}
export interface EspaDetailsRequest {
  buyer: EspaBuyerDetails
  witness: EspaWitnessDetails
}
export interface SignerRequest {
  who: Signer
  /** Tick only: the day they signed; today when left out, never in the future. */
  on?: IsoDate
}
