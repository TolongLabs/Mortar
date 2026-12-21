/**
 * One request's masking for Ask Mortar AI. Everything the model reads (the
 * question, the history, every tool result) goes through `mask`; everything it
 * writes that we act on (its answer, the arguments of its tool calls) goes
 * through `unmask`. The map from placeholder to real value lives here, for one
 * request, and is never sent anywhere.
 *
 * `maskForAi` numbers its placeholders from 1 on every call, so this keeps a
 * second, request-wide numbering and rewrites each call's tokens onto it: the
 * same person is the same token in round one and round three.
 */
import type { Booking, Message, LoanApplication } from '@mortar/core'
import { maskForAi, type KnownValue } from '../documents/mask'

const TOKEN = /\[([A-Z]+)_\d+\]/g
/** `maskForAi` cuts its output at 4,000 characters, so a long tool result is masked in pieces. */
const PIECE = 3000

export function createTurnMask(safeTerms: Iterable<string> = []) {
  const known: KnownValue[] = []
  const learned = new Set<string>()
  const toToken = new Map<string, string>()
  const toReal = new Map<string, string>()
  const counts: Record<string, number> = {}
  // Projects, banks and law firms are not personal and read as names to the masker; the model needs them as they are.
  const safe = new Set([...safeTerms].map((t) => t.trim().toLowerCase()))

  const learn = (kind: KnownValue['kind'], value: string | undefined) => {
    const v = value?.trim()
    if (!v || learned.has(`${kind}\0${v}`)) return
    learned.add(`${kind}\0${v}`)
    known.push({ kind, value: v })
  }

  const pieces = (text: string): string[] => {
    const out: string[] = []
    for (let i = 0; i < text.length;) {
      let end = Math.min(i + PIECE, text.length)
      const cut = text.lastIndexOf('\n', end)
      if (end < text.length && cut > i) end = cut
      else if (end < text.length) {
        // One very long line: cut after a full stop, or else between two words, never inside a number.
        // shortcut: with no full stop, a name on the cut can lose its second half; upgrade if one ever appears.
        const line = text.slice(i, end)
        const stop = Math.max(line.lastIndexOf('. '), line.search(/\p{L} \p{L}+[^\p{L}]*$/u))
        if (stop > 0) end = i + stop + 1
      }
      out.push(text.slice(i, end))
      i = end
    }
    return out
  }

  const unmask = (text: string) => text.replace(TOKEN, (t) => toReal.get(t) ?? t)

  return {
    /** Teach the masker one booking: the buyer, and every other person named on the case. */
    learnBooking(booking: Booking, messages: readonly Message[], applications: readonly LoanApplication[]) {
      learn('name', booking.buyer.name)
      learn('ic', booking.buyer.ic)
      learn('phone', booking.buyer.phone)
      for (const staff of [booking.salesOwner, booking.loanOwner]) learn('name', staff)
      for (const m of messages) learn('name', m.senderName)
      for (const a of applications) learn('name', a.banker)
    },
    mask(text: string): string {
      return pieces(text)
        .map((piece) => {
          const { masked, placeholders } = maskForAi(piece, known)
          return masked.replace(TOKEN, (t, kind: string) => {
            const real = placeholders[t]
            if (real === undefined) return t
            // Amounts are not personal and the model compares them, so they stay readable.
            if (kind === 'AMOUNT' || safe.has(real.toLowerCase())) return real
            const key = `${kind}\0${real}`
            let token = toToken.get(key)
            if (!token) {
              counts[kind] = (counts[kind] ?? 0) + 1
              token = `[${kind}_${counts[kind]}]`
              toToken.set(key, token)
              toReal.set(token, real)
            }
            return token
          })
        })
        .join('\n')
    },
    /** A token this request never issued (one the model made up) is left as written. */
    unmask,
    /** `unmask` on every string inside a tool call's arguments. */
    unmaskDeep<T>(value: T): T {
      const walk = (v: unknown): unknown =>
        typeof v === 'string'
          ? unmask(v)
          : Array.isArray(v)
            ? v.map(walk)
            : v && typeof v === 'object'
              ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
              : v
      return walk(value) as T
    }
  }
}
