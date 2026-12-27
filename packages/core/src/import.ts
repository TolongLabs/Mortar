/**
 * Booking sheet intake: turns the rows of a team's spreadsheet (CSV text, or
 * the cells an XLSX reader hands back) into bookings Mortar can hold. Pure and
 * framework-free, so the browser previews exactly what the server re-checks.
 * Nothing here reads a file or talks to the network: parsing stays in the
 * browser, and only the rows a person chose to import reach the server.
 */
import { DEFAULT_PROJECT_SETTINGS, type ProjectSettings } from './projectSettings'
import { incomeConfirmNotice, priceConfirmNotice, roundedNotice } from './numberInput'
import type { Booking, Buyer, Financing, IsoDate, Persona, PreApproval } from './types'
import { isLayoutUnit, layoutUnit } from './units'
import { diffDays } from './sim/dates'

/** One cell as a reader hands it over: text from CSV; text, numbers or dates from XLSX. */
export type SheetCell = string | number | boolean | Date | null | undefined

/** A booking before the server numbers it. */
export type BookingDraft = Omit<Booking, 'id'>

export type SheetField =
  | 'unit'
  | 'buyerName'
  | 'ic'
  | 'phone'
  | 'priceRm'
  | 'bookingDate'
  | 'grossMonthlyIncomeRm'
  | 'monthlyCommitmentsRm'
  | 'propertiesOwned'
  | 'age'
  | 'project'
  | 'salesOwner'
  | 'legalFirm'
  | 'financing'
  | 'bankApplied'
  | 'preApproval'

/** Columns a sheet must carry: what the booking form captures, plus the income the risk check needs. */
export const REQUIRED_FIELDS: readonly SheetField[] = [
  'unit',
  'buyerName',
  'ic',
  'phone',
  'priceRm',
  'bookingDate',
  'grossMonthlyIncomeRm'
]

export const SHEET_FIELD_LABELS: Record<SheetField, string> = {
  unit: 'Unit',
  buyerName: 'Buyer Name',
  ic: 'IC Number',
  phone: 'Phone',
  priceRm: 'Price',
  bookingDate: 'Booking Date',
  grossMonthlyIncomeRm: 'Gross Monthly Income',
  monthlyCommitmentsRm: 'Monthly Commitments',
  propertiesOwned: 'Properties Owned',
  age: 'Age',
  project: 'Project',
  salesOwner: 'Sales Agent',
  legalFirm: 'Solicitor',
  financing: 'Financing',
  bankApplied: 'Bank Applied',
  preApproval: 'Pre-Approval'
}

/**
 * Header spellings per field, compared after lower-casing and dropping
 * everything but letters and digits, with or without a leading or trailing
 * `rm` (so `Price (RM)` reads as `price` and `Law Firm` stays `lawfirm`).
 */
const HEADER_NAMES: Record<SheetField, string[]> = {
  unit: ['unit', 'unitno', 'unitnumber', 'unitcode', 'lot', 'lotno', 'parcel', 'parcelno'],
  buyerName: ['buyer', 'buyername', 'purchaser', 'purchasername', 'name', 'customer', 'customername'],
  ic: ['ic', 'icno', 'icnumber', 'nric', 'nricno', 'mykad', 'mykadno', 'identitycard', 'icpassport', 'icpassportno'],
  phone: ['phone', 'phoneno', 'phonenumber', 'contact', 'contactno', 'mobile', 'mobileno', 'hp', 'hpno', 'tel'],
  priceRm: ['price', 'spaprice', 'nettprice', 'netprice', 'sellingprice', 'purchaseprice', 'unitprice'],
  bookingDate: ['bookingdate', 'datebooked', 'bookedon', 'booked', 'date', 'bookdate'],
  grossMonthlyIncomeRm: ['grossmonthlyincome', 'monthlyincome', 'grossincome', 'income', 'salary'],
  monthlyCommitmentsRm: ['monthlycommitments', 'monthlycommitment', 'commitments', 'existingcommitments'],
  propertiesOwned: ['propertiesowned', 'propertyowned', 'existingproperties', 'noofproperties'],
  age: ['age', 'buyerage'],
  project: ['project', 'projectname', 'development'],
  salesOwner: ['salesagent', 'agent', 'salesperson', 'negotiator', 'salesowner', 'salesexecutive'],
  legalFirm: ['solicitor', 'lawfirm', 'legalfirm', 'lawyer', 'panelsolicitor'],
  financing: ['financing', 'financingplan'],
  bankApplied: ['bankapplied', 'bank', 'loanbank'],
  preApproval: ['preapproval', 'preapproved', 'loanpreapproval']
}

