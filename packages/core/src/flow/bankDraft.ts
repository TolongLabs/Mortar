import { DOCUMENT_LABELS } from '../sim/cases'
import type { Booking, DocumentKind } from '../types'

/** Plain text on one line: control characters (CR, LF) become spaces so no header can be split. */
const oneLine = (s: string) =>
  s
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const firstName = (b: Booking) => oneLine(b.buyer.name).split(' ')[0] || 'the buyer'

/** The email a person sends to one bank. No IC, phone or account number. `to` is empty when there is no banker email; nothing is guessed. */
export function bankDraft(i: {
  booking: Booking
  bank: string
  bankerName: string
  bankerEmail: string | null
  senderName: string
  papers: string[]
}): { to: string; subject: string; body: string; attachments: string[] } {
  const { booking } = i
  const attachments = i.papers.map(oneLine).filter(Boolean)
  const body = [
    `Dear ${oneLine(i.bankerName) || 'Sir or Madam'},`,
    '',
    `Please find attached the loan application for ${oneLine(booking.buyer.name)}, unit ${oneLine(booking.unit)} at ${oneLine(booking.project)}. The purchase price is RM ${booking.priceRm.toLocaleString('en-US')}.`,
    '',
    attachments.length > 0
      ? `Papers attached:\n${attachments.map((a) => `- ${a}`).join('\n')}`
      : 'The papers will follow.',
    '',
    'Please let me know if you need anything else.',
    '',
    'Regards,',
    oneLine(i.senderName)
  ].join('\n')
  return {
    to: i.bankerEmail ? oneLine(i.bankerEmail) : '',
    subject: oneLine(`${booking.id} ${booking.unit} loan application, ${i.bank}`),
    body,
    attachments
  }
}

/** One plain message listing what is missing, for the person to send. First name only. */
export function missingMessage(booking: Booking, missing: DocumentKind[]): string {
  return [
    `Hi ${firstName(booking)}, to continue your loan application please send us:`,
    ...missing.map((d) => `- ${DOCUMENT_LABELS[d]}`),
    'Thank you.'
  ].join('\n')
}
