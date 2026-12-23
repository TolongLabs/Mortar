// Copied from Mortar (`server/src/documents/mask.ts`), so both sides hide the same things. Change it there first.
// One difference: steps 2 and 3 also find an IC written with dots, and a phone written with dots or brackets.
/**
 * Masking for the AI backup reader. The model sees text only, with every
 * personal value swapped for an indexed placeholder; the map back to the real
 * values never leaves this process.
 *
 * shortcut: a name with no label, title word, bin/binti-style connector or match in `known` is found only
 * by the cue and list rules (step 8b): the word after a family word (wife, mak, abang...), a capitalised word
 * after a contact cue (call, with, from, hi...), a capitalised word in mid-sentence, or a word in the given-name list. A name outside that list,
 * written in lowercase with no cue, still leaks; a word that is also a common word (Iman, Jaya) is masked only
 * with a capital letter or after a cue. Upgrade to a name-entity model when real messages show such leaks.
 * Other fail-safes: the 4,000 character cap, and that nothing but text is sent.
 */
import { AMBIG, CUE, FAMILY, GIVEN, GREET, LINK, STOP } from './given-names.js'

export type MaskKind = 'IC' | 'NAME' | 'PHONE' | 'ADDR' | 'AMOUNT' | 'ACCOUNT' | 'EMAIL' | 'REF'
export interface KnownValue {
  kind: 'name' | 'ic' | 'phone' | 'address'
  value: string
}
export interface Masked {
  masked: string
  /** `[IC_1]` -> the real value. Server side only. */
  placeholders: Record<string, string>
}

export const MAX_MASKED_CHARS = 4_000

const TITLES = [
  'Encik',
  'En',
  'Puan',
  'Pn',
  'Cik',
  'Mr',
  'Mrs',
  'Ms',
  'Miss',
  'Dr',
  "Dato'",
  'Datuk',
  'Datin',
  'Tan Sri',
  'Tuan',
  'Haji',
  'Hajjah'
]
const TITLE_RE = [...TITLES, ...TITLES.map((t) => t.toUpperCase())]
  .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|')
const CONN = '(?:binti|bin|bte|bt|b\\.|a\\/l|a\\/p|s\\/o|d\\/o|BINTI|BIN|BTE|BT|A\\/L|A\\/P|S\\/O|D\\/O)'
/** What follows a bare name in chat: a verb a person does ("haziq will", "Jasmine from Maybank"), or a comma. */
const NAME_VERB = /^[ \t]+(?:from|says?|said|called|wants?|will|nak|akan|asked|told|replied|wrote)\b/i
const WORD = "[A-Z][A-Za-z'’@.-]*"
// Same, but a word glued to digits (a unit like A-12-03) is not a word.
const WORD_NOD = "[A-Z][A-Za-z'’@.]*(?:-[A-Za-z]+)*(?![A-Za-z0-9-])"

