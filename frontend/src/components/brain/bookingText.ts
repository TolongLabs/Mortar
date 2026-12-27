import { parseCsv, SHEET_FIELD_LABELS, type SheetField } from '@mortar/core'

export type BookingFields = Partial<Record<SheetField, string>>
type Reading = { kind: 'help' | 'create'; fields: BookingFields; error?: string }

const labels = new Map<string, SheetField>([
  ['unit no', 'unit'],
  ['unit number', 'unit'],
  ['buyer', 'buyerName'],
  ['purchaser', 'buyerName'],
  ['purchaser name', 'buyerName'],
  ['name', 'buyerName'],
  ['ic', 'ic'],
  ['ic no', 'ic'],
  ['nric', 'ic'],
  ['mykad', 'ic'],
  ['phone number', 'phone'],
  ['mobile', 'phone'],
  ['spa price', 'priceRm'],
  ['purchase price', 'priceRm'],
  ['selling price', 'priceRm'],
  ['booked', 'bookingDate'],
  ['booked on', 'bookingDate'],
  ['date booked', 'bookingDate'],
  ['income', 'grossMonthlyIncomeRm'],
  ['monthly income', 'grossMonthlyIncomeRm'],
  ['gross income', 'grossMonthlyIncomeRm'],
  ['commitments', 'monthlyCommitmentsRm'],
  ['agent', 'salesOwner'],
  ['law firm', 'legalFirm']
])
for (const field of Object.keys(SHEET_FIELD_LABELS) as SheetField[]) {
  labels.set(SHEET_FIELD_LABELS[field].toLowerCase(), field)
}

const names = [...labels.keys()].sort((a, b) => b.length - a.length).join('|')
const label = new RegExp(String.raw`(?:^|[\s,;|])(${names})\b(?: *\(rm\))?(?: *[:=] *|[ \t]+)`, 'gi')

const command =
  /^(?:(?:can|could|would) you |i (?:want|need) to )?(?:please )?(?:(?:create|add|import|start) (?:this as )?(?:(?:a|this) )?(?:new )?|open (?:up )?(?:a (?:new )?|new )|new )(?:booking|case)\b/i
const requirements =
  /^(?:what|which|how)\b.*\b(?:(?:create|add|import|start|open) (?:a )?(?:new )?|new )(?:booking|case)\b/i

export function readBookingText(text: string): Reading | null {
  const input = text.trim()
  const negated = /\b(?:do not|don['’]t|never|not to)\b/i.test(input)
  const existing = /\bBK-\d+\b/i.test(input)
  if (negated || existing) {
    if (input.includes('\n') && [...input.matchAll(label)].length >= 2) {
      return {
        kind: 'create',
        fields: {},
        error: 'Paste only the details of one new booking, without an existing booking ID or other instructions.'
      }
    }
    return null
  }
  if (
    requirements.test(input) &&
    /^(?:how (?:do|can|to)|.*\b(?:need|needed|required|requirements|details|fields|information))\b/i.test(input)
  ) {
    return { kind: 'help', fields: {} }
  }

  const lastLine = input.lastIndexOf('\n') + 1
  const suffix = input
    .slice(lastLine)
    .trim()
    .replace(/[?.!]$/, '')
  const trailing = lastLine > 0 && suffix.match(command)?.[0] === suffix
  const request = trailing || command.test(input)
  if (!request && input.endsWith('?')) return null

  const data = trailing ? input.slice(0, lastLine).trim() : input.replace(command, '').replace(/^[\s:,;-]+/, '')
  const fields: BookingFields = {}
  let conflict = false
  function add(field: SheetField | undefined, raw: string) {
    const value = raw.trim()
    if (!field || !value) return
    if (fields[field] && fields[field] !== value) conflict = true
    fields[field] = value
  }

  const [header, ...rows] = parseCsv(data)
  const columns =
    header?.map((cell) =>
      labels.get(
        cell
          .trim()
          .toLowerCase()
          .replace(/ *\(rm\)$/, '')
      )
    ) ?? []
  if (columns.filter(Boolean).length >= 2 && (columns.includes('unit') || columns.includes('buyerName'))) {
    const records = rows.filter((row) => row.some((cell) => cell.trim()))
    if (records.length !== 1 || records[0].length !== columns.length) {
      return {
        kind: 'create',
        fields: {},
        error: 'Paste a header and one booking row with the same number of columns.'
      }
    }
    records[0].forEach((value, i) => add(columns[i], value))
  } else {
    const details = data.replace(/[?.]$/, '')
    const matches = [...details.matchAll(label)]
    if (!request && matches[0]?.index !== 0) return null
    const prefix = details.slice(0, matches[0]?.index)
    if (/^for\s+/i.test(prefix))
      add(
        'buyerName',
        prefix
          .replace(/^for\s+/i, '')
          .trim()
          .replace(/[:,;|]$/, '')
      )
    matches.forEach((match, i) => {
      const value = details.slice(match.index + match[0].length, matches[i + 1]?.index).trim()
      add(labels.get(match[1].toLowerCase()), value.replace(/[,;|]$/, ''))
    })
    if (!request && (!(fields.unit || fields.buyerName) || (Object.keys(fields).length < 2 && !conflict))) return null
  }
  if (conflict)
    return { kind: 'create', fields: {}, error: 'A field has conflicting values. Paste one value per field.' }
  return { kind: 'create', fields }
}