/** Optional Loan Readiness answers a booking may carry; never required, never blocking. */
export const FINANCING_LABELS: Record<Financing, string> = {
  cash: 'Cash',
  bank_loan: 'Bank Loan',
  not_sure: 'Not Sure'
}
export const PRE_APPROVAL_LABELS: Record<PreApproval, string> = { yes: 'Yes', no: 'No', not_yet: 'Not Yet' }
export const MAX_BANK_APPLIED = 80

const answerKey = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '')
function readChoice<T extends string>(value: string, labels: Record<T, string>): T | null {
  const key = answerKey(value)
  return (Object.keys(labels) as T[]).find((k) => answerKey(k) === key || answerKey(labels[k]) === key) ?? null
}
export const readFinancing = (value: string): Financing | null => readChoice(value, FINANCING_LABELS)
export const readPreApproval = (value: string): PreApproval | null => readChoice(value, PRE_APPROVAL_LABELS)

/** What a booking takes from the desk when the sheet leaves it out. */
export interface SheetDefaults {
  project: string
  salesOwner: string
  loanOwner: string
  legalFirm: string
}

export interface SheetRow {
  /** The sheet's own row number, as the spreadsheet shows it. */
  line: number
  /** The unit and buyer as read, so a row with errors can still be found in the sheet. */
  unit: string
  buyerName: string
  /** `null` when the row has errors. */
  draft: BookingDraft | null
  errors: string[]
  /** Accepted, but something was assumed. */
  warnings: string[]
  /** An outlier price or income: a person must tick to confirm before the row is imported. */
  needsConfirm: boolean
}

export interface SheetReading {
  /** Row the headers were found on; `null` when no row looks like a header. */
  headerLine: number | null
  /** Matched fields and the header text as the sheet wrote it. */
  columns: Partial<Record<SheetField, string>>
  /** Required columns the sheet does not carry; rows are not read while any is missing. */
  missing: SheetField[]
  /** Sheet-wide assumptions, e.g. a column that is absent so a default applies. */
  notes: string[]
  rows: SheetRow[]
}

