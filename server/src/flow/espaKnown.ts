/**
 * The eSPA details a person saved (`espa_details` rows) as known values for AI masking, so a typed question
 * or a scanned paper holding one of them is masked before any model sees it. Every row counts, not only the
 * latest, because an older value can still sit on a paper. Country, state and city are left out: single
 * common words like "Malaysia" would mask whole bank letters, and alone they identify nobody. Mortar never
 * puts race or citizenship into a prompt; they are here only so a copy somebody typed or scanned is masked.
 */
import type { StoredFlowRecord } from '../../db/flow'
import type { KnownValue } from '../documents/mask'

const PLAN: [group: 'buyer' | 'witness', field: string, kind: KnownValue['kind']][] = [
  ['buyer', 'address', 'address'],
  ['buyer', 'postcode', 'address'],
  ['buyer', 'citizenship', 'address'],
  ['buyer', 'race', 'address'],
  ['witness', 'name', 'name'],
  ['witness', 'ic', 'ic'],
  ['witness', 'mobile', 'phone'],
  ['witness', 'email', 'address']
]

export function espaKnownValues(rows: StoredFlowRecord[]): KnownValue[] {
  const out: KnownValue[] = []
  for (const row of rows) {
    if (row.kind !== 'espa_details') continue
    for (const [group, field, kind] of PLAN) {
      const value = (row.data[group] as Record<string, unknown> | null | undefined)?.[field]
      if (typeof value !== 'string' || !value.trim()) continue
      // A passport number has fewer than 6 digits, so the IC masker would skip it: mask it as plain text.
      out.push({ kind: kind === 'ic' && value.replace(/\D/g, '').length < 6 ? 'address' : kind, value })
    }
  }
  return out
}
