/** Which bank a message is about, read from its words and then its sender. Never a guess. */
import { KNOWN_BANKS } from './documents/read'
import { BANKS } from './sim/names'
import type { LoanApplication, Message } from './types'

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
/** `Crestline Bank` is also written `Crestline`; `Public Bank` is not also `public`. */
const shortName = (bank: string) => squash(bank).replace(/ (?:bank|berhad)$/, '')
const says = (text: string, name: string) =>
  new RegExp(`(?<![a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`).test(text)

/**
 * The bank a message is about, as the booking spells it: the one its text names,
 * else the one whose banker sent it. `unclear` when it names two banks or a bank
 * not on the booking, or the name and the sender disagree. `none` when it gives no clue.
 */
export function bankOfMessage(
  message: Pick<Message, 'body' | 'senderName' | 'senderRole'>,
  applications: readonly LoanApplication[]
): { kind: 'bank'; bank: string } | { kind: 'unclear' } | { kind: 'none' } {
  const body = squash(message.body)
  const onBooking = [...new Map(applications.map((a) => [squash(a.bank), a.bank])).values()]
  const named = onBooking.filter((bank) => says(body, shortName(bank)))
  const elsewhere = [...KNOWN_BANKS, ...BANKS].some(
    (bank) => !onBooking.some((b) => squash(b) === squash(bank)) && says(body, squash(bank))
  )
  if (named.length > 1 || elsewhere) return { kind: 'unclear' }
  const sentBy =
    message.senderRole === 'banker'
      ? onBooking.filter((bank) =>
          applications.some((a) => a.bank === bank && squash(a.banker) === squash(message.senderName))
        )
      : []
  if (named.length === 1) {
    return sentBy.length > 0 && !sentBy.includes(named[0]) ? { kind: 'unclear' } : { kind: 'bank', bank: named[0] }
  }
  if (sentBy.length > 1) return { kind: 'unclear' }
  return sentBy.length === 1 ? { kind: 'bank', bank: sentBy[0] } : { kind: 'none' }
}

/** Why a loan update read from a message was proposed for no bank, for the person who records it by hand. */
export function noBankReason(
  message: Pick<Message, 'body' | 'senderName' | 'senderRole'>,
  applications: readonly LoanApplication[]
): string {
  const about = bankOfMessage(message, applications)
  return about.kind === 'bank'
    ? `${about.bank} is no longer deciding this loan.`
    : 'Mortar AI could not tell which bank this is about.'
}
