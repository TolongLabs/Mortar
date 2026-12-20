import type { EspaDetailKey, FlowAction, FlowCard } from './types'

/** One thing Mortar needs from a person. `open` means a screen is needed: the booking's flow page, at that card. */
export interface Need {
  kind: 'fields' | 'yes' | 'file' | 'open'
  action: FlowAction
  label: string
  fields?: EspaDetailKey[] | ['paidSen']
}

const YES: ReadonlySet<string> = new Set(['option_waiting', 'key_into_hims', 'buyer_not_ready'])
const FILE: ReadonlySet<string> = new Set(['papers_missing', 'bank_wants_more'])
const GROUPS = [
  ['Buyer details', 'buyer.'],
  ['Witness details', 'witness.']
] as const

/** What this card needs from a person, read from the card alone (no second rule engine). Empty means nothing. */
export function needsFrom(card: FlowCard): Need[] {
  const b = card.button
  switch (card.id) {
    case 'espa_details_missing':
      return GROUPS.flatMap(([label, prefix]) => {
        const fields = (card.missingDetails ?? []).filter((k) => k.startsWith(prefix))
        return fields.length ? [{ kind: 'fields' as const, action: 'save_espa_details' as const, label, fields }] : []
      })
    case 'option_needs_amount':
      return [
        { kind: 'fields', action: 'record_option', label: b?.label ?? 'Enter Amount By Hand', fields: ['paidSen'] }
      ]
    case 'signing_waiting':
      return card.signers?.some((s) => s.signedOn === null)
        ? [{ kind: 'open', action: 'open_case', label: 'Tick Who Signed' }]
        : []
    case 'spa_review':
      return b ? [{ kind: 'open', action: b.action, label: b.label }] : []
    case 'signed_check':
      if (b?.action === 'confirm_signed') return [{ kind: 'yes', action: b.action, label: b.label }]
      return b ? [{ kind: 'file', action: b.action, label: b.label }] : []
    default:
      if (!b) return []
      return [
        { kind: YES.has(card.id) ? 'yes' : FILE.has(card.id) ? 'file' : 'open', action: b.action, label: b.label }
      ]
  }
}

/** Keeps the needs this person may act on: those whose action is among their `actions` for the card. */
export function filterNeeds(needs: Need[], actions: { id: string }[]): Need[] {
  const ids = new Set(actions.map((a) => a.id))
  // The signing card has no main button; a person who may tick signers may open it.
  if (ids.has('tick_signer')) ids.add('open_case')
  return needs.filter((n) => ids.has(n.action))
}
