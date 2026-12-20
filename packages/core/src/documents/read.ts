import type { IsoDate } from '../types'
import type { DocType, Found, Reading } from './types'

/** Plain keyword table: every pattern that matches adds its type. */
const DOC_TYPES: [DocType, RegExp][] = [
  ['letter_of_offer', /letter of offer|surat tawaran|offer of financing/i],
  [
    'spa_appointment_letter',
    /appointment|temujanji|\b(is|will be) (fixed|scheduled) (on|for)|we write to inform|signing of the (sale and purchase|spa)[^.]*\b(fixed|scheduled)/i
  ],
  ['loan_agreement_signed', /loan agreement|perjanjian pinjaman/i],
  ['signed_spa', /sale (and|&) purchase agreement|perjanjian jual (dan |& )?beli/i],
  ['payslip', /pay ?slip|slip gaji/i],
  ['epf_statement', /\bepf\b.*statement|kwsp|employees provident fund/i],
  ['bank_statement', /bank statement|penyata bank|account statement|penyata akaun/i],
  ['ic_copy', /mykad|identity card|kad pengenalan/i],
  ['employment_letter', /employment (confirmation|letter)|letter of employment|surat pengesahan/i],
  ['tax_form', /\bborang be\b|\bform be\b|income tax|lembaga hasil/i]
]