export interface ReadSheetOptions {
  /** The desks' today; a booking dated after it cannot exist yet. */
  referenceDate: IsoDate
  defaults: SheetDefaults
  /** Units already held by an open booking, keyed by `unitKey`, mapped to that booking's id. */
  held?: ReadonlyMap<string, string>
  /** The project layout: units in it are written its way, and a label its numbering would not write is refused. */
  settings?: ProjectSettings
  /** Who is importing: a Sales Admin's rows are all assigned to them, so another agent's name is warned. */
  viewer?: { persona: Persona; name: string }
  /** The sales profiles a Manager may assign; an agent name outside them is refused by the server, so the row is To Fix. */
  salesProfiles?: readonly string[]
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAY_MS = 86_400_000
/** Excel's day zero; serial 1 is 1 Jan 1900 (the 1900 leap-year bug is past by 1 Mar 1900). */
const EXCEL_EPOCH = Date.UTC(1899, 11, 30)
/** Limits `readBookingSheet` and `checkBookingDraft` share, so a row shown Ready is never refused. */
const MIN_PRICE_RM = 10_000
const MAX_PRICE_RM = 2_000_000_000
const MAX_PROPERTIES = 99
/** `2/9/2026`, `02-09-26`, `2.9.2026`: two numbers and a year, in an order the sheet does not state. */
const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/

/** Which number comes first in a sheet's `d/m/y`-style dates. */
export type DateOrder = 'day-first' | 'month-first'

/** The key two bookings share when they hold the same unit of the same project. */
export function unitKey(project: string, unit: string): string {
  return `${project.trim().toLowerCase()}|${unit.trim().toUpperCase()}`
}

/** `18 Sep 2026`, the house date format, for messages built here. */
function houseDate(date: IsoDate): string {
  const month = MONTHS[Number(date.slice(5, 7)) - 1]
  return `${Number(date.slice(8, 10))} ${month[0].toUpperCase()}${month.slice(1)} ${date.slice(0, 4)}`
}

const headerFields = new Map<string, SheetField>()
for (const field of Object.keys(HEADER_NAMES) as SheetField[]) {
  for (const name of HEADER_NAMES[field]) headerFields.set(name, field)
}

/** Match a sheet header as written, or with an RM prefix or suffix trimmed. */
export function sheetFieldForHeader(value: string): SheetField | undefined {
  const flat = value.toLowerCase().replace(/[^a-z0-9]/g, '')
  return (
    headerFields.get(flat) ?? headerFields.get(flat.replace(/^rm/, '')) ?? headerFields.get(flat.replace(/rm$/, ''))
  )
}

function text(cell: SheetCell): string {
  if (cell == null) return ''
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? '' : cell.toISOString().slice(0, 10)
  return String(cell).trim()
}

/** `RM 650,000.00`, `650000` or a numeric cell; `null` when it is not a plain amount. */
export function parseAmount(cell: SheetCell): number | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null
  const flat = text(cell)
    .replace(/^rm\s*/i, '')
    .replace(/[,\s]/g, '')
  return /^\d+(\.\d+)?$/.test(flat) ? Number(flat) : null
}

function isoFromParts(year: number, month: number, day: number): IsoDate | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const d = new Date(Date.UTC(year, month - 1, day))
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null
  return d.toISOString().slice(0, 10)
}

/**
 * A booking date as sheets write it: an XLSX date cell, an Excel serial
 * number, `2026-09-02`, `2 Sep 2026`, or two numbers and a year (`2/9/2026`,
 * `02-09-26`) read in `order`: day first by default, the Malaysian order.
 * `null` when it cannot be read with certainty.
 */
export function parseSheetDate(cell: SheetCell, order: DateOrder = 'day-first'): IsoDate | null {
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? null : cell.toISOString().slice(0, 10)
  if (typeof cell === 'number') {
    if (!Number.isFinite(cell) || cell < 32_874 || cell > 73_051) return null // 1990 to 2099
    return new Date(EXCEL_EPOCH + Math.floor(cell) * DAY_MS).toISOString().slice(0, 10)
  }
  const value = text(cell).toLowerCase()
  const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y))
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[t\s].*)?$/.exec(value)
  if (m) return isoFromParts(Number(m[1]), Number(m[2]), Number(m[3]))
  m = NUMERIC_DATE.exec(value)
  if (m) {
    const [day, month] = order === 'day-first' ? [m[1], m[2]] : [m[2], m[1]]
    return isoFromParts(fullYear(m[3]), Number(month), Number(day))
  }
  m = /^(\d{1,2})[\s/-]*([a-z]{3,9})[\s/,-]*(\d{4}|\d{2})$/.exec(value)
  if (m) {
    const month = MONTHS.indexOf(m[2].slice(0, 3)) + 1
    return month > 0 ? isoFromParts(fullYear(m[3]), month, Number(m[1])) : null
  }
  return null
}

/**
 * Reads a whole date column to decide its order, since one `2/9/2026` cannot.
 * A value whose first number is over 12 (`15/9/2026`) proves day first; one
 * whose second is over 12 (`9/15/2026`) proves month first. Day first wins
 * unless only month-first proof exists. `evidence` says what was seen, so the
 * review can tell the reader when the order was a guess or the column is mixed.
 */
