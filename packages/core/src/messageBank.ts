/** Which bank a message is about, read from its words and then its sender. Never a guess. */
import { NEEDS_APPLICATION } from './caseRules'
import { KNOWN_BANKS } from './documents/read'
import { BANKS } from './sim/names'
import type { CaseSummary, EventKind, ExtractedEvent, LoanApplication, Message } from './types'

/** What a message can say about a loan: each belongs to one bank, so it is proposed for that bank or none. */
export const MESSAGE_LOAN_KINDS: ReadonlySet<string> = new Set<EventKind>([
  'loan_approved',
  'loan_rejected',
  'documents_requested',
  'documents_received',
  'valuation_shortfall'
])

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
/** Two applications are at one bank whatever the spelling. */
export const sameBank = (a: string, b: string) => squash(a) === squash(b)

/** Short names that are also ordinary words: only the full name is sure. */
const ORDINARY = new Set(['public', 'alliance'])
/** A short name or initials that point at a bank, but not surely enough to pick it. */
const LOOSE_NAME = /\b(?:public(?! holiday)|alliance|islam|rakyat|muamalat|hlb|pbb|mbb|bimb|scb)\b/i
/** `MBSB Bank Berhad`, also written `MBSB Bank` and `MBSB`. */
function namesOf(bank: string): string[] {
  const names = [squash(bank)]
  for (;;) {
    const short = names[names.length - 1].replace(/ (?:bank|berhad|bhd\.?|malaysia|\(m\))$/, '')
    if (short === names[names.length - 1] || ORDINARY.has(short)) return names
    names.push(short)
  }
}
const pattern = (bank: string) =>
  `(?<![a-z0-9])(?:${namesOf(bank)
    // `BankIslam` is Bank Islam, and `HongLeongBank` is Hong Leong.
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, ' ?'))
    .join('|')})(?: ?bank)?(?![a-z0-9])`
/** "not Maybank", "bukan dari Maybank": the name rules a bank out, so it does not say which one is meant. */
const RULED_OUT = "(?:not|\\w+n['\u2019]t|except|other than|bukan|selain)(?: (?:from|with|by|dari|daripada|oleh))? "
/** "the other bank", "bank satu lagi": a second bank the message does not name. */
const OTHER_BANK = /\b(?:(?:an)?other|second|different) bank\b|\bbank (?:lain|satu lagi|yang lain|kedua)\b/i
/** A capitalised name before "Bank" that is not just the start of a sentence. */
const SOME_BANK =
  /\b(?!(?:The|Your|Our|My|This|That|Any|Other|Second|Dear|Hi|Hello|From|With|And|By|To)\b)[A-Z]\w+ Bank\b(?! Statement)|\bBank of [A-Z]/

/**
 * The bank a message is about, as the booking spells it: the one its text names,
 * else the one whose banker sent it. `unclear` when it names two banks, rules one
 * out or names a bank not on the booking, or when the name and the sender
 * disagree. `none` when it gives no clue.
 */
export function bankOfMessage(
  message: Pick<Message, 'body' | 'senderName' | 'senderRole'>,
  applications: readonly LoanApplication[]
): { kind: 'bank'; bank: string } | { kind: 'unclear' } | { kind: 'none' } {
  const body = message.body.replace(/\s+/g, ' ')
  const onBooking = [...new Map(applications.map((a) => [squash(a.bank), a.bank])).values()]
  const named = onBooking.filter((bank) => new RegExp(pattern(bank), 'i').test(body))
  if (named.length > 1 || named.some((bank) => new RegExp(RULED_OUT + pattern(bank), 'i').test(body)))
    return { kind: 'unclear' }
  if (OTHER_BANK.test(body)) return { kind: 'unclear' }
  // What is left once the booking's own banks are taken out may name another.
  const rest = named.reduce((text, bank) => text.replace(new RegExp(pattern(bank), 'gi'), ' '), body)
  if (SOME_BANK.test(rest) || [...KNOWN_BANKS, ...BANKS].some((bank) => new RegExp(pattern(bank), 'i').test(rest)))
    return { kind: 'unclear' }
  if (LOOSE_NAME.test(rest)) return { kind: 'unclear' }
  const sentBy =
    message.senderRole === 'banker'
      ? onBooking.filter((bank) =>
          applications.some((a) => sameBank(a.bank, bank) && squash(a.banker) === squash(message.senderName))
        )
      : []
  if (named.length === 1) {
    return sentBy.length > 0 && !sentBy.includes(named[0]) ? { kind: 'unclear' } : { kind: 'bank', bank: named[0] }
  }
  if (sentBy.length > 1) return { kind: 'unclear' }
  return sentBy.length === 1 ? { kind: 'bank', bank: sentBy[0] } : { kind: 'none' }
}

/** Why `proposalFromExtraction` proposed a loan update for no bank, for the person who records it by hand. */
export function noBankReason(
  message: Pick<Message, 'body' | 'senderName' | 'senderRole'>,
  applications: readonly LoanApplication[],
  summary: Pick<CaseSummary, 'applications'>,
  event: ExtractedEvent
): string {
  const about = bankOfMessage(message, applications)
  if (about.kind === 'bank') return `${about.bank} is no longer deciding this loan.`
  const deciding = summary.applications.some((a) => a.status === 'submitted' || a.status === 'documents_pending')
  const isDecision = (NEEDS_APPLICATION as ReadonlySet<string>).has(event)
  return about.kind === 'none' && isDecision && !deciding
    ? 'No bank is deciding this loan now.'
    : 'Mortar AI could not tell which bank this is about.'
}
