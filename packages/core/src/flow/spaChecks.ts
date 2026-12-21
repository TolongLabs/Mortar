import type { Booking } from '../types'
import type {
  EspaBuyerDetails,
  EspaDetailKey,
  EspaGroups,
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

function latestEspaDetails(records: FlowRecord[]): { buyer: EspaBuyerDetails; witness: EspaWitnessDetails } {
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

/** Every null or blank Buyer and Witness field of the latest `espa_details` record, in declared key order. */
export function espaMissing(records: FlowRecord[]): EspaDetailKey[] {
  const { buyer, witness } = latestEspaDetails(records)
  const missing: EspaDetailKey[] = []
  for (const k of BUYER_KEYS) {
    if (buyer[k] === null) missing.push(`buyer.${k}`)
  }
  for (const k of WITNESS_KEYS) {
    if (witness[k] === null) missing.push(`witness.${k}`)
  }
  return missing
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
    missing: espaMissing(records)
  }
}
