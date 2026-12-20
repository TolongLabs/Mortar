import type { Booking } from '../types'
import type {
  EspaBuyerDetails,
  EspaDetailKey,
  EspaGroups,
  EspaItem,
  EspaWitnessDetails,
  FlowOffer,
  FlowRecord,
  NameUnitCheck,
  SpaFields
} from './types'

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ')
const unitOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .replace(/^0+(?=\d)/, '')

const BUYER_KEYS = ['address', 'postcode', 'city', 'state', 'country', 'citizenship', 'race'] as const
const WITNESS_KEYS = ['name', 'ic', 'mobile', 'email'] as const

export const ESPA_DETAIL_LABELS: Record<EspaDetailKey, string> = {
  'buyer.address': 'Buyer Address',
  'buyer.postcode': 'Buyer Postcode',
  'buyer.city': 'Buyer City',
  'buyer.state': 'Buyer State',
  'buyer.country': 'Buyer Country',
  'buyer.citizenship': 'Buyer Citizenship',
  'buyer.race': 'Buyer Race',
  'witness.name': 'Witness Name',
  'witness.ic': 'Witness IC Or Passport',
  'witness.mobile': 'Witness Mobile',
  'witness.email': 'Witness Email'
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null)

export function latestEspaDetails(records: FlowRecord[]): { buyer: EspaBuyerDetails; witness: EspaWitnessDetails } {
  const rec = records.reduce<Extract<FlowRecord, { kind: 'espa_details' }> | undefined>(
    (a, r) => (r.kind === 'espa_details' && (a === undefined || r.createdAt >= a.createdAt) ? r : a),
    undefined
  )
  const b = rec?.buyer as Partial<Record<keyof EspaBuyerDetails, unknown>> | undefined
  const w = rec?.witness as Partial<Record<keyof EspaWitnessDetails, unknown>> | undefined
  return {
    buyer: {
      address: text(b?.address),
      postcode: text(b?.postcode),
      city: text(b?.city),
      state: text(b?.state),
      country: text(b?.country),
      citizenship: text(b?.citizenship),
      race: text(b?.race)
    },
    witness: {
      name: text(w?.name),
      ic: text(w?.ic),
      mobile: text(w?.mobile),
      email: text(w?.email)
    }
  }
}

const ALL_KEYS: EspaDetailKey[] = [
  ...BUYER_KEYS.map((k) => `buyer.${k}` as const),
  ...WITNESS_KEYS.map((k) => `witness.${k}` as const)
]
export const ESPA_KEYS: readonly EspaDetailKey[] = ALL_KEYS

type TickRecord = Extract<FlowRecord, { kind: 'espa_tick' }>

/** The newest `espa_tick` of a key (a later row wins a tie), or undefined. */
export function latestEspaTick(records: FlowRecord[], key: EspaDetailKey): TickRecord | undefined {
  let found: TickRecord | undefined
  for (const r of records)
    if (r.kind === 'espa_tick' && r.key === key && (!found || r.createdAt >= found.createdAt)) found = r
  return found
}

/** The value one key holds in the newest `espa_details` row. */
export function espaValue(records: FlowRecord[], key: EspaDetailKey): string | null {
  const d = latestEspaDetails(records)
  const [g, k] = key.split('.') as ['buyer' | 'witness', string]
  return (d[g] as unknown as Record<string, string | null>)[k]
}

/** The 11 details with their state: the newest tick of a key decides, and a stored value with no tick is a person's older hand entry. */
export function espaItems(records: FlowRecord[]): EspaItem[] {
  return ALL_KEYS.map((key) => {
    const value = espaValue(records, key)
    const tick = latestEspaTick(records, key)
    const state: EspaItem['state'] =
      value === null ? (tick?.requested ? 'requested' : 'not_found') : tick && !tick.ticked ? 'todo' : 'ticked'
    return {
      key,
      label: ESPA_DETAIL_LABELS[key],
      value,
      state,
      by: state === 'not_found' ? null : (tick?.by ?? 'person'),
      documentId: state === 'not_found' ? null : (tick?.documentId ?? null)
    }
  })
}

/** Every detail that is not ticked (to do, not found or requested), in declared key order. */
export function espaMissing(records: FlowRecord[]): EspaDetailKey[] {
  return espaItems(records)
    .filter((i) => i.state !== 'ticked')
    .map((i) => i.key)
}

/** Compares what a paper says with the booking. one wrong field is `mismatch`; `match` needs both name and unit to agree, one alone stays `unverified`. */
export function nameUnitCheck(booking: Booking, read: { name?: string | null; unit?: string | null }): NameUnitCheck {
  const checks: boolean[] = []
  if (read.name && words(read.name)) checks.push(words(read.name) === words(booking.buyer.name))
  if (read.unit && unitOf(read.unit)) checks.push(unitOf(read.unit) === unitOf(booking.unit))
  if (checks.length === 0) return 'unverified'
  if (!checks.every(Boolean)) return 'mismatch'
  return checks.length === 2 ? 'match' : 'unverified'
}

/** The eSPA details fields, from confirmed data only, and what Legal must look at first. */
export function spaChecks(i: { booking: Booking; offer: FlowOffer; records: FlowRecord[] }): {
  fields: SpaFields
  problems: ('name_unit' | 'amount_over_price')[]
  groups: EspaGroups
  missing: EspaDetailKey[]
  items: EspaItem[]
} {
  const { booking, offer, records } = i
  const problems: ('name_unit' | 'amount_over_price')[] = []
  if (offer.nameUnit === 'mismatch') problems.push('name_unit')
  if (offer.amountRm !== null && offer.amountRm > booking.priceRm) problems.push('amount_over_price')
  const details = latestEspaDetails(records)
  return {
    fields: {
      bookingId: booking.id,
      buyerName: booking.buyer.name,
      unit: booking.unit,
      priceRm: booking.priceRm,
      bank: offer.bank,
      loanAmountRm: offer.amountRm
    },
    problems,
    groups: {
      buyer: {
        name: booking.buyer.name,
        phone: booking.buyer.phone,
        ic: booking.buyer.ic,
        ...details.buyer
      },
      witness: details.witness,
      sale: {
        firstNamedBuyer: booking.buyer.name,
        financing: booking.financing === 'cash' ? 'cash' : 'loan',
        priceRm: booking.priceRm
      },
      unit: {
        unit: booking.unit,
        project: booking.project
      },
      fromProjectRecords: ['spaDate', 'developerDiscount', 'pricePerSqm', 'schedules']
    },
    missing: espaMissing(records),
    items: espaItems(records)
  }
}
