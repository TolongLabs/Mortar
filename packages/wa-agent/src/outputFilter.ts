import type { FilteredReply, KnownValue } from './types'

const HIT = '\uE002'
const MAX_REPLY_CHARS = 1000
// Past this, maskText hides everything. Below it every regex is linear: separators and labels are bounded.
const MAX_MASK_CHARS = 65_536
const MAX_TOTAL_CHARS = 8_000_000
// A run of 3+ single letters split by one separator each: S.A.M.P.L.E or S A M P L E.
const LETTER_RUN = /(?<!\p{L})\p{L}(?!\p{L})(?:[^\p{L}]{1,3}\p{L}(?!\p{L})){2,}/gu
// Words too ordinary to mask inside other words (a name token of these still masks as a whole word).
const INSIDE_SKIP = new Set(['bin', 'binti', 'the', 'and'])
const CONFUSABLES = {
  '\u0430': 'a',
  '\u0435': 'e',
  '\u043e': 'o',
  '\u0440': 'p',
  '\u0441': 'c',
  '\u0445': 'x',
  '\u0443': 'y',
  '\u0456': 'i',
  '\u0458': 'j',
  '\u0455': 's',
  '\u043a': 'k',
  '\u043c': 'm',
  '\u043d': 'h',
  '\u0442': 't',
  '\u0432': 'b',
  '\u03b1': 'a',
  '\u03bf': 'o',
  '\u03b5': 'e',
  '\u03bd': 'v',
  '\u03c1': 'p',
  '\u03b9': 'i',
  '\u03ba': 'k',
  '\u03c4': 't',
  '\u03c5': 'u',
  '\u03c7': 'x',
  '\u03b2': 'b',
  '\u03b7': 'n',
  '\u03bc': 'u'
} as Record<string, string>
const TLDS =
  'com|my|net|org|io|co|me|ly|gl|app|link|xyz|info|biz|sg|ai|dev|gg|cc|to|be|uk|id|au|gov|edu|site|online|shop|store|cloud|digital|website'
// Bounded separators keep every digit rule linear: a failed start costs a few steps, a hit eats the whole run.
const DIGIT_SEP = String.raw`[\s.\-()/_:,;!?'"%&\u2010-\u2015\u2212]{0,8}`
const DIGIT_RUN = new RegExp(String.raw`\d(?:${DIGIT_SEP}\d){7,}`, 'g')
// A kept number must not touch more digits through any separator.
const SEPS = String.raw`[\s.,;:!?'"\-%&/_()\u2010-\u2015\u2212]`
const notTouching = (core: string, flags: string): RegExp =>
  new RegExp(String.raw`(?<!\d${SEPS}{0,8})(?:${core})(?!${SEPS}{0,8}\d)`, flags)
const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec'
const DAY = String.raw`(?:0?[1-9]|[12]\d|3[01])`
const MONTH = String.raw`(?:0?[1-9]|1[0-2])`
const KEEP = [
  // RM amounts: 1-5 digits, or comma groups up to 9,999,999
  notTouching(String.raw`\bRM ?(?:0|[1-9]\d{0,4}|[1-9]\d{0,2},\d{3}|[1-9](?:,\d{3}){2})(?:\.\d{1,2})?`, 'gi'),
  notTouching(String.raw`20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])`, 'g'),
  notTouching(String.raw`${DAY}/${MONTH}/20\d\d`, 'g'),
  notTouching(String.raw`${DAY}\s{1,3}(?:${MONTHS})[a-z]*\.?\s{1,3}20\d\d`, 'gi')
]
const EMAIL =
  /[\p{L}\p{N}._%+-]{1,64}\s?(?:@|\(at\)|\[at\])\s?[\p{L}\p{N}-]{1,63}(?:\s?(?:\.|\(dot\)|\[dot\])\s?[\p{L}\p{N}-]{1,63}){1,6}/giu
const EMAIL_SPELLED =
  /[\p{L}\p{N}._%+-]{1,64}\s{1,8}at\s{1,8}[\p{L}\p{N}-]{1,63}(?:\s{1,8}dot\s{1,8}[\p{L}\p{N}-]{1,63}){1,6}/giu