/** An agreement only counts as signed when the file says so; a letter about signing it does not. */
// A blank "Tandatangan Pembeli:" label or a future "will be executed" is not signing.
const SIGNED = /(?<!to be |will be |akan )\b(?:signed by|duly signed|executed|ditandatangani)\b/i
const SIGNED_TYPES: ReadonlySet<DocType> = new Set<DocType>(['signed_spa', 'loan_agreement_signed'])
/** The usual wording that denies a signing, English then Malay. One missing signature is enough: both sides must sign an SPA. */
const NOT_SIGNED = [
  /\bunsigned\b|\byet to (?:sign|be (?:\w+ly )?(?:signed|executed))\b/i,
  /(?:\b(?:not|never)|n['’]t)\s+(?:(?:yet|been|being|\w+ly)\s+)*(?:signed|executed)\b|\bdid(?: not|n['’]t) sign\b/i,
  /\b(?:signed|executed)\b[^.\n]*\bnot (?:yet )?by the\b|\bsigned by the (?:vendor|developer|purchaser|buyer|borrower|bank) only\b|\bditandatangani oleh (?:penjual|pemaju|pembeli|peminjam|bank) sahaja\b/i,
  /\b(?:pending|awaiting) (?:the )?(?:\w+(?:['’]s)? )?signature\b|\bsignature:? (?:is |remains )?(?:still )?(?:outstanding|missing|pending)\b/i,
  /\b(?:belum|tidak|tak)\s+(?:(?:lagi|pernah|sempat|dapat|menurunkan)\s+)*(?:ditandatangani?|menandatangani|tandatangan)\b/i,
  /\btandatangan \w+:? (?:masih )?belum\b/i
]
/** True when the text says a signature is missing, so no reading of it, AI included, may call it signed. */
export const saysNotSigned = (text: string): boolean => NOT_SIGNED.some((re) => re.test(text))

/** Which types the text holds; a heading beats a mention in the body, and an appointment letter is never a signed SPA. */
function typesIn(raw: string): DocType[] {
  // "IC No." and "No. Kad Pengenalan" are field labels on every form, not a copy of an IC.
  const text = raw.replace(/(no\.?|number|nombor)\s*(kad pengenalan|identity card)/gi, '')
  const heading = text
    .split('\n')
    .filter((l) => l.trim())
    .slice(0, 3)
    .join('\n')
  const denied = saysNotSigned(text)
  const found = (t: string) => {
    const matches = DOC_TYPES.filter(([, re]) => re.test(t)).map(([type]) => type)
    // An unsigned agreement still counts as a match here, or the ID label it prints would pass for an IC copy.
    const agreement = SIGNED.test(text) || (denied && !matches.includes('spa_appointment_letter'))
    return matches.filter((type) => agreement || !SIGNED_TYPES.has(type))
  }
  const titled = found(heading)
  // Signed types need signed wording anywhere in the file, so an appointment letter is never a signed SPA;
  // with both cues, two types are reported (low confidence).
  const types = titled.length === 1 ? titled : found(text)
  return denied && types.some((type) => SIGNED_TYPES.has(type)) ? [] : types
}

export const KNOWN_BANKS = [
  'Perdana Commercial Bank',
  'Malayan Trust Bank',
  'Crestline Bank',
  'Nusantara Bank',
  'Apex Bank',
  'Maybank',
  'CIMB',
  'Public Bank',
  'RHB',
  'Hong Leong',
  'AmBank',
  'Bank Islam',
  'Affin',
  'Alliance Bank',
  'UOB',
  'OCBC',
  'HSBC',
  'Standard Chartered',
  'BSN',
  'Bank Rakyat',
  'Bank Muamalat'
]

// Whole words only, English and Malay, so "okay" or "direct" are not months.
const MONTHS = [
  /^jan(uary|uari)?$/,
  /^feb(ruary|ruari)?$/,
  /^(mar(ch)?|mac)$/,
  /^apr(il)?$/,
  /^(may|mei)$/,
  /^jun[e]?$/,
  /^jul(y|ai)?$/,
  /^(aug(ust)?|ogos)$/,
  /^sep(t|tember)?$/,
  /^(oct(ober)?|okt(ober)?)$/,
  /^nov(ember)?$/,
  /^(dec(ember)?|dis(ember)?)$/
]
const monthOf = (word: string) => MONTHS.findIndex((m) => m.test(word))

const pad = (n: number | string) => String(n).padStart(2, '0')

/** Shape only: 12 digits, with OCR O/0 and I/l/1 swaps and dash, dot or space separators. No calendar or state check. */
const IC_SHAPE = /(?<![0-9A-Za-z])([0-9OoIl]{6})([-. ]?)([0-9OoIl]{2})([-. ]?)([0-9OoIl]{4})(?![0-9A-Za-z])/g

export function normaliseIc(raw: string): string | null {
  const m = /^([0-9OoIl]{6})[-. ]?([0-9OoIl]{2})[-. ]?([0-9OoIl]{4})$/.exec(raw.trim())
  if (!m) return null
  const fix = (s: string) => s.replace(/[Oo]/g, '0').replace(/[Il]/g, '1')
  return `${fix(m[1])}-${fix(m[2])}-${fix(m[3])}`
}

function readIcs(text: string): Found<string>[] {
  const out: Found<string>[] = []
  for (const m of text.matchAll(IC_SHAPE)) {
    const digits = m[0].replace(/[^0-9]/g, '').length
    if (digits < 6) continue // words such as "Illinois" are not numbers
    const value = normaliseIc(m[0])
    if (!value) continue
    const clean = /^\d{6}-\d{2}-\d{4}$/.test(m[0])
    const seen = out.find((f) => f.value === value)
    if (seen) {
      if (!clean) seen.confidence = 'low' // a later unclear copy makes the reading unsure
      continue
    }
    out.push({ value, confidence: clean ? 'high' : 'low' })
  }
  return out
}

function readDates(text: string): { index: number; value: string }[] {
  const out: { index: number; value: string }[] = []
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.push({ index: m.index, value: m[0] })
  for (const m of text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/g))
    out.push({ index: m.index, value: `${m[3]}-${pad(m[2])}-${pad(m[1])}` })
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/g)) {
    const mo = monthOf(m[2].toLowerCase())
    if (mo >= 0) out.push({ index: m.index, value: `${m[3]}-${pad(mo + 1)}-${pad(m[1])}` })
  }
  return out.filter((d) => {
    const [y, mo, da] = d.value.split('-').map(Number)
    const day = new Date(Date.UTC(y, mo - 1, da))
    return day.getUTCFullYear() === y && day.getUTCMonth() === mo - 1 && day.getUTCDate() === da
  })
}

