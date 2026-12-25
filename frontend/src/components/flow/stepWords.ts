import type { DocumentKind, EventKind, FlowCard } from '@mortar/core'
import { DOCUMENT_LABELS, EVENT_KIND_LABELS } from '@/components/bookings/labels'

const NAME_PARTS = /^(?:bin|binti|a\/l|a\/p|s\/o|d\/o|bt|b\.)$/i

/** A sentence as a headline: each word capitalised, names and words with their own capitals left as they are. */
export const asHeadline = (text: string) =>
  text
    .replace(/\.$/, '')
    .split(' ')
    .map((word) => (NAME_PARTS.test(word) || /[A-Z]/.test(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ')

const listed = (items: string[]) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/** The headline and the one line under it for each state of the flow. The server's sentence fills in the particulars. */
export function stepWords(
  card: FlowCard,
  { first, papersIn, papersAll, banks }: { first: string; papersIn: number; papersAll: number; banks: string[] }
): { headline: string; sub?: string } {
  const { sentence } = card
  switch (card.id) {
    case 'papers_missing':
      return {
        headline:
          card.missing.length === 1
            ? `Ask ${first} For The ${card.missing[0]!.label}`
            : `Ask ${first} For ${card.missing.length} Papers`,
        sub: papersIn === 0 ? 'None are in yet.' : `${papersIn} of ${papersAll} ${papersIn === 1 ? 'is' : 'are'} in.`
      }
    case 'ready_to_submit':
      return {
        headline: 'Send The Papers To The Banks',
        sub: 'All the papers are in. Pick the banks, then check each email.'
      }
    case 'drafts_saved':
      return { headline: 'Send The Drafts, Then Mark Them Sent', sub: sentence }
    case 'waiting_for_banks':
      return {
        headline: 'Nothing To Do Today',
        sub: `${listed(banks) || 'The bank'} ${banks.length > 1 ? 'have' : 'has'} the papers. Mortar tells you if it goes quiet.`
      }
    case 'bank_wants_more':
      return { headline: 'Send What The Bank Asked For', sub: sentence }
    case 'bank_slow':
      return { headline: 'Call The Banker', sub: sentence.replace(' Call the banker.', '') }
    case 'offer_unclear':
      return { headline: 'Which Bank Sent This Offer?', sub: 'Mortar could not tell from the letter. Pick the bank.' }
    case 'offer_ready':
      return {
        headline: card.offerIds.length > 1 ? `Which Offer Does ${first} Want?` : `Does ${first} Want This Offer?`,
        sub: sentence.replace(/ What does .*$/, '')
      }
    case 'waiting_for_all_offers':
      return { headline: 'Nothing To Do Today', sub: sentence }
    case 'wait_ask_again':
      return { headline: `Ask ${first} About The Offer`, sub: 'Take it now, or keep waiting?' }
    case 'pick_wait_date':
      return { headline: 'Pick A Day To Ask Again', sub: `${first} wants to wait for the other offers.` }
    case 'all_answered':
      return { headline: `Which Offer Does ${first} Choose?`, sub: 'Every bank has answered.' }
    case 'better_rate_waiting':
      return { headline: 'Waiting For A Better Rate', sub: sentence }
    case 'says_no_manager':
      return { headline: 'Release The Unit Or Keep Trying?', sub: `${first} does not want this loan.` }
    case 'says_no_waiting':
      return { headline: 'Waiting For The Manager', sub: `${first} said no. The Manager decides about the unit.` }
    case 'all_rejected':
      return { headline: 'Every Bank Said No', sub: 'Review the financing before trying another bank.' }
    case 'spa_review':
      return { headline: 'Check The eSPA Details' }
    case 'spa_with_legal':
      return { headline: 'Legal Is Checking The eSPA Details', sub: 'Nothing for you to do yet.' }
    case 'sent_back':
      return { headline: 'Fix The eSPA Details', sub: 'Legal sent them back.' }
    case 'pick_signing_date':
      return { headline: 'Pick The Signing Date', sub: 'Legal checked the eSPA details.' }
    case 'awaiting_signed_spa':
      return { headline: 'Waiting For The Signed SPA', sub: 'Add it here when it is back.' }
    case 'confirm_signed':
      return { headline: 'Check The Signed SPA', sub: 'It is in. Confirm it to record the sale.' }
    case 'signed':
      return { headline: 'The SPA Is Signed', sub: 'Nothing more to do.' }
    case 'closed':
      return { headline: 'This Booking Is Closed', sub: 'Nothing more to do.' }
    case 'check_case':
      return { headline: 'Check This Booking', sub: 'Mortar cannot tell what comes next. Record what you know.' }
  }
}

/** What a person is asked to confirm, as one plain question. `from` is the bank it concerns, else who wrote. */
export function checkQuestion(kind: EventKind, document: DocumentKind | null, from: string): string {
  const paper = document ? DOCUMENT_LABELS[document] : null
  switch (kind) {
    case 'documents_requested':
      return paper ? `Is ${from} Asking For The ${paper}?` : `Is ${from} Asking For Papers?`
    case 'documents_received':
      return paper ? `Is This The ${paper}?` : 'Is This One Of The Papers?'
    case 'loan_submitted':
      return `Were The Papers Sent To ${from}?`
    case 'loan_approved':
      return `Did ${from} Approve The Loan?`
    case 'loan_rejected':
      return `Did ${from} Say No?`
    case 'valuation_shortfall':
      return `Did ${from} Value The Unit Too Low?`
    case 'buyer_hesitant':
      return 'Is The Buyer Having Doubts?'
    case 'buyer_withdrew':
      return 'Does The Buyer Want To Cancel?'
    case 'spa_appointment_set':
      return 'Is This The Signing Date?'
    case 'spa_signed':
      return 'Is The SPA Signed?'
    default:
      return `Is This Right: ${EVENT_KIND_LABELS[kind]}?`
  }
}
