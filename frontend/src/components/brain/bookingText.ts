import { parseCsv, parseSheetDate, sheetFieldForHeader, type SheetCell, type SheetField } from '@mortar/core'

export type BookingFields = Partial<Record<SheetField, string>>
export type Reading = { kind: 'help' | 'create' | 'suggest'; fields: BookingFields; error?: string; multiple?: boolean }

const leadIn =
  /^(?:(?:can|could|would) (?:you|i) |i (?:want|need|would like) to |i['’]d like to )?(?:please )?(?:help me (?:to )?)?/i
const command =
  /^(?:(?:create|make|add|import|start) (?:this as )?(?:(?:a|this) )?(?:new )?|open (?:up )?(?:a (?:new )?|new )|new )(?:booking|case)\b/i
const requirements =
  /^(?:how (?:do i|can i|to)|(?:what|which)(?: (?:data|fields|information|details))? (?:do (?:i|you|we) need|(?:is|are) (?:required|needed))) (?:to |for )?(?:(?:create|add|import|start|open) (?:a )?(?:new )?|a new )(?:booking|case)\s*\??$/i

function error(message: string): Reading {
  return { kind: 'create', fields: {}, error: message }
}

// Try the longest header first, so "Buyer Name" wins over "Buyer".
function lineLabels(line: string) {
  const labels: { field: SheetField; start: number; end: number }[] = []
  let end = 0
  for (const match of line.matchAll(/(?:^|[\s,;|])(?=([a-z]+(?:[ /-][a-z]+){0,3}))/gi)) {
    if (match.index < end) continue
    const words = match[1].split(' ')
    while (words.length) {
      const name = words.join(' ')
      words.pop()
      if (/ rm$/i.test(name)) continue
      const field = sheetFieldForHeader(name)
      if (!field) continue
      const offset = match.index + match[0].length + name.length
      const separator = line.slice(offset).match(/^(?: *\(rm\))?( *[:=] *|[ \t]+)/i)
      if (!separator) continue
      if (match.index && !separator[1].trim()) {
        if (labels[labels.length - 1]?.field === field) break
        if (field === 'priceRm' && !/^(?:rm\s*)?\d/i.test(line.slice(offset + separator[0].length))) break
      }
      end = offset + separator[0].length
      labels.push({ field, start: match.index, end })
      break
    }
  }
  return labels
}

type Entry = [SheetField, string]

function reading(entries: Entry[], request: boolean): Reading {
  const fields: BookingFields = {}
  for (const [field, value] of entries) {
    if (fields[field] && fields[field] !== value)
      return error('A field has conflicting values. Paste one value per field.')
    fields[field] = value
  }
  return { kind: request ? 'create' : 'suggest', fields }
}

function headers(row: SheetCell[]) {
  return row.map((cell) => sheetFieldForHeader(String(cell ?? '')))
}

export function readBookingRows(rows: SheetCell[][]): Reading {
  const index = rows.findIndex((row) => headers(row).filter(Boolean).length >= 2)
  if (index < 0) return error('Include a header with booking fields such as Unit and Buyer.')
  const columns = headers(rows[index])
  const records = rows.slice(index + 1).filter((row) => row.some((cell) => String(cell ?? '').trim()))
  if (records.length > 1)
    return { ...error('For multiple bookings, use Add Bookings to review the whole sheet.'), multiple: true }
  if (records.length !== 1 || records[0].length !== columns.length) {
    return error('Include a header and one booking row with the same number of columns.')
  }
  const entries: Entry[] = []
  columns.forEach((field, j) => {
    if (!field) return
    const cell = records[0][j]
    const value =
      field === 'bookingDate' && (typeof cell === 'number' || cell instanceof Date)
        ? parseSheetDate(cell)
        : String(cell ?? '').trim()
    if (value) entries.push([field, value])
  })
  return reading(entries, false)
}

// Staff and buyer names in ordinary correspondence are not enough to suggest a new booking.
const requiredDetails = new Set<SheetField>(['unit', 'priceRm', 'bookingDate', 'grossMonthlyIncomeRm'])

const blockedMessage =
  'Paste only the details of one new booking, without an existing booking ID or other instructions.'

export function readBookingText(text: string): Reading | null {
  const input = text.trim()
  const blocked = /\b(?:do not|don['’]t|never|not to|BK-\d+)\b/i.test(input)
  if (!blocked && requirements.test(input)) return { kind: 'help', fields: {} }
  // A leading or trailing tab is an empty spreadsheet cell.
  const lines = text.split(/\r?\n/).filter((line) => line.trim())
  const entries: Entry[] = []
  let request = false
  let hasContact = false
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim()
    const instruction = line.replace(leadIn, '')
    const book = instruction.match(/^book (?:unit )?([a-z0-9]+-\d+[a-z]?-\d+[a-z]?) for (.+?)[?.!]?$/i)
    if (book && !blocked) {
      request = true
      entries.push(['unit', book[1]], ['buyerName', book[2]])
      continue
    }
    const intro = command.test(instruction)
    const data = (intro ? instruction.replace(command, '') : line).replace(/^[\s:,;-]+/, '')
    if (
      i + 1 < lines.length &&
      /[;,\t]/.test(data) &&
      /[;,\t]/.test(lines[i + 1]) &&
      headers(parseCsv(data)[0]).filter(Boolean).length >= 2
    ) {
      if (blocked) return error(blockedMessage)
      const rows = parseCsv([intro ? data : raw, ...lines.slice(i + 1)].join('\n')).filter((row) => row.length > 1)
      const result = readBookingRows(rows)
      if (result.error) return result
      entries.push(...(Object.entries(result.fields) as Entry[]))
      request ||= intro || lines.slice(i + 1).some((s) => command.test(s.trim().replace(leadIn, '')))
      return reading(entries, request)
    }
    const details = data.replace(/[?.!]$/, '')
    const labels = lineLabels(details)
    const prefix = details
      .slice(0, labels[0]?.start)
      .trim()
      .replace(/\b(?:with (?:the |these )?(?:following )?details|please|on|at|in|for)$/i, '')
      .trim()
    if (intro && (!prefix || /^for\b/i.test(prefix))) {
      request = true
      const buyer = prefix
        .replace(/^for\b/i, '')
        .replace(/[:,;|]$/, '')
        .trim()
      if (buyer && !/^me$/i.test(buyer)) entries.push(['buyerName', buyer])
    }
    const contact = labels.some(
      ({ field, end }) => (field === 'ic' || field === 'phone') && /^\+?\d(?:[ -]?\d){5}/.test(details.slice(end))
    )
    hasContact ||= contact
    if (!intro && !contact && labels[0]?.start !== 0 && labels.length < 2) continue
    labels.forEach(({ field, end }, j) => {
      const value = details
        .slice(end, labels[j + 1]?.start)
        .trim()
        .replace(/[,;|]$/, '')
      if (value) entries.push([field, value])
    })
  }
  // A row with an identifier stays local even if it lacks a name or unit.
  if (hasContact) return blocked ? error(blockedMessage) : reading(entries, request)
  // Unlabelled Malaysian ICs and phone numbers should not become a chat turn either.
  if (/(?:\b\d{6}[ -]?\d{2}[ -]?\d{4}\b|(?:\+60|\b01)(?:[ -]?\d){8,10}\b)/.test(input)) {
    return error('Label the IC and phone before adding them to a new booking.')
  }
  if (!request) {
    if (
      lines.length === 1 &&
      ((entries.length < 3 && input.endsWith('?')) ||
        /^(?:who|which|what|how|when|where|why|is|are|did|does)\b/i.test(input))
    )
      return null
    if (entries.length === 2 && entries.some(([key, value]) => key === 'unit' && /\s/.test(value))) return null
    if (entries.length < 2) {
      const note = input.match(
        /^([a-z][a-z .'-]{0,50}?) (?:wants to book|booked|is booking) (?:unit )?([a-z0-9]+-\d+[a-z]?-\d+[a-z]?)[.!]?$/i
      )
      if (note) return { kind: 'suggest', fields: { buyerName: note[1], unit: note[2] } }
      return null
    }
    if (!entries.some(([key]) => requiredDetails.has(key))) return null
    if (
      lines.length === 1 &&
      (!entries.some(([key]) => key === 'unit' || key === 'buyerName') ||
        (entries.length === 2 && !/[:=,;|]/.test(input)))
    )
      return null
  }
  if (blocked) return entries.length >= 2 ? error(blockedMessage) : null
  return reading(entries, request)
}