export function readDocument(text: string): Reading {
  const types = typesIn(text)
  const docType: Found<DocType> | null =
    types.length === 0 ? null : { value: types[0], confidence: types.length === 1 ? 'high' : 'low' }

  const names: Found<string>[] = []
  for (const m of text.matchAll(/(?:^|\n)\s*(?:buyer\s+)?(?:name|nama)\s*[:\-]\s*([^\n]+)/gi)) {
    const value = m[1].trim()
    if (!value) continue
    if (!names.some((n) => n.value.toLowerCase().replace(/\s+/g, '') === value.toLowerCase().replace(/\s+/g, '')))
      names.push({ value, confidence: 'high' })
  }
  const name = names[0] ?? null

  const unitMatch = /\b(?:unit(?:\s*(?:no\.?|number))?|parcel)\s*[:\-]?\s*([A-Z]{1,3}-?\d{1,3}-\d{1,3}[A-Z]?)\b/i.exec(
    text
  )
  const unit = unitMatch ? { value: unitMatch[1].toUpperCase(), confidence: 'high' as const } : null

  const labelled = /(?:^|\n)[ \t]*bank[ \t]*[:\-][ \t]*([^\n,;]+)/i.exec(text)
  const knownBanks = KNOWN_BANKS.filter((b) => new RegExp(`\\b${b}\\b`, 'i').test(text))
  const known = knownBanks[0]
  const bank = labelled
    ? { value: labelled[1].trim(), confidence: 'high' as const }
    : known
      ? { value: known, confidence: knownBanks.length === 1 ? ('high' as const) : ('low' as const) }
      : null

  const dates = readDates(text)
  const seen = new Set<string>()
  const uniq: Found<string>[] = []
  for (const d of dates) {
    if (seen.has(d.value)) continue
    seen.add(d.value)
    uniq.push({ value: d.value, confidence: 'high' })
  }

  // The appointment date is the date on the line that talks about the appointment.
  const apptValues = new Set<string>()
  for (const line of text.split('\n'))
    if (/appointment|temujanji|signing/i.test(line)) for (const d of readDates(line)) apptValues.add(d.value)
  const appointmentDate: Found<string> | null =
    apptValues.size === 0 ? null : { value: [...apptValues][0], confidence: apptValues.size === 1 ? 'high' : 'low' }

  return { ics: readIcs(text), name, names, unit, docType, bank, dates: uniq, appointmentDate }
}

export interface SlipReading {
  amountSen: number | null
  date: IsoDate | null
  reference: string | null
}

const SLIP_SKIP = /fee|charge|caj|balance|baki/i

/** Reads a bank slip: one amount (not a fee or balance line), the first date and a reference. */
export function readSlip(text: string): SlipReading {
  const amounts = new Set<number>()
  for (const line of text.split(/\r?\n/)) {
    if (SLIP_SKIP.test(line)) continue
    for (const m of line.matchAll(/\b(?:RM|MYR)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/gi)) {
      amounts.add(Number(m[1].replace(/,/g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0')))
    }
  }
  const only = amounts.size === 1 ? [...amounts][0] : null
  const first = readDates(text).sort((a, b) => a.index - b.index)[0]
  const ref = /\b(?:Ref\s*No\.?\s*[:-]?|Reference\s*[:-]|Ref\s*[:-]|Rujukan\s*[:-])\s*(.+)/i
    .exec(text)?.[1]
    .trim()
    .slice(0, 60)
  return {
    amountSen: only !== null && only > 0 ? only : null,
    date: (first?.value as IsoDate | undefined) ?? null,
    reference: ref || null
  }
}
