/**
 * Jev helpers shared by the server and the browser (lane W3).
 * Signatures are part of the contract.
 */
import MiniSearch from 'minisearch'
import { NEEDS_APPLICATION } from './caseRules'
import { bankOfMessage, sameBank } from './messageBank'
import type {
  CaseEvent,
  CaseSummary,
  EventKind,
  ExtractedEvent,
  Extraction,
  LoanApplication,
  Message,
  NextActionSuggestion,
  Playbook,
  Track
} from './types'

/** Answers below this confidence are shown as "Needs Review" in the UI. */
export const JEV_REVIEW_THRESHOLD = 0.6

const STATUS_RANK: Record<Playbook['status'], number> = { approved: 0, draft: 1, superseded: 2, retired: 3 }

/**
 * Whether a playbook's action and limits may be shown as guidance: approved,
 * with a named reviewer. Anything else is illustrative, not yet reviewed,
 * until a Loan or Legal reviewer checks it against the actual panel policy;
 * one wrong bank or legal claim in front of a solicitor discredits the rest.
 */
export function playbookValidated(playbook: Playbook): boolean {
  return playbook.status === 'approved' && playbook.reviewer.trim() !== ''
}

/** Keyword search over playbooks, including Malay and Manglish synonyms in `tags`. */
export function searchPlaybooks(
  playbooks: Playbook[],
  query: string,
  limit = 10
): { playbook: Playbook; keywordScore: number }[] {
  if (!query.trim()) {
    return playbooks
      .filter((playbook) => playbook.status === 'approved')
      .slice(0, limit)
      .map((playbook) => ({ playbook, keywordScore: 0 }))
  }
  const index = new MiniSearch({
    fields: ['title', 'situation', 'action', 'tags'],
    searchOptions: { boost: { tags: 2 }, prefix: true, fuzzy: 0.2 }
  })
  index.addAll(
    playbooks.map((playbook) => ({
      id: playbook.id,
      title: playbook.title,
      situation: playbook.situation,
      action: playbook.action,
      tags: playbook.tags.join(' ')
    }))
  )
  const byId = new Map(playbooks.map((playbook) => [playbook.id, playbook]))
  const hits = index
    .search(query)
    .flatMap((hit) => {
      const playbook = byId.get(hit.id as string)
      return playbook ? [{ playbook, score: hit.score }] : []
    })
    .sort((a, b) => STATUS_RANK[a.playbook.status] - STATUS_RANK[b.playbook.status])
    .slice(0, limit)
  const top = hits[0]?.score ?? 0
  return hits.map(({ playbook, score }) => ({ playbook, keywordScore: top > 0 ? score / top : 0 }))
}

const EVENT_MAP: Partial<Record<ExtractedEvent, { track: Track; kind: EventKind }>> = {
  loan_approved: { track: 'loan', kind: 'loan_approved' },
  loan_rejected: { track: 'loan', kind: 'loan_rejected' },
  documents_requested: { track: 'loan', kind: 'documents_requested' },
  documents_received: { track: 'loan', kind: 'documents_received' },
  valuation_shortfall: { track: 'loan', kind: 'valuation_shortfall' },
  buyer_hesitant: { track: 'sales', kind: 'buyer_hesitant' },
  buyer_withdrawing: { track: 'sales', kind: 'buyer_withdrew' },
  spa_appointment: { track: 'legal', kind: 'spa_appointment_set' },
  spa_signed: { track: 'legal', kind: 'spa_signed' }
}

/** The event kind an extraction records; `no_update` records nothing. */
export const EXTRACTED_EVENT_KIND: Partial<Record<ExtractedEvent, EventKind>> = Object.fromEntries(
  Object.entries(EVENT_MAP).map(([extracted, target]) => [extracted, target?.kind])
)

/**
 * Turn an extraction into a provisional event for staff review; `null` for `no_update`,
 * and for a loan update whose bank is unclear or no longer deciding, or a decision no bank can take.
 */
export function proposalFromExtraction(
  extraction: Extraction,
  message: Message,
  summary: CaseSummary,
  applications: readonly LoanApplication[]
): Omit<CaseEvent, 'id' | 'recordedAt'> | null {
  const target = EVENT_MAP[extraction.event.value]
  if (!target) return null
  const probability = extraction.event.probabilities[extraction.event.value] ?? 0
  const about = bankOfMessage(message, applications)
  if (target.track === 'loan' && about.kind === 'unclear') return null
  // A message about one bank is never moved to another.
  const theirs = summary.applications.filter(
    (application) => about.kind !== 'bank' || sameBank(application.bank, about.bank)
  )
  const openApplications = theirs.filter(
    (application) => application.status === 'submitted' || application.status === 'documents_pending'
  )
  // Once no bank is deciding, a document still moves for the bank that
  // approved: its request clears only with a receipt that names it.
  const approved = theirs.filter((application) => application.status === 'approved')
  const forDocuments = target.kind === 'documents_requested' || target.kind === 'documents_received'
  const couldApply = openApplications.length > 0 || !forDocuments ? openApplications : approved
  if (target.track === 'loan') {
    // Confirm refuses a decision with no bank to mark, so it is not proposed either.
    if (couldApply.length === 0 && (about.kind === 'bank' || NEEDS_APPLICATION.has(target.kind))) return null
    if (about.kind === 'none' && couldApply.some((a) => !sameBank(a.bank, couldApply[0].bank))) return null
  }
  const application = couldApply[couldApply.length - 1]
  return {
    bookingId: message.bookingId,
    applicationId: target.track === 'loan' ? (application?.id ?? null) : null,
    track: target.track,
    kind: target.kind,
    occurredAt: message.sentAt,
    reportedBy: 'Jev',
    verifiedBy: null,
    status: 'provisional',
    source: 'jev',
    messageId: message.id,
    document: extraction.document.value === 'none' ? null : extraction.document.value,
    note: `${Math.round(probability * 100)}% Probability`
  }
}

/**
 * Buyers apply to several banks at once, so once those reject the useful step is
 * finding the reason, not sending more banks. Saved and live answers both pass here.
 */
export function reviewBeforeMoreBanks(suggestion: NextActionSuggestion): NextActionSuggestion {
  if (suggestion.action.value !== 'submit_another_bank') return suggestion
  return {
    ...suggestion,
    action: { ...suggestion.action, value: 'review_financing' },
    owner: { ...suggestion.owner, value: 'loan_admin' }
  }
}
