/**
 * One request's masking for Ask Mortar AI. Everything the model reads (the
 * question, the history, every tool result) goes through `mask`. What it writes
 * comes back two ways: what a person will see (its answer, a proposal) goes
 * through `restore`, which never returns a contact detail or an account number;
 * the arguments of a read tool go through `unmask`, because a search needs the
 * real value. The map from placeholder to real value lives here, for one
 * request, and is never sent anywhere.
 *
 * `maskForAi` numbers its placeholders from 1 on every call, so this keeps a
 * second, request-wide numbering and rewrites each call's tokens onto it: the
 * same person is the same token in round one and round three.
 */
import type { Booking, Message, LoanApplication } from '@mortar/core'
import { maskForAi, type KnownValue } from '../documents/mask'

const TOKEN = /\[([A-Z]+)_\d+\]/g
export const TOKEN_KINDS = ['IC', 'NAME', 'PHONE', 'ADDR', 'AMOUNT', 'ACCOUNT', 'EMAIL', 'REF']
/** A token as a model may write it back: bracketed in any case, or bare in capitals. */
export const WRITTEN_TOKEN = new RegExp(`\\[[A-Za-z]+_\\d+\\]|(?:${TOKEN_KINDS.join('|')})_\\d+`, 'g')
/** Never readable, even when a project, bank or law firm field holds one, and never restored for a person. */
const ALWAYS_HIDDEN = new Set(['IC', 'PHONE', 'EMAIL', 'ACCOUNT'])
/** The masker takes a whole address line, so one can carry a token or an account number with it. */
const CARRIES_PRIVATE =
  /\[[A-Z]+_\d+\]|[\ue000-\uf8ff]|\b(?:account|akaun|a\/c|acct|epf|kwsp|tax|cukai|tin)\b\D{0,20}(?:\d[ -]?){5}/i
/** The first private-use character: stands in for a token while the masker reads the text around it. */
const HELD = 0xe000
/** A long tool result is masked a few lines at a time, for speed. A line is never cut, so no name or number is. */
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
      const cut = text.lastIndexOf('\n', i + PIECE)
      const next = text.indexOf('\n', i + PIECE)
      const end = i + PIECE >= text.length ? text.length : cut > i ? cut : next === -1 ? text.length : next
      out.push(text.slice(i, end))
      i = end
    }
    return out
  }

  /** Whether a guessed name shares a word with a person taught from a case. */
  const isCaseName = (real: string) => {
    const words = (v: string) => v.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    const taught = new Set(known.filter((k) => k.kind === 'name').flatMap((k) => words(k.value)))
    return words(real).some((w) => w && taught.has(w))
  }

  /** A person on the case stays hidden even when a project, bank or law firm has the same name. */
  const isPerson = (real: string) =>
    known.some((k) => k.kind === 'name' && k.value.toLowerCase() === real.trim().toLowerCase())

  const unmask = (text: string) => text.replace(TOKEN, (t) => toReal.get(t) ?? t)

  /** The value a person may see for a token, or null: a hidden kind, or one this request never issued. */
  const restore = (written: string): string | null => {
    const name = written.replace(/[[\]]/g, '').toUpperCase()
    const real = toReal.get(`[${name}]`)
    return real === undefined || ALWAYS_HIDDEN.has(name.split('_')[0]!) || CARRIES_PRIVATE.test(real) ? null : real
  }

  const deep = <T>(value: T, change: (text: string) => string): T => {
    const walk = (v: unknown): unknown =>
      typeof v === 'string'
        ? change(v)
        : Array.isArray(v)
          ? v.map(walk)
          : v && typeof v === 'object'
            ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
            : v
    return walk(value) as T
  }

  return {
    /** Teach the masker one more person, such as the solicitor who recorded an update. */
    learnName: (name: string) => learn('name', name),
    /** Teach the masker one booking: the buyer, and every other person named on the case. */
    learnBooking(booking: Booking, messages: readonly Message[], applications: readonly LoanApplication[]) {
      learn('name', booking.buyer.name)
      learn('ic', booking.buyer.ic)
      learn('phone', booking.buyer.phone)
      for (const staff of [booking.salesOwner, booking.loanOwner]) learn('name', staff)
      for (const m of messages) learn('name', m.senderName)
      for (const a of applications) learn('name', a.banker)
    },
    /**
     * `caseNamesOnly` is for lines Mortar wrote itself: a name guessed there is an ordinary word ("Sept",
     * "The Loan"), so only people taught from a case get a token. ICs, phones and the rest are unchanged.
     */
    mask(text: string, caseNamesOnly = false): string {
      return pieces(text)
        .map((piece) => {
          // A token already issued stands aside, or this call's own [NAME_1] would be read as it.
          const issued: string[] = []
          const held = piece.replace(TOKEN, (t) => (toReal.has(t) ? String.fromCharCode(HELD + issued.push(t) - 1) : t))
          const { masked, placeholders } = maskForAi(held, known, Infinity)
          const fresh = masked.replace(TOKEN, (t, kind: string) => {
            const real = placeholders[t]
            if (real === undefined) return t
            // Amounts are not personal and the model compares them, so they stay readable.
            if (kind === 'AMOUNT') return real
            if (safe.has(real.toLowerCase()) && !ALWAYS_HIDDEN.has(kind) && !isPerson(real)) return real
            if (caseNamesOnly && kind === 'NAME' && !isCaseName(real)) return real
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
          return fresh.replace(/[\ue000-\uf8ff]/g, (c) => issued[c.charCodeAt(0) - HELD] ?? c)
        })
        .join('\n')
    },
    restore,
    /** `restore` on every string of a proposal, or null when any token in it may not be shown. */
    restoreDeep<T>(value: T): T | null {
      let refused = false
      const out = deep(value, (text) =>
        text.replace(WRITTEN_TOKEN, (t) => {
          const real = restore(t)
          refused ||= real === null
          return real ?? t
        })
      )
      return refused ? null : out
    },
    /** For a read tool only. A token this request never issued (one the model made up) is left as written. */
    unmask,
    /** `unmask` on every string inside a tool call's arguments. */
    unmaskDeep: <T>(value: T): T => deep(value, unmask)
  }
}