const EMAIL_WORDS = /\((?:at|dot)\)/i
// A reply may hold only these characters once NFKC and digit mapping are done.
const PLAIN_REPLY = /^[A-Za-z0-9 \n.,;:!?'"()\-%&/]*$/
const LINK = new RegExp(
  [
    'www|http|hxxp',
    // any scheme: but not "Next step: the lawyer"
    String.raw`\b[a-z][a-z0-9+.-]*:(?!\s|$)`,
    // x.y/ path
    String.raw`[a-z][a-z0-9-]*\.[a-z0-9-]+/`,
    String.raw`\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}`,
    // word.word with a 2 to 6 letter ending and no space around the dot
    String.raw`[a-z0-9-]+\.[a-z]{2,12}\b`,
    String.raw`\bdot\s{1,3}(?:${TLDS})\b`
  ].join('|'),
  'i'
)
// "w w w . evil . com" and "h t t p s : / /" once the spaces are gone.
const SQUEEZED_LINK = new RegExp(String.raw`www\.|(?:https?|hxxps?|ftp):|\.(?:${TLDS})\b|[a-z0-9-]+\.[a-z]{2,12}/`)

function asciiDigit(ch: string): string {
  let k = 0
  const cp = ch.codePointAt(0) ?? 0
  while (k < 50 && /\p{Nd}/u.test(String.fromCodePoint(cp - k - 1))) k++
  return String(k % 10)
}

function normalise(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\p{Cf}\u034f\ufe00-\ufe0f\ue000-\ue8ff]/gu, '')
    .replace(/(?![0-9])\p{Nd}/gu, asciiDigit)
    .replace(/[\u0370-\u03ff\u0400-\u04ff]/g, (c) => {
      const lo = c.toLowerCase()
      const m = CONFUSABLES[lo]
      return m === undefined ? c : lo === c ? m : m.toUpperCase()
    })
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function nameTokens(known: KnownValue[]): string[] {
  const out = new Set<string>()
  for (const k of known) {
    if (k.kind !== 'name') continue
    for (const t of normalise(k.value).match(/\p{L}{3,}/gu) ?? []) out.add(t.toLowerCase())
  }
  return [...out]
}

function needlesFor(k: KnownValue): RegExp[] {
  const whole = normalise(k.value).trim()
  const digits = whole.replace(/\D/g, '')
  const text: string[] = [whole]
  if (k.kind === 'name') text.push(...(whole.match(/\p{L}{2,}/gu) ?? []))
  if (k.kind === 'address')
    text.push(
      ...whole
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length >= 4)
    )
  const res = text
    .filter((s) => s.length > 0)
    .map((s) =>
      s
        .split(/\s+/)
        .map(escapeRe)
        .join(String.raw`\s{1,20}`)
    )
  // shortcut: digits-only needle needs 6+ digits so a short number in an email cannot mask every digit, never lower it
  if (k.kind !== 'name' && k.kind !== 'address' && digits.length >= 6) {
    res.push(digits.split('').join(String.raw`[\s.\-()/_:,]{0,3}`))
  }
  return res.map((s) => new RegExp(String.raw`(?<![\p{L}\p{N}])${s}(?![\p{L}\p{N}])`, 'giu'))
}

/** Swaps the number shapes a reply may keep for one private-use character each, so the digit rules see no digits. */
function park(text: string): { text: string; restore: (t: string) => string } {
  const parked: string[] = []
  const stash = (m: string): string => {
    if (parked.length >= 0x700) return m
    return String.fromCharCode(0xe100 + parked.push(m) - 1)
  }
  let out = text
  for (const re of KEEP) out = out.replace(re, stash)
  return { text: out, restore: (t) => t.replace(/[\ue100-\ue7ff]/g, (c) => parked[c.charCodeAt(0) - 0xe100] ?? c) }
}

/** Hits are left as HIT so the caller can run more checks before they become `[hidden]`. */
function maskCore(text: string, known: KnownValue[]): { out: string; masked: number } {
  let out = normalise(text)
  if (out.length > MAX_MASK_CHARS) throw new Error('too long to mask')
  let masked = 0
  const tokens = nameTokens(known)
  const hide = (re: RegExp): void => {
    out = out.replace(re, () => {
      masked++
      return HIT
    })
  }
  if (tokens.length > 0) {
    out = out.replace(LETTER_RUN, (run) => {
      const joined = run.replace(/[^\p{L}]/gu, '').toLowerCase()
      if (!tokens.some((t) => joined.includes(t))) return run
      masked++
      return HIT
    })
  }
  const needles = known.flatMap(needlesFor).sort((a, b) => b.source.length - a.source.length)
  for (const re of needles) hide(re)
  for (const t of tokens) if (!INSIDE_SKIP.has(t)) hide(new RegExp(escapeRe(t), 'giu'))
  hide(EMAIL)
  hide(EMAIL_SPELLED)
  // Long space runs would stretch past the bounded separators, so they shrink to one space first.
  out = out.replace(/[ \t]{2,}/g, ' ')
  const parked = park(out)
  out = parked.text
  hide(DIGIT_RUN)
  return { out: parked.restore(out), masked }
}

