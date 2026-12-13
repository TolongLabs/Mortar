/**
 * Typed and sheet numbers: one reading rule for every money and count field,
 * so a typo is refused or flagged instead of quietly becoming another number.
 */

/** A price above this many times the project's default SPA price needs a person to confirm it. */
export const PRICE_CONFIRM_MULTIPLE = 20
/** Gross monthly income (RM) outside this range needs a person to confirm it. */
export const INCOME_CONFIRM_MIN_RM = 500
export const INCOME_CONFIRM_MAX_RM = 200_000

export type NumberReading =
  { ok: true; value: number; rounded: { from: number; to: number } | null } | { ok: false; message: string }

/**
 * Reads what a person typed. Allows `RM`, spaces and thousands commas; refuses
 * blank, minus signs, letters and a second decimal point with a plain message.
 * `decimals: true` rounds to whole RM and reports it; otherwise decimals are refused.
 */
export function readNumberText(raw: string, options: { decimals: boolean }): NumberReading {
  const flat = raw.replace(/^\s*rm\s*/i, '').replace(/[,\s]/g, '')
  if (!flat) return { ok: false, message: 'Required, Cannot Be Blank' }
  if (flat.includes('-')) return { ok: false, message: 'No Minus Sign, Use 0 Or Higher' }
  if (/[^\d.]/.test(flat)) return { ok: false, message: 'Numbers Only, No Letters Or Symbols' }
  if (!/^\d*\.?\d*$/.test(flat) || !/\d/.test(flat))
    return { ok: false, message: 'Not A Number, Check The Decimal Point' }
  const value = Number(flat)
  if (!Number.isFinite(value)) return { ok: false, message: 'Number Is Too Large' }
  if (!options.decimals && flat.includes('.')) return { ok: false, message: 'Whole Number Only, No Decimals' }
  if (Number.isInteger(value)) return { ok: true, value, rounded: null }
  return { ok: true, value: Math.round(value), rounded: { from: value, to: Math.round(value) } }
}

/** A plain note for a value that was rounded to whole RM; `null` when nothing was rounded. */
export function roundedNotice(label: string, from: number, to: number): string | null {
  return from === to ? null : `${label} ${from.toLocaleString('en-MY')} Rounded To RM ${to.toLocaleString('en-MY')}`
}

/** A warning when a price is far above the project's usual price; `null` when it is normal. */
export function priceConfirmNotice(priceRm: number, defaultPriceRm: number): string | null {
  const limit = defaultPriceRm * PRICE_CONFIRM_MULTIPLE
  return priceRm > limit
    ? `Price Is Over ${PRICE_CONFIRM_MULTIPLE} Times The Project's Usual RM ${defaultPriceRm.toLocaleString('en-MY')}, Confirm It Is Right`
    : null
}

/** A warning when monthly income is outside a sane range; `null` when it is normal. */
export function incomeConfirmNotice(incomeRm: number): string | null {
  return incomeRm < INCOME_CONFIRM_MIN_RM || incomeRm > INCOME_CONFIRM_MAX_RM
    ? `Income Of RM ${incomeRm.toLocaleString('en-MY')} A Month Is Outside RM ${INCOME_CONFIRM_MIN_RM.toLocaleString('en-MY')} To RM ${INCOME_CONFIRM_MAX_RM.toLocaleString('en-MY')}, Confirm It Is Right`
    : null
}
