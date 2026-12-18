/** What `GET /api/bookings/:id/flow` returns, and the bodies of the flow routes. The page renders `actions`; it never decides them. */
import type {
  DocumentKind,
  FlowAction,
  FlowCard,
  FlowOffer,
  FlowStep,
  IsoDate,
  IsoDateTime,
  OfferChoice,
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

export interface FlowActionView {
  id: FlowActionId
  label: string
  /** The one main button of the card; at most one action is main. */
  main: boolean
}

export interface FlowView {
  card: FlowCard
  /** Only what this person may do now. */
  actions: FlowActionView[]
  progressStep: FlowStep
  /** The last three real things that happened, newest first. */
  didThis: { at: IsoDateTime; text: string }[]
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
export interface SigningDateRequest {
  date: IsoDate
}