// Words that belong to documents, not to people. Anything else in a run of capitalised words is masked.
// The panel bank names are listed here because core has no bank list to import.
const VOCAB = new Set(
  `letter offer sale and purchase agreement spa payslip pay slip statement employees provident fund kwsp epf socso eis pcb lhdn borang ea be
  lembaga hasil dalam negeri jabatan appointment solicitor solicitors messrs advocates sdn bhd berhad bank banking islamic malaysia malayan
  maybank cimb public hong leong rhb ambank muamalat rakyat ocbc uob hsbc standard chartered affin alliance bsn agrobank mbsb citibank
  january february march april may june july august september october november december januari februari mac mei jun julai ogos disember
  johor kedah kelantan melaka malacca negeri sembilan pahang perak perlis penang pulau pinang sabah sarawak selangor terengganu labuan
  kuala lumpur putrajaya unit block blok level floor lot tower jalan jln taman lorong persiaran ringgit rm myr dear sir madam yours faithfully
  sincerely date tarikh ref no number tel phone fax email name nama ic nric mykad address alamat amount total loan facility tenure rate
  interest property project developer price purchaser vendor buyer borrower applicant employee employer company month year basic salary
  gross net tax balance deposit withdrawal credit debit account akaun branch page of signed signature witness dated the dan bagi untuk yang
  di ke surat tawaran perjanjian jual beli cukai pendapatan penyata gaji slip pinjaman rumah hartanah pembeli penjual pemaju bulan kumpulan
  wang simpanan pekerja approved approval status reference confirmation notice receipt invoice schedule clause part annexure appendix
  encik puan cik mr mrs ms miss dr datuk datin sri tuan haji hajjah financing housing mortgage legal fees stamp duty insurance valuation title strata completion delivery vacant possession`.split(
    /\s+/
  )
)
// Chat words step 8b reads as vocabulary. Kept out of VOCAB, because some are also names (Khamis, Ahad) that a known
// buyer's name must still mask.
const CHAT_VOCAB = new Set(
  `booking bookings payment payments document documents reminder application submission cheque transfer fee fees commission
  monday tuesday wednesday thursday friday saturday sunday isnin selasa rabu khamis jumaat sabtu ahad kl pj sunway gamuda ecoworld ioi uoa`.split(
    /\s+/
  )
)
// Common words that are also name words. They are document vocabulary only when the run holds no other name candidate
// (so "Dear Customer" stays, "Zhang Bin" is still masked), and the known-name lone-word loop never masks them.
const COMMON = new Set(['tank', 'recycle', 'bin', 'officer', 'customer', 'in'])
/** What may stand between the digits of a known IC or phone, however it was typed. */
const DIGIT_GAP = '[\\s().\\/-]*'
const stripWord = (w: string) => w.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '')
const vocabWord = (w: string) => VOCAB.has(stripWord(w))
const chatVocabWord = (w: string) => vocabWord(w) || CHAT_VOCAB.has(stripWord(w))

const OCR_DIGIT: Record<string, string> = { O: '0', o: '0', I: '1', l: '1' }
const ocrDigits = (s: string) => s.replace(/[OoIl]/g, (c) => OCR_DIGIT[c] ?? c)
const digitsOnly = (s: string) => ocrDigits(s).replace(/\D/g, '')
/** `dddddd-dd-dddd`, the same shape the reader normalises to. */
const canonicalIc = (s: string) => {
  const d = digitsOnly(s)
  return d.length === 12 ? `${d.slice(0, 6)}-${d.slice(6, 8)}-${d.slice(8)}` : d
}
const phoneKey = (s: string) => digitsOnly(s).replace(/^(?:60|0)/, '')
const nameKey = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^\p{L}\p{M}\p{N}/@]+/gu, ' ')
    .trim()
