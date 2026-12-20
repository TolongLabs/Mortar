import type { EspaDetailKey } from '@mortar/core'

export const BUYER_ITEM_KEYS: readonly EspaDetailKey[] = [
  'buyer.address',
  'buyer.postcode',
  'buyer.city',
  'buyer.state',
  'buyer.country',
  'buyer.citizenship',
  'buyer.race'
]
export const WITNESS_ITEM_KEYS: readonly EspaDetailKey[] = [
  'witness.name',
  'witness.ic',
  'witness.mobile',
  'witness.email'
]

/** No document carries these, so Delete And Request is never offered (plan F5, G4). */
export const HAND_ONLY_KEYS: ReadonlySet<EspaDetailKey> = new Set([
  'buyer.citizenship',
  'buyer.race',
  'witness.mobile',
  'witness.email'
])