export function detectDateOrder(cells: SheetCell[]): {
  order: DateOrder
  evidence: 'day-first' | 'month-first' | 'mixed' | 'none' | 'no-numeric-dates'
} {
  let dayFirst = false
  let monthFirst = false
  let numeric = false
  for (const cell of cells) {
    if (typeof cell !== 'string') continue
    const m = NUMERIC_DATE.exec(cell.trim())
    if (!m) continue
    numeric = true
    const [a, b] = [Number(m[1]), Number(m[2])]
    if (a > 12 && b <= 12) dayFirst = true
    if (b > 12 && a <= 12) monthFirst = true
  }
  if (!numeric) return { order: 'day-first', evidence: 'no-numeric-dates' }
  if (dayFirst && monthFirst) return { order: 'day-first', evidence: 'mixed' }
  if (monthFirst) return { order: 'month-first', evidence: 'month-first' }
  return { order: 'day-first', evidence: dayFirst ? 'day-first' : 'none' }
}

/**
 * A MyKad number in the house `YYMMDD-PB-NNNN` form, with the birth date it
 * encodes; any other identity number (a passport) is kept as written, with no
 * birth date. `raw` takes the cell as the reader handed it over, not
 * pre-stringified: a MyKad born 2000 or later starts with `0`, which Excel
 * drops when the column is a number rather than text (`050101145678` reads
 * back as `50101145678`), so an 11-digit value is padded back to 12 only when
 * the cell was actually numeric, an 11-digit *text* value is left alone,
 * since that is what was actually written.
 */
export function readIc(raw: SheetCell, referenceDate: IsoDate): { ic: string; birthDate: IsoDate | null } {
  let digits = text(raw).replace(/[\s-]/g, '')
  if (typeof raw === 'number' && /^\d{11}$/.test(digits)) digits = `0${digits}`
  if (!/^\d{12}$/.test(digits)) return { ic: text(raw).toUpperCase(), birthDate: null }
  const ic = `${digits.slice(0, 6)}-${digits.slice(6, 8)}-${digits.slice(8)}`
  const yy = Number(digits.slice(0, 2))
  const century = 2000 + yy > Number(referenceDate.slice(0, 4)) ? 1900 : 2000
  return { ic, birthDate: isoFromParts(century + yy, Number(digits.slice(2, 4)), Number(digits.slice(4, 6))) }
}

/** Whole years from `birthDate` to `on`. */
function ageOn(birthDate: IsoDate, on: IsoDate): number {
  let years = Number(on.slice(0, 4)) - Number(birthDate.slice(0, 4))
  if (on.slice(5) < birthDate.slice(5)) years -= 1
  return years
}

/** Finds the header row among the first ten, so a title or a blank line above it is fine. */
function findHeader(cells: SheetCell[][]): { line: number; columns: Map<SheetField, number> } | null {
  for (let r = 0; r < Math.min(10, cells.length); r++) {
    const columns = new Map<SheetField, number>()
    ;(cells[r] ?? []).forEach((cell, c) => {
      const field = sheetFieldForHeader(text(cell))
      if (field && !columns.has(field)) columns.set(field, c)
    })
    if (columns.size >= 3) return { line: r + 1, columns }
  }
  return null
}

