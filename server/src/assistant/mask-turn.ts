/**
 * One request's masking for Ask Mortar AI. Everything the model reads (the
 * question, the history, every tool result) goes through `mask`. What it writes
 * comes back two ways: what a person will see (its answer, a proposal's words)
 * goes through `restore`, which gives back names and nothing else; a read tool's
 * arguments and a proposal's record ids go through `unmask`, because they are
 * matched against real values and never shown as written. The map from placeholder to real value lives here, for one
 * request, and is never sent anywhere.
 *
 * `maskForAi` numbers its placeholders from 1 on every call, so this keeps a
 * second, request-wide numbering and rewrites each call's tokens onto it: the
 * same person is the same token in round one and round three.
 */
import { BANKS, KNOWN_BANKS } from '@mortar/core'
import type { Booking, Message, LoanApplication } from '@mortar/core'
import { maskForAi, type KnownValue } from '../documents/mask'

export const TOKEN = /\[([A-Z]+)_\d+\]/g
export const TOKEN_KINDS = ['IC', 'NAME', 'PHONE', 'ADDR', 'AMOUNT', 'ACCOUNT', 'EMAIL', 'REF']
const KIND = TOKEN_KINDS.join('|')
/** The longest bracketed word read as a kind, invented ones included. A longer one is ordinary text. */
export const MAX_KIND = 16
/**
 * A token as a model may write it back, near misses included: any letter case,
 * `NAME\_1`, no closing bracket, and `[NAME 1]` when both brackets are there.
 */
export const WRITTEN_TOKEN = new RegExp(
  `\\[[A-Z]{1,${MAX_KIND}}\\\\?_\\d+\\]?|\\[(?:${KIND}) \\d+\\]|(?:${KIND})\\\\?_\\d+`,
  'gi'
)
/** Letters run into a bare token make it part of a word ("public_2026"), unless it is in capitals, as Mortar writes. */
export const inAWord = (token: string, before: string) =>
  !token.startsWith('[') && /[a-z]/i.test(before) && token !== token.toUpperCase()
/** Replaces every written token in `text`; `before` is the character just ahead of it. */
export const replaceTokens = (text: string, replace: (token: string) => string, before = '') =>
  text.replace(WRITTEN_TOKEN, (token, at: number) => (inAWord(token, text[at - 1] ?? before) ? token : replace(token)))
/** A phone number however its digits are parted: from a leading 0 or 60, nine digits or more. */
const PHONE_SHAPED = /(?<!\d)(?:0|6[\s().\u2010-\u2015\u2212-]*0)(?:[\s().\u2010-\u2015\u2212-]*\d){8}/
/** A booking id in its valid form (guardrails.ts), with any hyphen: its digits are no one's private number. */
const BOOKING_REF = /BK[-\u2010-\u2013]\d{3,6}(?!-?\d)/gi
/** A masker token for anything but a name or an amount. */
const PRIVATE_KIND = /\[(?!NAME_|AMOUNT_)[A-Z]+_\d+\]/
/** Never readable, even when a project, bank or law firm field holds one. */
const ALWAYS_HIDDEN = new Set(['IC', 'PHONE', 'EMAIL', 'ACCOUNT'])
/** The arguments that name a record. They are matched against the scoped snapshot, never shown as written. */
const RECORD_IDS = new Set(['bookingId', 'taskId', 'eventId'])
/** "Mark every stalled booking" opens with a request, not with a person called Mark. */
const MARK = /^\s*(?:please\s+)?mark(?=\s+(?:all|both|each|every|it|that|the|them|these|this|those|my|our|BK-\d+)\b)/i
/** The words of `ballInCourt`'s own phrases. In Title Case the masker reads them as people. */
const WAIT_WORDS =
  /\b(?:a|after|be|booking|closed|collected|concern|decide|decision|documents|financing|for|from|get|has|is|nothing|on|papers|rejection|release|review|schedule|sent|settle|shortfall|submitted|the|their|to)\b/gi
/**
 * A booking's `waiting on` line with those words in lower case and no colon, since `buyer:` labels a name to the masker.
 * A bank's or a paper's name keeps its capitals.
 */
export const plainWaits = (text: string) =>
  text.replace(
    /(; waiting on \w+): ([^;\n]+)/g,
    (_, who: string, what: string) => `${who}, ${what.replace(WAIT_WORDS, (word) => word.toLowerCase())}`
  )
/** The first private-use character: stands in for a token while the masker reads the text around it. */
const HELD = 0xe000
/** A long tool result is masked a few lines at a time, for speed. A line is never cut, so no name or number is. */
const PIECE = 3000

/** Never a bank as staff typed it: that field can hold a banker's name too. */
const BANK_NAMES = [...KNOWN_BANKS, ...BANKS].map((bank) => bank.toLowerCase())
const MONTH = /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)$/
/** Whether the word at `at` is written as a month: beside a day or a year, or after a word such as "since". */
const isDated = (text: string, at: number, token: string) =>
  /(?:\d(?:st|nd|rd|th)?|\b(?:in|since|until|till|during|last|next|this|early|mid|late)) ?$/i.test(text.slice(0, at)) ||
  /^,? ?\d/.test(text.slice(at + token.length))

/** Mortar's desks, which the masker reads as people: "Legal Admin" loses only its second word. */
const DESKS = ['Sales Admin', 'Loan Admin', 'Legal Admin', 'Admin']