const isDate = (s: string) => /^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})$/.test(s.trim())
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** `max` caps the masked text. Only a caller that bounds its own input may lift it. */
export function maskForAi(text: string, knownValues: KnownValue[] = [], max = MAX_MASKED_CHARS): Masked {
  const counts: Record<string, number> = {}
  const tokens = new Map<string, string>()
  const placeholders: Record<string, string> = {}
  const put = (kind: MaskKind, key: string, real: string): string => {
    const id = `${kind}\u0000${key}`
    let t = tokens.get(id)
    if (!t) {
      counts[kind] = (counts[kind] ?? 0) + 1
      t = `[${kind}_${counts[kind]}]`
      tokens.set(id, t)
      placeholders[t] = real.trim()
    }
    return t
  }
  const sub = (re: RegExp, fn: (...m: string[]) => string) => {
    out = out.replace(re, fn as never)
  }

  let out = text
    .normalize('NFKC')
    .replace(/[^\S\n]+/g, ' ')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this line removes
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, '')

  const scrubKnown = () => {
    const known = knownValues.map((k) => ({ kind: k.kind, v: k.value.trim() })).filter((k) => k.v)
    // Whole words only, and the token is made only when something matched, so a short name never cuts into other words.
    const swap = (v: string, ws: string[]) => {
      const name = ws.map(esc).join('[\\s,.]+')
      // Chinese is written with no space between words, so a name of two or more characters needs no edge.
      const re = new RegExp(
        /^\p{Script=Han}{2,}$/u.test(v) ? name : `(?<![\\p{L}\\p{N}])${name}(?![\\p{L}\\p{N}])`,
        'giu'
      )
      out = out.replace(re, () => put('NAME', nameKey(v), v))
    }
    // Every whole name goes before any part of one: two people on a case can share a surname, and "Tan" from one
    // must not break up "Tan Mei Ling". Longest first, so a short name never cuts into a longer one.
    const names = known
      .filter((k) => k.kind === 'name')
      .map((k) => ({ v: k.v, words: k.v.split(/[\s,]+/).filter(Boolean) }))
      .filter((n) => n.words.length > 0)
      .sort((a, b) => b.words.length - a.words.length)
    for (const { v, words } of names) {
      if (words.length > 1 || !VOCAB.has(words[0]!.toLowerCase())) swap(v, words)
      // A name that is also a word, such as Mei, is hidden where it is written as a name.
      else {
        const [w] = words as [string]
        const title = w[0]!.toUpperCase() + w.slice(1).toLowerCase()
        const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${esc(title)}|${esc(w.toUpperCase())})(?![\\p{L}\\p{N}])`, 'gu')
        out = out.replace(re, () => put('NAME', nameKey(v), v))
      }
    }
    for (const { v, words } of names) {
      for (let i = 0; words.length > 2 && i < words.length - 1; i++) {
        const pair = words.slice(i, i + 2)
        if (pair.every((w) => w.length >= 3 && !VOCAB.has(w.toLowerCase()) && !/^(?:bin|binti|bte)$/i.test(w)))
          swap(v, pair)
      }
    }
    // A lone word of a longer name (a surname in a scanned letter): only as stored, Title Case or ALL CAPS, so common
    // words like "hope" or "long" stay readable in lowercase. Vocabulary, connectors and initials are skipped.
    // A word two people share names neither of them, so it stands for itself.
    const owners = (w: string) => names.filter((n) => n.words.some((x) => x.toLowerCase() === w.toLowerCase())).length
    for (const { v, words } of names) {
      for (const w of words.length > 1 ? words : []) {
        if (
          w.length < 2 ||
          VOCAB.has(w.toLowerCase()) ||
          COMMON.has(w.toLowerCase()) ||
          new RegExp(`^${CONN}$`, 'i').test(w)
        )
          continue
        const title = w[0]!.toUpperCase() + w.slice(1).toLowerCase()
        out = out.replace(
          new RegExp(
            `(?<![\\p{L}\\p{N}])(?:${[...new Set([title, w.toUpperCase(), w])].map(esc).join('|')})(?![\\p{L}\\p{N}])`,
            'gu'
          ),
          (m) => (owners(w) > 1 ? put('NAME', nameKey(m), m) : put('NAME', nameKey(v), v))
        )
      }
    }
    for (const { kind, v } of known) {
      if (kind === 'name') continue
      if (kind === 'ic') {
        const d = digitsOnly(v)
        if (d.length < 6) continue
        const t = put('IC', canonicalIc(v), canonicalIc(v))
        out = out.replace(new RegExp(`(?<!\\d)${[...d].join(DIGIT_GAP)}(?!\\d)`, 'g'), t)
      } else if (kind === 'phone') {
        const d = phoneKey(v)
        if (d.length < 7) continue
        const t = put('PHONE', d, v)
        out = out.replace(new RegExp(`(?<!\\d)(?:(?:\\+?60|0)${DIGIT_GAP})?${[...d].join(DIGIT_GAP)}(?!\\d)`, 'g'), t)
      } else {
        const t = put('ADDR', nameKey(v), v)
        out = out.replace(
          new RegExp(
            v
              .split(/[\s,]+/)
              .filter(Boolean)
              .map(esc)
              .join('[\\s,]+'),
            'gi'
          ),
          t
        )
      }
    }
  }
  // 1. email
  sub(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => put('EMAIL', m.toLowerCase(), m))
  scrubKnown()

  // 2. IC, with spaces, dashes and O/0, I/l/1 confusions inside the digit groups
  sub(
    /(?<![0-9A-Za-z])(?:[0-9OoIl]{6}[\s-]{0,3}[0-9OoIl]{2}[\s-]{0,3}[0-9OoIl]{4}|\d{6}\.\d{2}\.\d{4})(?![0-9A-Za-z])/g,
    (m) => ((m.match(/\d/g) ?? []).length >= 8 ? put('IC', canonicalIc(m), canonicalIc(m)) : m)
  )
  // 3. phones
  sub(/(?<!\d)\(?(?:\+?60|0)[\s().-]{0,3}1\d[\s().-]{0,3}\d{3,4}[\s.-]?\d{4}(?!\d)/g, (m) =>
    put('PHONE', phoneKey(m), m)
  )
  sub(/(?<![\d+]|\d\.)\(?(?:\+?60[\s().-]{0,3}|0)[3-9][\s().-]{0,3}\d{3,4}[\s.-]?\d{4}(?!\d)/g, (m) =>
    put('PHONE', phoneKey(m), m)
  )
  // A phone split anywhere by dots, dashes or slashes, such as 012.345.67.89. A date, with or without a time, stays.
  sub(/(?<!\d[./-]?)\(?(?:\+?60[\s./-]?|0)\(?\d{1,3}\)?(?:[./-]\d{2,5}){1,4}(?![./-]?\d)/g, (m) => {
    const digits = digitsOnly(m).length
    const date = /(?<!\d)\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d{2}(?!\d)/.test(m)
    return digits >= 9 && digits <= 12 && !date ? put('PHONE', phoneKey(m), m) : m
  })
  // 4. money
  sub(
    /(?:RM|MYR)\s*[\d,]+(?:\.\d{1,2})?|(?<![\d.,])\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?(?!\d)|(?<![\d.])\d+\.\d{2}(?!\d|\.\d)/gi,
    (m) => put('AMOUNT', m.replace(/[^\d.]/g, ''), m)
  )
  // 5. addresses: a label and the lines under it, then street / postcode lines
  const lines = out.split('\n')
  const label =
    /^(\s*(?:(?:Mailing|Correspondence|Permanent|Residential|Property|Registered|Business)\s+)?(?:Address|Alamat)[^:\n]{0,25}:\s*)(.*)$/i
  const anotherLabel = /^\s*[A-Za-z][A-Za-z ./]{1,30}:(?:\s|$)/
  const street =
    /(?:(?:No\.?\s*\d+[A-Za-z]?,?\s*)?\b(?:Jalan|Jln|Lorong|Lrg|Taman|Tmn|Persiaran|Lebuh|Lot)\b.*|\b\d{5}\s+[A-Z][A-Za-z]+.*)$/i
  const res: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = label.exec(lines[i]!)
    if (m) {
      const parts = [m[2]!]
      let n = 0
      while (n < 4 && i + 1 < lines.length && lines[i + 1]!.trim() && !anotherLabel.test(lines[i + 1]!)) {
        i++
        parts.push(lines[i]!.trim())
        n++
      }
      const real = parts.filter(Boolean).join(', ')
      res.push(real ? m[1]! + put('ADDR', nameKey(real), real) : lines[i]!)
      continue
    }
    const s = street.exec(lines[i]!)
    res.push(s ? lines[i]!.slice(0, s.index) + put('ADDR', nameKey(s[0]), s[0]) : lines[i]!)
  }
  out = res.join('\n')
  // 6. labelled account / EPF / tax / passport / loan reference numbers
  sub(
    /\b(Account|Akaun|A\/C|Acct|EPF|KWSP|Tax|Cukai|TIN|Passport|Pasport|Loan|Pinjaman|Reference|Ref|Rujukan|Fail|Member|Ahli|Agreement|Perjanjian)\b((?:\s*(?:No\.?|Number|Num))?\s*[:#.-]?\s*)([A-Z]{0,4}\d[\d-]*(?: \d[\d-]*)*)/gi,
    (all, lab: string, sep: string, val: string) => {
      if ((val.match(/\d/g) ?? []).length < 5 || isDate(val)) return all
      const kind = /^(account|akaun|a\/c|acct|epf|kwsp|tax|cukai|tin)$/i.test(lab) ? 'ACCOUNT' : 'REF'
      return lab + sep + put(kind, val.replace(/[\s-]/g, ''), val)
    }
  )
  // 7. names: after a label, after a title word, or around bin/binti-style connectors
  sub(
    /(?<!Bank |Company |Project |Developer )\b(Full Name|Name|Nama Penuh|Nama|Buyer|Pembeli|Purchaser|Borrower|Peminjam|Applicant|Pemohon|Employee|Pekerja|Customer|Pelanggan|Guarantor|Penjamin|Spouse)\b(\s*:\s*)([^\n[]+?)(?=\s{2,}|\s(?:IC|NRIC|MyKad|No\.?|Tel|Phone|Unit|Address|Alamat)\b|\n|$)/gi,
    (_a, lab: string, sep: string, val: string) => lab + sep + put('NAME', nameKey(val), val)
  )
  const nameTail = `(?:[ \\t]+(?:${WORD}|${CONN})){0,5}`
  sub(
    new RegExp(`\\b(${TITLE_RE})(\\.?[ \\t]+)(${WORD}${nameTail})`, 'g'),
    (_a, t: string, sep: string, n: string) => t + sep + put('NAME', nameKey(n), n)
  )
  sub(new RegExp(`\\b((?:${WORD}[ \\t]+){1,3}${CONN}[ \\t]+${WORD}(?:[ \\t]+${WORD}){0,2})`, 'g'), (m) =>
    put('NAME', nameKey(m), m)
  )
  // 8a. fail-safe for names with no label: in any run of 2+ capitalised words, mask every word that is not
  // document vocabulary (over-masking is fine, leaking is not)
  const knownNameWords = new Set(
    knownValues.flatMap((k) =>
      k.kind === 'name'
        ? k.value
            .split(/[\s,]+/)
            .filter((w) => w && !new RegExp(`^${CONN}$`, 'i').test(w))
            .map((w) => stripWord(w))
        : []
    )
  )
  sub(new RegExp(`\\b${WORD_NOD}(?:[ \\t]+(?:${WORD_NOD}|${CONN}|@))+`, 'g'), (run) => {
    const words = run.split(/[ \t]+/)
    const isConn = (w: string) => new RegExp(`^${CONN}$|^@$`).test(w)
    const hit = words.map((w) => !isConn(w) && !vocabWord(w))
    const m = words.map((w, i) => hit[i] || (isConn(w) && (hit[i - 1] || hit[i + 1])))
    if (!m.some(Boolean)) return run
    if (words.every((w, i) => !hit[i] || (COMMON.has(stripWord(w)) && !knownNameWords.has(stripWord(w))))) return run
    const parts: string[] = []
    for (let i = 0; i < words.length;) {
      if (!m[i]) {
        parts.push(words[i]!)
        i++
        continue
      }
      let j = i
      while (j < words.length && m[j]) j++
      const real = words.slice(i, j).join(' ')
      parts.push(put('NAME', nameKey(real), real))
      i = j
    }
    return parts.join(' ')
  })
  // 8b. a name with no title or label: the word after a family word, a capitalised word after a contact cue, or any
  // word in the given-name list. Placeholders like [NAME_1] are skipped (their letters follow a bracket).
  let state: 'family' | 'cue' | 'greet' | 'chain' | null = null
  let last = 0
  out = out.replace(/(?<![\p{L}\p{N}_[])\p{L}[\p{L}'’]*/gu, (tok: string, at: number, whole: string) => {
    if (!/^[\s,:;]*$/.test(whole.slice(last, at))) state = null
    last = at + tok.length
    const base = tok.replace(/['’]s?$/i, '')
    const lc = base.toLowerCase()
    const next = FAMILY.has(lc) ? 'family' : GREET.has(lc) ? 'greet' : CUE.has(lc) ? 'cue' : LINK.has(lc) ? state : null
    const cap = /^\p{Lu}/u.test(base)
    const listed = GIVEN.has(lc) && (cap || !AMBIG.has(lc) || state === 'chain')
    const rest = whole.slice(last)
    // A vocabulary word that is also a name ("Mei", "Jun", "Leong") is a name next to another name word.
    const nameNext = /^[ \t]+(?:\[NAME_\d+\]|(\p{L}+))/u.exec(rest)
    const nearName =
      /\[NAME_\d+\][ \t]*$/.test(whole.slice(0, at)) ||
      (nameNext !== null && (nameNext[1] === undefined || GIVEN.has(nameNext[1].toLowerCase())))
    const vocabName = cap && chatVocabWord(base) && (lc === 'mei' || lc === 'jun' || GIVEN.has(lc)) && nearName
    const skip = next !== null || STOP.has(lc) || (chatVocabWord(base) && !vocabName) || base.length < 2
    // A bare word before a comma or a speaking verb ("thanks yusri, ok", "haziq will bring", "Jasmine from Maybank").
    const verbNext = NAME_VERB.test(rest)
    const speaks = verbNext || /^[ \t]*[,:;]/.test(rest)
    const lowerAfterCue = state === 'greet' && !cap && speaks
    const subject = cap && verbNext && !COMMON.has(lc) && !new RegExp(`^${CONN}$`, 'i').test(base)
    // A capitalised word inside a sentence that is not a known plain word is a name more often than not.
    const mid =
      cap &&
      base.length >= 3 &&
      base !== base.toUpperCase() &&
      !COMMON.has(lc) &&
      !new RegExp(`^${CONN}$`, 'i').test(base) &&
      !/(?:^|[.!?:;\n•*-])\s*$/.test(whole.slice(0, at))
    const hit =
      !skip &&
      (listed ||
        vocabName ||
        lowerAfterCue ||
        subject ||
        mid ||
        state === 'family' ||
        ((state === 'cue' || state === 'greet') && cap))
    state = hit ? 'chain' : next
    return hit ? put('NAME', nameKey(base), base) + tok.slice(base.length) : tok
  })
  // 8. any other run of 5+ digits that is not a date (units like A-12-03 have none)
  sub(/(?<![\d[])\d{3,}(?:[- ]\d{2,}){2,}(?!\d)|(?<![\d[])\d{5,}(?!\d)/g, (m) =>
    isDate(m) || (m.match(/\d/g) ?? []).length < 5 ? m : put('REF', m.replace(/[\s-]/g, ''), m)
  )
  // 9. final scrub of everything the server knows
  scrubKnown()

  let masked = out.replace(/\n{3,}/g, '\n\n').trim()
  if (masked.length > max) {
    masked = masked.slice(0, max)
    const open = masked.lastIndexOf('[')
    if (open > masked.lastIndexOf(']')) masked = masked.slice(0, open)
  }
  const kept: Record<string, string> = {}
  for (const t of masked.match(/\[[A-Z]+_\d+\]/g) ?? []) if (placeholders[t] !== undefined) kept[t] = placeholders[t]!
  return { masked, placeholders: kept }
}