/** Reads a booking sheet into rows ready to import, each with its errors and warnings. */
export function readBookingSheet(cells: SheetCell[][], options: ReadSheetOptions): SheetReading {
  const { referenceDate, defaults } = options
  const header = findHeader(cells)
  if (!header) {
    return { headerLine: null, columns: {}, missing: [...REQUIRED_FIELDS], notes: [], rows: [] }
  }
  const headerCells = cells[header.line - 1]
  const columns: Partial<Record<SheetField, string>> = {}
  for (const [field, c] of header.columns) columns[field] = text(headerCells[c])
  const missing = REQUIRED_FIELDS.filter((f) => !header.columns.has(f))
  if (missing.length > 0) return { headerLine: header.line, columns, missing, notes: [], rows: [] }

  const has = (field: SheetField) => header.columns.has(field)
  const notes: string[] = []
  if (!has('monthlyCommitmentsRm')) notes.push('No Monthly Commitments Column, So Commitments Count As RM 0')
  if (!has('propertiesOwned')) notes.push('No Properties Owned Column, So Every Buyer Counts As A First-Time Buyer')
  if (!has('project')) notes.push(`No Project Column, So Every Unit Joins ${defaults.project}`)

  const dateColumn = header.columns.get('bookingDate')!
  const dates = detectDateOrder(cells.slice(header.line).map((row) => row?.[dateColumn]))
  if (dates.evidence === 'month-first') {
    notes.push('Booking Dates Are Written Month First (As In 9/15/2026), So They Were Read That Way')
  } else if (dates.evidence === 'none') {
    notes.push('Booking Dates Were Read Day First (2/9/2026 Is 2 Sep); Check Them If The Sheet Writes Month First')
  } else if (dates.evidence === 'mixed') {
    notes.push('Booking Dates Mix Day-First And Month-First Writing; Rows That Cannot Be Read Day First Are Marked')
  }

  const rows: SheetRow[] = []
  const seen = new Map<string, number>()
  for (let r = header.line; r < cells.length; r++) {
    const row = cells[r] ?? []
    const cell = (field: SheetField): SheetCell => {
      const c = header.columns.get(field)
      return c === undefined ? null : row[c]
    }
    if ([...header.columns.values()].every((c) => text(row[c]) === '')) continue

    const line = r + 1
    const errors: string[] = []
    const warnings: string[] = []
    let needsConfirm = false

    let unit = text(cell('unit')).toUpperCase()
    if (!unit) errors.push('Unit Missing')
    else if (options.settings) {
      const placed = layoutUnit(unit, options.settings)
      if ('problem' in placed) errors.push(placed.problem)
      else {
        unit = placed.code
        if (!isLayoutUnit(unit, options.settings)) warnings.push('Outside Project Layout, Will Not Show On Sales Chart')
      }
    }
    const name = text(cell('buyerName'))
    if (!name) errors.push('Buyer Name Missing')
    const phone = text(cell('phone'))
    if (!phone) errors.push('Phone Missing')

    const icRaw = text(cell('ic'))
    const { ic, birthDate } = readIc(cell('ic'), referenceDate)
    if (!icRaw) errors.push('IC Number Missing')

    const price = parseAmount(cell('priceRm'))
    if (price === null) errors.push(text(cell('priceRm')) ? 'Price Is Not An Amount' : 'Price Missing')
    else if (price < MIN_PRICE_RM) errors.push('Price Below RM 10,000, Check The Figure')
    else if (price > MAX_PRICE_RM) errors.push('Price Above RM 2,000,000,000, Check The Figure')

    if (price !== null && price >= MIN_PRICE_RM && price <= MAX_PRICE_RM) {
      const rounded = roundedNotice('Price', price, Math.round(price))
      if (rounded) warnings.push(rounded)
      const outlier = priceConfirmNotice(
        Math.round(price),
        options.settings?.defaultPriceRm ?? DEFAULT_PROJECT_SETTINGS.defaultPriceRm
      )
      if (outlier) {
        warnings.push(outlier)
        needsConfirm = true
      }
    }

    const bookingDate = parseSheetDate(cell('bookingDate'), dates.order)
    if (bookingDate === null) {
      errors.push(text(cell('bookingDate')) ? 'Booking Date Not Recognised' : 'Booking Date Missing')
    } else if (bookingDate > referenceDate) {
      errors.push(`Booking Date Is After ${houseDate(referenceDate)}, Today On The Desks`)
    }

    const income = parseAmount(cell('grossMonthlyIncomeRm'))
    if (income === null) {
      errors.push(text(cell('grossMonthlyIncomeRm')) ? 'Income Is Not An Amount' : 'Gross Monthly Income Missing')
    } else if (Math.round(income) < 1) errors.push('Gross Monthly Income Must Be Above RM 0')
    else {
      const rounded = roundedNotice('Income', income, Math.round(income))
      if (rounded) warnings.push(rounded)
      const outlier = incomeConfirmNotice(Math.round(income))
      if (outlier) {
        warnings.push(outlier)
        needsConfirm = true
      }
    }

    // A number cell can hold a negative that a text cell's pattern would refuse,
    // so the limits are checked on the value, the same limits the server applies.
    let commitments = 0
    if (has('monthlyCommitmentsRm')) {
      const value = parseAmount(cell('monthlyCommitmentsRm'))
      if (value !== null && value >= 0) commitments = value
      else if (value !== null) errors.push('Commitments Cannot Be Negative')
      else if (text(cell('monthlyCommitmentsRm'))) errors.push('Commitments Are Not An Amount')
      else warnings.push('Commitments Blank, Counted As RM 0')
    }

    let propertiesOwned = 0
    if (has('propertiesOwned')) {
      const value = parseAmount(cell('propertiesOwned'))
      if (value !== null && Number.isInteger(value) && value >= 0 && value <= MAX_PROPERTIES) propertiesOwned = value
      else if (value !== null && Number.isInteger(value)) errors.push(`Properties Owned Must Be 0 To ${MAX_PROPERTIES}`)
      else if (text(cell('propertiesOwned'))) errors.push('Properties Owned Is Not A Whole Number')
      else warnings.push('Properties Owned Blank, Counted As None')
    }

    // The IC is the better source; the age column covers passports.
    let age: number | null = birthDate ? ageOn(birthDate, referenceDate) : null
    if (age === null && has('age')) {
      const value = parseAmount(cell('age'))
      if (value !== null && Number.isInteger(value)) age = value
    }
    if (icRaw && age === null) {
      errors.push(has('age') ? 'Age Missing, And The IC Is Not A MyKad Number' : 'Age Not Readable From The IC')
    } else if (age !== null && (age < 18 || age > 100)) errors.push(`Buyer Age ${age} Is Outside 18 To 100`)

    const loanReadiness: Pick<BookingDraft, 'financing' | 'bankApplied' | 'preApproval'> = {}
    const financingText = text(cell('financing'))
    if (financingText) {
      const v = readFinancing(financingText)
      if (v) loanReadiness.financing = v
      else errors.push(`Financing "${financingText}" Not Recognised, Use Cash, Bank Loan Or Not Sure`)
    }
    const bankText = text(cell('bankApplied'))
    if (bankText.length > MAX_BANK_APPLIED) errors.push(`Bank Applied Is Over ${MAX_BANK_APPLIED} Characters`)
    else if (bankText) loanReadiness.bankApplied = bankText
    const preText = text(cell('preApproval'))
    if (preText) {
      const v = readPreApproval(preText)
      if (v) loanReadiness.preApproval = v
      else errors.push(`Pre-Approval "${preText}" Not Recognised, Use Yes, No Or Not Yet`)
    }

    let salesOwner = text(cell('salesOwner')) || defaults.salesOwner
    const { viewer, salesProfiles } = options
    if (viewer?.persona === 'sales-admin') {
      // The server gives a Sales Admin's import to the Sales Admin, whatever the sheet says.
      if (salesOwner.toLowerCase() !== viewer.name.toLowerCase()) warnings.push(`Assigned To ${viewer.name} On Import`)
      salesOwner = viewer.name
    } else if (viewer?.persona === 'manager' && salesProfiles) {
      const named = salesProfiles.find((name) => name.toLowerCase() === salesOwner.toLowerCase())
      if (named) salesOwner = named
      else errors.push(`Sales Agent ${salesOwner} Not Recognised, Pick From: ${salesProfiles.join(', ')}`)
    }

    const project = text(cell('project')) || defaults.project
    if (unit) {
      const key = unitKey(project, unit)
      const earlier = seen.get(key)
      if (earlier !== undefined) errors.push(`Unit Also On Row ${earlier}`)
      else seen.set(key, line)
      const holder = options.held?.get(key)
      if (holder) errors.push(`Unit Already Held By ${holder}`)
    }

    if (errors.length > 0 || price === null || bookingDate === null || income === null || age === null) {
      rows.push({ line, unit, buyerName: name, draft: null, errors, warnings, needsConfirm: false })
      continue
    }
    const buyer: Buyer = {
      name,
      ic,
      phone,
      age,
      grossMonthlyIncomeRm: Math.round(income),
      monthlyCommitmentsRm: Math.round(commitments),
      propertiesOwned
    }
    const draft: BookingDraft = {
      project,
      unit,
      priceRm: Math.round(price),
      bookingDate,
      buyer,
      salesOwner,
      loanOwner: defaults.loanOwner,
      legalFirm: text(cell('legalFirm')) || defaults.legalFirm,
      ...loanReadiness
    }
    // The server runs this same check on the batch and refuses all of it on one
    // failure, so a row it would refuse is never shown as Ready (issue #4).
    const refused = checkBookingDraft(draft, referenceDate)
    if (refused.length > 0) {
      rows.push({
        line,
        unit,
        buyerName: name,
        draft: null,
        errors: refused.map((p) => `Mortar Would Refuse: ${p}`),
        warnings,
        needsConfirm: false
      })
      continue
    }
    rows.push({ line, unit, buyerName: name, draft, errors, warnings, needsConfirm })
  }
  return { headerLine: header.line, columns, missing, notes, rows }
}

