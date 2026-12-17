/** The buyer's number as digits with the Malaysian country code, or null when it cannot be dialled. Never logged. */
export function buyerDigits(phone: unknown): string | null {
  // Only the shapes a number is written in: digits, spaces, dots, dashes, brackets and one leading plus. Anything else
  // (an extension, a note, a second number) would join stray digits onto the number, so it is refused, not guessed.
  // A stored value that is missing, null, a number, a list or an object is no phone number.
  if (typeof phone !== 'string') return null
  const raw = phone.trim()
  if (!/^\+?[\d .()[\]-]+$/.test(raw)) return null
  let digits = raw.replace(/\D/g, '')
  if (!/[1-9]/.test(digits)) return null // no non-zero digit
  // A plus is followed by the country code, which never starts with 0 (the 00 prefix after a plus, as in +0060, is the one slip let through).
  if (raw.startsWith('+') && digits.startsWith('0') && !digits.startsWith('0060')) return null
  if (digits.startsWith('00'))
    digits = digits.slice(2) // international prefix, 0060... -> 60...
  else if (digits.startsWith('0')) digits = `60${digits.slice(1)}`
  return /^\d{9,15}$/.test(digits) ? digits : null
}
