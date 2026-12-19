/**
 * Masks the personal parts of a Jev state before it leaves the process. The
 * masking function is injected (the server passes `maskForAi`) because it
 * lives in the server package, which depends on this one.
 */
export interface KnownValue {
  kind: 'name' | 'ic' | 'phone' | 'address'
  value: string
}
export type MaskText = (text: string, known: KnownValue[]) => { masked: string }

/** State keys that hold free text typed by people. */
const FREE_TEXT = new Set(['body', 'query'])
const SENDER = '[SENDER]'

function collectSenderNames(value: unknown, out: Set<string>): void {
  if (Array.isArray(value)) value.forEach((item) => collectSenderNames(item, out))
  else if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'sender_name' && typeof item === 'string' && item.trim()) out.add(item.trim())
      else collectSenderNames(item, out)
    }
  }
}

/**
 * A copy of `state` where every message body and query is masked, and every
 * sender name is replaced (`sender_role` already says who wrote it). Sender
 * names also count as known names, so one repeated inside a body is masked too.
 */
export function maskJevState<T>(state: T, mask: MaskText, known: KnownValue[]): T {
  const senders = new Set<string>()
  collectSenderNames(state, senders)
  const allKnown = [...known, ...[...senders].map((value): KnownValue => ({ kind: 'name', value }))]
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk)
    if (value === null || typeof value !== 'object') return value
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        if (key === 'sender_name') return [key, SENDER]
        if (FREE_TEXT.has(key) && typeof item === 'string') return [key, item ? mask(item, allKnown).masked : item]
        return [key, walk(item)]
      })
    )
  }
  return walk(state) as T
}
