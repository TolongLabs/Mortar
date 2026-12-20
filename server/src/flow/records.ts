/**
 * Stored flow rows <-> the core `FlowRecord`. `data` keeps ids, numbers, dates, enums and short staff
 * notes; nothing here ever holds draft text or document text. The one exception is `espa_details`, which
 * holds the buyer's and the witness's personal details (address, citizenship, race, witness IC and contact):
 * never log it, never put it in an error, and every value in it is a known value for AI masking.
 */
import type {
  EspaBuyerDetails,
  EspaDetailKey,
  EspaTickState,
  EspaWitnessDetails,
  FlowOffer,
  FlowRecord,
  IsoDate,
  IsoDateTime,
  OfferChoice,
  Signer
} from '@mortar/core'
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
  buyer?: Partial<EspaBuyerDetails>
  witness?: Partial<EspaWitnessDetails>
  by?: string
  key?: EspaDetailKey
  ticked?: boolean
  requested?: boolean
  prev?: Partial<EspaTickState> | null
  prevDetailsId?: string | null
  isUndo?: boolean
  who: Signer
  on: IsoDate
  paidSen?: number | null
  slipDocumentIds?: string[]
  slipDate?: IsoDate | null
  reference?: string | null
  endsOn?: IsoDate | null
  optionId?: string
}

const str = (v: unknown) => (typeof v === 'string' ? v : null)
// A stored detail that is not text reads as missing.
const buyerOf = (o: Partial<EspaBuyerDetails> | undefined): EspaBuyerDetails => ({
  address: str(o?.address),
  postcode: str(o?.postcode),
  city: str(o?.city),
  state: str(o?.state),
  country: str(o?.country),
  citizenship: str(o?.citizenship),
  race: str(o?.race)
})
const witnessOf = (o: Partial<EspaWitnessDetails> | undefined): EspaWitnessDetails => ({
  name: str(o?.name),
  ic: str(o?.ic),
  mobile: str(o?.mobile),
  email: str(o?.email)
})

const tickStateOf = (o: Partial<EspaTickState>): EspaTickState => ({
  ticked: o.ticked === true,
  by: o.by === 'mortar' ? 'mortar' : 'person',
  documentId: str(o.documentId),
  requested: o.requested === true
})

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
    case 'espa_details':
      return { ...base, kind: 'espa_details', buyer: buyerOf(d.buyer), witness: witnessOf(d.witness) }
    case 'espa_tick':
      return {
        ...base,
        kind: 'espa_tick',
        key: d.key as EspaDetailKey,
        ticked: d.ticked === true,
        by: d.by === 'mortar' ? 'mortar' : 'person',
        documentId: str(d.documentId),
        requested: d.requested === true,
        prev: d.prev ? tickStateOf(d.prev) : null,
        prevDetailsId: str(d.prevDetailsId),
        ...(d.isUndo ? { isUndo: true } : {})
      }
    case 'buyer_ready':
      return { ...base, kind: 'buyer_ready', by: d.by ?? '' }
    case 'signer_signed':
      return { ...base, kind: 'signer_signed', who: d.who, on: d.on, source: 'ticked', by: d.by ?? '' }
    case 'signer_unticked':
      return { ...base, kind: 'signer_unticked', who: d.who, by: d.by ?? '' }
    case 'option':
      return {
        ...base,
        kind: 'option',
        paidSen: typeof d.paidSen === 'number' ? d.paidSen : null,
        slipDocumentIds: Array.isArray(d.slipDocumentIds) ? d.slipDocumentIds.filter((x) => typeof x === 'string') : [],
        slipDate: (str(d.slipDate) as IsoDate | null) ?? null,
        reference: str(d.reference),
        endsOn: (str(d.endsOn) as IsoDate | null) ?? null,
        by: d.by ?? ''
      }
    case 'option_confirmed':
      return {
        ...base,
        kind: 'option_confirmed',
        optionId: String(d.optionId ?? ''),
        paidSen: Number(d.paidSen ?? 0),
        by: d.by ?? ''
      }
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
    case 'espa_details':
      data = { buyer: record.buyer, witness: record.witness }
      break
    case 'espa_tick':
      data = {
        key: record.key,
        ticked: record.ticked,
        by: record.by,
        documentId: record.documentId,
        requested: record.requested,
        prev: record.prev,
        prevDetailsId: record.prevDetailsId,
        ...(record.isUndo ? { isUndo: true } : {})
      }
      break
    case 'buyer_ready':
      data = { by: record.by }
      break
    case 'signer_signed':
      data = { who: record.who, on: record.on, source: record.source, by: record.by }
      break
    case 'signer_unticked':
      data = { who: record.who, by: record.by }
      break
    case 'option':
      data = {
        paidSen: record.paidSen,
        slipDocumentIds: record.slipDocumentIds,
        slipDate: record.slipDate,
        reference: record.reference,
        endsOn: record.endsOn,
        by: record.by
      }
      break
    case 'option_confirmed':
      data = { optionId: record.optionId, paidSen: record.paidSen, by: record.by }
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
