import type { IsoDate } from '../types'
import type { OfferTerms } from './types'

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MAX_AMOUNT_RM = 5_000_000
const MAX_RATE = 20

const money = (digits: string | undefined, max: number): number | null => {
  const n = Number((digits ?? '').replace(/,/g, ''))
  return Number.isFinite(n) && n > 0 && n <= max ? n : null
}

function realDate(y: number, m: number, d: number): IsoDate | null {
  const iso = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const t = Date.parse(`${iso}T00:00:00Z`)
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === iso ? iso : null
}

const AMOUNT = /(?:approved\s+)?(?:loan|facility|financing)\s+amount\s*[:\-]?\s*RM\s*([\d,]+(?:\.\d{1,2})?)/i
const MONTHLY = /monthly\s+(?:payment|instal?ment|repayment)s?\s*[:\-]?\s*(?:of\s+)?RM\s*([\d,]+(?:\.\d{1,2})?)/i
const RATE =
  /(?:interest|profit)\s+rate\s*[:\-]?\s*(\d{1,3}(?:\.\d{1,3})?)\s*(?:%|(?=\s*(?:per\s+annum|p\.a\.?|a\s+year|per\s+year)))/i
const LABEL = '(?:accept\\s+by|accept\\s+before|accept\\s+on\\s+or\\s+before|offer\\s+valid\\s+until|valid\\s+until)'
const DATE_NAMED = new RegExp(`${LABEL}\\s*[:\\-]?\\s*(\\d{1,2})\\s+([A-Za-z]{3,9})\\.?,?\\s+(\\d{4})`, 'i')
const DATE_SLASH = new RegExp(`${LABEL}\\s*[:\\-]?\\s*(\\d{1,2})[/.\\-](\\d{1,2})[/.\\-](\\d{4})`, 'i')

function acceptBy(text: string): IsoDate | null {
  const named = DATE_NAMED.exec(text)
  if (named) {
    const month = MONTHS.indexOf(named[2]!.slice(0, 3).toLowerCase()) + 1
    return month > 0 ? realDate(Number(named[3]), month, Number(named[1])) : null
  }
  const slash = DATE_SLASH.exec(text)
  return slash ? realDate(Number(slash[3]), Number(slash[2]), Number(slash[1])) : null
}

/** Reads a bank's offer text with fixed rules. A term that is not labelled, not plausible or not there is `null`, never a guess. */
export function offerTerms(text: string, knownBanks: string[]): OfferTerms {
  const lower = text.toLowerCase()
  let bank: string | null = null
  let at = Infinity
  for (const name of knownBanks) {
    const i = name ? lower.indexOf(name.toLowerCase()) : -1
    if (i >= 0 && i < at) [bank, at] = [name, i]
  }
  const rate = Number(RATE.exec(text)?.[1])
  return {
    bank,
    amountRm: money(AMOUNT.exec(text)?.[1], MAX_AMOUNT_RM),
    ratePct: rate > 0 && rate <= MAX_RATE ? rate : null,
    monthlyRm: money(MONTHLY.exec(text)?.[1], MAX_AMOUNT_RM),
    acceptBy: acceptBy(text)
  }
}

/** A letter of offer by its wording, or offer wording plus a loan amount or a rate. Other banker emails stay ordinary messages. */
export function looksLikeOffer(text: string, terms: OfferTerms): boolean {
  if (/letter\s+of\s+offer|offer\s+letter|facility\s+offer|surat\s+tawaran/i.test(text)) return true
  return /\b(?:offer|offered|approved|approval)\b/i.test(text) && (terms.amountRm !== null || terms.ratePct !== null)
}