export function maskText(text: string, known: KnownValue[]): { text: string; masked: number } {
  try {
    const all = normalise(text)
    if (all.length > MAX_TOTAL_CHARS) return { text: '[hidden]', masked: 1 }
    let masked = 0
    const parts: string[] = []
    // Line-aligned chunks of up to 64 KB; a single line longer than that is cut where it falls.
    for (let i = 0; i < all.length;) {
      let end = Math.min(i + MAX_MASK_CHARS, all.length)
      if (end < all.length) {
        const nl = all.lastIndexOf('\n', end - 1)
        if (nl > i) end = nl + 1
      }
      const r = maskCore(all.slice(i, end), known)
      parts.push(r.out.split(HIT).join('[hidden]'))
      masked += r.masked
      i = end
    }
    return { text: parts.join(''), masked }
  } catch {
    return { text: '[hidden]', masked: 1 }
  }
}

/** Reply text the allow-list accepts: NFKC, every decimal digit as ASCII, curly quotes straightened. */
function plainForm(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/(?![0-9])\p{Nd}/gu, asciiDigit)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\r\n?/g, '\n')
}

function looksLikeLink(text: string): boolean {
  if (LINK.test(text)) return true
  const lower = text.toLowerCase().replace(LETTER_RUN, (run) => run.replace(/\s+/g, ''))
  const squeezed = lower.replace(/\s+dot\s+|\(dot\)/gi, '.').replace(/\s+/g, '')
  // Spaced dots ("evil . com", "evil .com") are caught word by word in wordGateBlocks.
  return SQUEEZED_LINK.test(squeezed)
}

function looksLikeEmail(text: string): boolean {
  if (EMAIL_WORDS.test(text)) return true
  const lower = text.toLowerCase()
  const at = lower.search(/\bat\b/)
  return at >= 0 && /\bdot\b/.test(lower.slice(at))
}

/** True when a name token still shows once separators between single letters, or all punctuation, are removed. */
function hidesName(text: string, known: KnownValue[]): boolean {
  const tokens = nameTokens(known).filter((t) => !INSIDE_SKIP.has(t))
  const short = shortNameTokens(known)
  if (tokens.length === 0 && short.length === 0) return false
  const collapsed = text.replace(/[^\p{L}\p{N}]+/gu, ' ')
  const joined = collapsed.replace(LETTER_RUN, (run) => run.replace(/[^\p{L}]/gu, '')).toLowerCase()
  const bare = text
    .replace(/[^\p{L}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
  // Runs of short words joined: "Si ti" and "S - - i - - t - - i" both become "siti".
  const shortRuns = collapsed
    .toLowerCase()
    .replace(/\p{N}/gu, '')
    .replace(/(?<!\p{L})\p{L}{1,3}(?:\s+\p{L}{1,3}(?!\p{L}))+/gu, (run) => run.replace(/\s+/g, ''))
  const letters = text.replace(/[^\p{L}]/gu, '').toLowerCase()
  const words = new Set(text.split(/\s+/).map((w) => w.replace(/[^\p{L}]/gu, '').toLowerCase()))
  return (
    tokens.some(
      (t) => joined.includes(t) || bare.includes(t) || shortRuns.includes(t) || (t.length >= 5 && letters.includes(t))
    ) || short.some((t) => words.has(t) || shortRuns.split(' ').includes(t))
  )
}

/** Two-letter name parts such as Ng or Li, matched only as whole words. */
function shortNameTokens(known: KnownValue[]): string[] {
  const out = new Set<string>()
  for (const k of known) {
    if (k.kind !== 'name') continue
    for (const t of normalise(k.value).match(/\p{L}+/gu) ?? []) if (t.length === 2) out.add(t.toLowerCase())
  }
  return [...out]
}

// Whole-word number shapes a reply may carry. Anything else with a digit counts digit by digit.
const RM_NUMBER = String.raw`(?:[1-9]\d{0,2}(?:,\d{3}){1,2}|[1-9]\d{0,4}|0)(?:\.\d{1,2})?`
const RM_WORD = new RegExp(String.raw`^RM${RM_NUMBER}$`, 'i')
const RM_AFTER = new RegExp(String.raw`^${RM_NUMBER}$`)
const DATE_WORD =
  /^(?:20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])|(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|1[0-2])\/20\d\d)$/
