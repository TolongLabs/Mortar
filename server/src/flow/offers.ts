/**
 * Reading an offer's terms from a letter's text with the script rules (`offerTerms`), shared by the upload
 * hook and, later, the email route. The terms come from rules only; AI readings are added by the email route.
 * Only numbers, dates and enums leave this module: no text, name or IC is stored or logged.
 */
import { nameUnitCheck, offerTerms } from '@mortar/core'
import type { Booking, FlowOffer, Reading } from '@mortar/core'
import type { Database } from '../../db/index'
import { flowId, sameBank, toStored } from './records'

export interface OfferRowInput {
  booking: Booking
  documentId: string | null
  text: string
  /** The script reader's findings for the same text (bank, name, unit). */
  reading: Pick<Reading, 'bank' | 'name' | 'unit'>
  /** Banks this booking has applied to, for matching the letter's bank. */
  banks: string[]
  /**
   * The bank of the application the document decision matched, when the caller knows it. When the
   * readings (the letter's first named bank, the labelled bank and this bank) disagree, the offer's
   * bank stays empty so a person is asked, instead of guessing.
   */
  matchedBank?: string
  source: FlowOffer['source']
  createdBy: string
  receivedAt: string
}

/** The terms and checks for one offer, ready to store; the id is given by the caller. */
export function offerFromText(i: OfferRowInput): Omit<FlowOffer, 'id'> {
  const terms = offerTerms(i.text, i.banks)
  const readings = [terms.bank, i.reading.bank?.value ?? null, i.matchedBank ?? null]
    .map((v) => v?.trim())
    .filter((v): v is string => !!v)
  const first = readings[0]
  const agree = first !== undefined && readings.every((v) => sameBank(v, first))
  return {
    bank: agree
      ? i.matchedBank?.trim() || first || ''
      : readings.length === 0 && i.banks.length === 1
        ? i.banks[0]
        : '',
    amountRm: terms.amountRm,
    ratePct: terms.ratePct,
    monthlyRm: terms.monthlyRm,
    acceptBy: terms.acceptBy,
    nameUnit: nameUnitCheck(i.booking, { name: i.reading.name?.value ?? null, unit: i.reading.unit?.value ?? null }),
    documentId: i.documentId,
    aiRead: [],
    source: i.source,
    receivedAt: i.receivedAt as FlowOffer['receivedAt']
  }
}

/** Writes one offer row for a filed letter of offer, unless this document already has one. Returns whether it wrote. */
export async function recordOfferRow(db: Database, i: OfferRowInput): Promise<boolean> {
  if (!db.flow) return false
  if (i.documentId) {
    const have = await db.flow.list(i.booking.id)
    if (have.some((r) => r.kind === 'offer' && r.data.documentId === i.documentId)) return false
  }
  const id = flowId()
  const offer = { id, ...offerFromText(i) }
  await db.flow.insert(
    toStored(
      i.booking.id,
      { kind: 'offer', id, createdAt: i.receivedAt as FlowOffer['receivedAt'], offer },
      i.createdBy
    )
  )
  return true
}
