/**
 * Stored flow rows <-> the core `FlowRecord`. `data` keeps ids, numbers, dates, enums and short staff
 * notes only; nothing here ever holds draft text, an IC, a phone number or document text.
 */
import type { FlowOffer, FlowRecord, IsoDate, IsoDateTime, OfferChoice } from '@mortar/core'
import type { StoredFlowRecord } from '../../db/flow'
import { newId } from '../util'

/** What `data` holds, by kind; every field is optional because only its own kind's fields are written. */
interface StoredData {
  bank: string
  banker: string
  bankerEmail?: string | null
  amountRm?: number | null
  ratePct?: number | null
  monthlyRm?: number | null
  acceptBy?: IsoDate | null
  nameUnit?: FlowOffer['nameUnit']
  documentId?: string | null
  aiRead?: FlowOffer['aiRead']
  source?: FlowOffer['source']
  receivedAt?: IsoDateTime
  offerId?: string | null
  choice: OfferChoice
  until?: IsoDate | null
  note?: string | null
  verdict: 'approved' | 'sent_back' | 'resent'
}

export function toFlowRecord(row: StoredFlowRecord): FlowRecord {
  // The row's `data` was checked when written; a field missing from an older row reads as not found.
  const d = row.data as unknown as StoredData
  const base = { id: row.id, createdAt: row.createdAt as IsoDateTime }
  switch (row.kind) {
    case 'bank_draft':
      return { ...base, kind: 'bank_draft', bank: d.bank, banker: d.banker, bankerEmail: d.bankerEmail ?? null }
    case 'offer':
      return {
        ...base,
        kind: 'offer',
        offer: {
          id: row.id,
          bank: d.bank,
          amountRm: d.amountRm ?? null,
          ratePct: d.ratePct ?? null,
          monthlyRm: d.monthlyRm ?? null,
          acceptBy: d.acceptBy ?? null,
          nameUnit: d.nameUnit ?? 'unverified',
          documentId: d.documentId ?? null,
          aiRead: d.aiRead ?? [],
          source: d.source ?? 'staff',
          receivedAt: (d.receivedAt ?? row.createdAt) as IsoDateTime
        }
      }
    case 'offer_decision':
      return {
        ...base,
        kind: 'offer_decision',
        offerId: d.offerId ?? null,
        choice: d.choice,
        ...(d.until ? { until: d.until as IsoDate } : {}),
        ...(d.note ? { note: d.note } : {})
      }
    case 'spa_draft_review':
      return { ...base, kind: 'spa_draft_review', verdict: d.verdict, ...(d.note ? { note: d.note } : {}) }
  }
}

/** The stored form of a core record. The id is the record's own, so an offer's id is its row id. */
export function toStored(bookingId: string, record: FlowRecord, createdBy: string): StoredFlowRecord {
  let data: Record<string, unknown>
  switch (record.kind) {
    case 'bank_draft':
      data = { bank: record.bank, banker: record.banker, bankerEmail: record.bankerEmail }
      break
    case 'offer': {
      data = { ...record.offer, id: undefined }
      break
    }
    case 'offer_decision':
      data = { offerId: record.offerId, choice: record.choice, until: record.until ?? null, note: record.note ?? null }
      break
    case 'spa_draft_review':
      data = { verdict: record.verdict, note: record.note ?? null }
      break
  }
  return { id: record.id, bookingId, kind: record.kind, data, createdAt: record.createdAt, createdBy }
}

export const flowId = () => newId('FL')

/** The latest offer of each bank (by `createdAt`, then storage order), oldest bank first. Older rows stay. */
export function latestOffers(records: FlowRecord[]): FlowOffer[] {
  const byBank = new Map<string, FlowOffer>()
  // An offer whose bank could not be read has no key to replace by, so each stays until staff name its bank.
  for (const r of records) if (r.kind === 'offer') byBank.set(r.offer.bank.trim().toLowerCase() || r.offer.id, r.offer)
  return [...byBank.values()]
}

export const sameBank = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