const DAY_WORD = /^(?:0?[1-9]|[12]\d|3[01])$/
const MONTH_WORD = new RegExp(String.raw`^(?:${MONTHS})[a-z]*$`, 'i')
const YEAR_WORD = /^20\d\d$/
const UNIT_WORD = /^[A-Z]{1,3}-?\d{1,2}-\d{1,2}$/
// At most this many kept amounts and dates per reply; past it their digits count like any other.
const MAX_KEPT = 4

/**
 * Word-level check on the masked reply: a dot may only end a sentence, a
 * slash or colon may only sit inside a kept date or end a word, and every
 * digit outside at most four kept amounts or dates and one unit code counts.
 * shortcut: four kept amounts or dates can still carry a long number in pieces; the model only ever sees masked case text, upgrade to a per-reply digit budget if a leak is ever seen.
 */
const nd = (c: string): number => c.match(/\d/g)?.length ?? 0

function wordGateBlocks(text: string): boolean {
  const letters = text.toLowerCase().replace(/[^a-z]/g, '')
  if (/www|http|hxxp/.test(letters)) return true
  const collapsed = text.replace(/[^\p{L}\p{N}]+/gu, ' ').toLowerCase()
  if (/\b(?:d\s*o\s*t|f\s*t\s*p)\b/.test(collapsed)) return true
  // A dot may only end a sentence (after a letter or digit, then a capital or the end) or sit in a kept RM decimal.
  const undotted = text.replace(new RegExp(String.raw`\bRM ?${RM_NUMBER}`, 'gi'), (m) => m.replace(/\./g, ''))
  if (/(?<![\p{L}\p{N}\uE002)"'])\.|\.(?!\s+["'(]?[A-Z]|\s*$)/u.test(undotted)) return true
  const words = text.split(/\s+/).filter((w) => w.length > 0)
  const cores = words.map((w) => w.replace(/^["'(]+/, '').replace(/[.,;:!?)"']+$/, ''))
  let kept = 0
  let keptDigits = 0
  let unit = false
  let digits = 0
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!
    const core = cores[i]!
    if (core.length === 0) {
      if (/\./.test(word) && !/^[.!?]+$/.test(word)) return true
      if (/^\.+$/.test(word)) return true
      continue
    }
    const next = cores[i + 1] ?? ''
    if (/^RM$/i.test(core) && RM_AFTER.test(next) && kept < MAX_KEPT) {
      kept++
      keptDigits += nd(next)
      i++
      continue
    }
    if ((RM_WORD.test(core) || DATE_WORD.test(core)) && kept < MAX_KEPT) {
      kept++
      keptDigits += nd(core)
      continue
    }
    if (DAY_WORD.test(core) && MONTH_WORD.test(next) && YEAR_WORD.test(cores[i + 2] ?? '') && kept < MAX_KEPT) {
      kept++
      keptDigits += nd(core) + nd(cores[i + 2] ?? '')
      i += 2
      continue
    }
    if (!unit && UNIT_WORD.test(core)) {
      unit = true
      continue
    }
    if (/[./:]/.test(core) || /\(\.\)|\[\.\]/.test(word)) return true
    digits += core.match(/\d/g)?.length ?? 0
  }
  // Three or more loose digits beside any kept amount or date could be the rest of a longer number: then every digit counts.
  if (kept > 0 && digits >= 3) return keptDigits + digits >= 5
  return digits >= 5
}

/** A reply is plain text or it is not sent: anything outside the allow-list, or a number that could be a secret, blocks it. */
export function filterReply(text: string, known: KnownValue[]): FilteredReply {
  try {
    if (typeof text !== 'string' || text.length > MAX_REPLY_CHARS) return { text: '', masked: 0, blocked: true }
    const plain = plainForm(text)
    const { out, masked } = maskCore(plain, known)
    if (!PLAIN_REPLY.test(plain)) return { text: '', masked, blocked: true }
    const blocked =
      out.length > MAX_REPLY_CHARS ||
      wordGateBlocks(out) ||
      looksLikeLink(out) ||
      looksLikeEmail(out) ||
      hidesName(out, known)
    return { text: blocked ? '' : out.split(HIT).join('[hidden]'), masked, blocked }
  } catch {
    return { text: '', masked: 0, blocked: true }
  }
}