/**
 * Splits CSV text into rows of cells: quoted fields, doubled quotes, CRLF, a
 * leading byte-order mark, and a semicolon or tab delimiter where the header
 * line uses one (as Excel does in some locales).
 */
export function parseCsv(input: string): string[][] {
  const source = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input
  const firstLine = source.slice(0, source.search(/\r?\n|$/))
  const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length - 1] as const)
  const delimiter = counts.reduce((best, next) => (next[1] > best[1] ? next : best))[0]

  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"' && field === '') quoted = true
    else if (ch === delimiter) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const isCount = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

/**
 * The server's check on a draft that arrived over the wire: the same limits
 * `readBookingSheet` applies, on the finished shape. Returns the problems;
 * empty means the draft is safe to store.
 */
export function checkBookingDraft(value: unknown, referenceDate: IsoDate): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return ['Not A Booking']
  const d = value as Record<string, unknown>
  const b = (d.buyer ?? {}) as Record<string, unknown>
  const problems: string[] = []
  for (const key of ['project', 'unit', 'salesOwner', 'loanOwner', 'legalFirm'] as const) {
    if (!isText(d[key])) problems.push(`${key} is required`)
  }
  for (const key of ['name', 'ic', 'phone'] as const) {
    if (!isText(b[key])) problems.push(`buyer.${key} is required`)
  }
  if (!isCount(d.priceRm, MIN_PRICE_RM, MAX_PRICE_RM)) {
    problems.push(`priceRm must be a whole number from ${MIN_PRICE_RM} to ${MAX_PRICE_RM}`)
  }
  if (typeof d.bookingDate !== 'string' || parseSheetDate(d.bookingDate) !== d.bookingDate) {
    problems.push('bookingDate must be a YYYY-MM-DD date')
  } else if (diffDays(d.bookingDate, referenceDate) < 0) problems.push(`bookingDate is after ${referenceDate}`)
  if (!isCount(b.age, 18, 100)) problems.push('buyer.age must be a whole number from 18 to 100')
  if (!isCount(b.grossMonthlyIncomeRm, 1)) problems.push('buyer.grossMonthlyIncomeRm must be a positive whole number')
  if (!isCount(b.monthlyCommitmentsRm, 0)) problems.push('buyer.monthlyCommitmentsRm must be a whole number')
  if (!isCount(b.propertiesOwned, 0, MAX_PROPERTIES)) {
    problems.push(`buyer.propertiesOwned must be a whole number from 0 to ${MAX_PROPERTIES}`)
  }
  if (
    d.financing != null &&
    !(typeof d.financing === 'string' && Object.prototype.hasOwnProperty.call(FINANCING_LABELS, d.financing))
  ) {
    problems.push('financing must be cash, bank_loan or not_sure')
  }
  if (
    d.bankApplied != null &&
    !(typeof d.bankApplied === 'string' && d.bankApplied.trim().length <= MAX_BANK_APPLIED)
  ) {
    problems.push(`bankApplied must be text of at most ${MAX_BANK_APPLIED} characters`)
  }
  if (
    d.preApproval != null &&
    !(typeof d.preApproval === 'string' && Object.prototype.hasOwnProperty.call(PRE_APPROVAL_LABELS, d.preApproval))
  ) {
    problems.push('preApproval must be yes, no or not_yet')
  }
  return problems
}