export function createTurnMask(safeTerms: Iterable<string> = []) {
  const known: KnownValue[] = []
  const learned = new Set<string>()
  const toToken = new Map<string, string>()
  const toReal = new Map<string, string>()
  const counts: Record<string, number> = {}
  // Projects, banks and law firms are not personal and read as names to the masker; the model needs them as they are.
  const safe = new Set([...DESKS, ...safeTerms].map((t) => t.trim().toLowerCase()))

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

  /** Whether the guess at `at` is only part of a listed bank's name written there in full: "Muda" in "Sri Muda Bank". */
  const inBankName = (text: string, at: number, token: string, real: string) =>
    BANK_NAMES.some((name) => {
      const from = ` ${name} `.indexOf(` ${real.toLowerCase()} `)
      if (from < 0) return false
      const [before, after] = [name.slice(0, from), name.slice(from + real.length)]
      const left = text.slice(0, at).toLowerCase()
      const right = text.slice(at + token.length).toLowerCase()
      return (
        left.endsWith(before) &&
        right.startsWith(after) &&
        !/[\p{L}\p{N}\]]$/u.test(left.slice(0, left.length - before.length)) &&
        !/^[\p{L}\p{N}]/u.test(right.slice(after.length))
      )
    })

  const unmask = (text: string) => text.replace(TOKEN, (t) => toReal.get(t) ?? t)

  /**
   * The value a person may see for a token, or null. Only a name comes back (an amount never gets a token), and not
   * one that holds a number or another private detail, or could itself join into a token: a sender or banker field
   * can hold anything.
   */
  const restore = (written: string): string | null => {
    const token = written
      .toUpperCase()
      .replace(/[[\]\\]/g, '')
      .replace(' ', '_')
    const real = token.startsWith('NAME_') ? toReal.get(`[${token}]`) : undefined
    if (real === undefined || /[[\]_]|(?:\d\D*){5}/.test(real)) return null
    return PRIVATE_KIND.test(maskForAi(real).masked) ? null : real
  }

  /**
   * `caseNamesOnly` is for lines Mortar wrote itself: a name guessed there is an ordinary word ("Sept",
   * "The Loan"), so only people taught from a case get a token. ICs, phones and the rest are unchanged.
   */
  const mask = (text: string, caseNamesOnly = false): string => {
    return pieces(text)
      .map((piece) => {
        // A token already issued stands aside, or this call's own [NAME_1] would be read as it.
        const issued: string[] = []
        const held = piece.replace(TOKEN, (t) => (toReal.has(t) ? String.fromCharCode(HELD + issued.push(t) - 1) : t))
        const { masked, placeholders } = maskForAi(held, known, Infinity)
        const fresh = masked.replace(TOKEN, (t, kind: string, at: number) => {
          const real = placeholders[t]
          if (real === undefined) return t
          // Amounts are not personal and the model compares them, so they stay readable.
          if (kind === 'AMOUNT') return real
          if (kind === 'NAME' && MONTH.test(real) && !isCaseName(real) && isDated(masked, at, t)) return real
          if (safe.has(real.toLowerCase()) && !ALWAYS_HIDDEN.has(kind) && !isPerson(real)) return real
          if (kind === 'NAME' && !isCaseName(real) && inBankName(masked, at, t, real)) return real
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
  }

  /**
   * Whether a title types out a contact detail or a number. Read on its own, so it cannot issue a token that the
   * same title then asks for.
   */
  const typesPrivate = (title: string): boolean => {
    // The masker reads "lot" and all after it as an address, but in a title it is a unit like any other.
    const text = title
      .normalize('NFKC')
      .replace(BOOKING_REF, 'booking')
      .replace(/\blot\b/gi, 'unit')
    const found = Object.entries(maskForAi(text, known, Infinity).placeholders)
    return (
      PHONE_SHAPED.test(text) ||
      found.some(([token, real]) => PRIVATE_KIND.test(token) && !safe.has(real.toLowerCase()))
    )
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
    mask,
    /** `mask` for what a person asked: "Mark every stalled booking" opens with a request, unless a Mark is on the case. */
    maskAsked: (text: string, caseNamesOnly = false): string => {
      const word = isCaseName('mark') ? undefined : MARK.exec(text)?.[0].slice(-4)
      if (!word) return mask(text, caseNamesOnly)
      return mask(text.replace(word, 'mark'), caseNamesOnly).replace('mark', word)
    },
    restore,
    /**
     * A proposal's arguments as they may be stored, or null when one holds a token a person may not see, or its
     * title types out a contact detail or a number.
     */
    restoreProposal(args: Record<string, unknown>): Record<string, unknown> | null {
      const ids = Object.entries(args).filter(([key]) => RECORD_IDS.has(key))
      const words = Object.entries(args).filter(([key]) => !RECORD_IDS.has(key))
      let refused = typeof args.title === 'string' && typesPrivate(args.title)
      const shown = deep(Object.fromEntries(words), (text) =>
        replaceTokens(text, (t) => {
          const real = restore(t)
          refused ||= real === null
          return real ?? t
        })
      )
      return refused ? null : { ...shown, ...deep(Object.fromEntries(ids), unmask) }
    },
    /** For a read tool only. A token this request never issued (one the model made up) is left as written. */
    unmask,
    /** `unmask` on every string inside a tool call's arguments. */
    unmaskDeep: <T>(value: T): T => deep(value, unmask)
  }
}
