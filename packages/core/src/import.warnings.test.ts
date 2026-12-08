/**
 * AC-A35: sheet review warns before import. `ReadSheetOptions` gains the optional
 * `viewer: { persona, name }` and `salesProfiles: string[]` (pinned in the brief check); with neither,
 * reading is unchanged. Messages: `Assigned To <name> On Import`, a `To Fix` error naming the available
 * sales profiles, and `Outside Project Layout, Will Not Show On Sales Chart`.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE, STORIES, generate } from './index'
import { projectUnits } from './units'
import { parseCsv, readBookingSheet, unitKey, type ReadSheetOptions } from './import'
import { DEFAULT_PROJECT_SETTINGS } from './projectSettings'

const SETTINGS = DEFAULT_PROJECT_SETTINGS
const SALES = ['Nurul Aina', 'Farah Izzati']
const DEFAULTS = {
  project: SETTINGS.projectName,
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Unassigned'
}
const base: ReadSheetOptions = { referenceDate: '2026-09-18', defaults: DEFAULTS, settings: SETTINGS }
const asSalesAdmin = {
  ...base,
  viewer: { persona: 'sales-admin', name: 'Nurul Aina' },
  salesProfiles: SALES
} as ReadSheetOptions
const asManager = {
  ...base,
  viewer: { persona: 'manager', name: 'Robert Khoo' },
  salesProfiles: SALES
} as ReadSheetOptions

// The eyeball ends its warning lines with a full stop and the proposal with a comma mid-sentence; accept both.
const ASSIGNED = /^Assigned To Nurul Aina On Import\.?$/
const OUTSIDE = /^Outside Project Layout[,.] Will Not Show On Sales Chart\.?$/
const has = (warnings: string[], pattern: RegExp) => warnings.some((w) => pattern.test(w))

const HEADER =
  'Unit No,Purchaser Name,IC Number,Phone,SPA Price (RM),Booking Date,Gross Monthly Income (RM),Sales Agent'
const row = (unit: string, agent: string, n = 1) =>
  `${unit},Test Buyer ${n},92031${n}-00-000${n},+60 00-000 010${n},"548,000",1/9/2026,"7,200",${agent}`
const sheet = (...rows: string[]) => parseCsv([HEADER, ...rows].join('\n'))

// A unit that is in the default layout and held by nobody in these tests.
const [IN_LAYOUT, IN_2, IN_3] = generate({
  seed: DEFAULT_SEED,
  referenceDate: REFERENCE_DATE,
  bookings: 140
}).bookings.map((b) => b.unit) as [string, string, string]

describe('sales agent column', () => {
  it('warns a Sales Admin when the row names someone else, and keeps the row Ready', () => {
    const [other, own, blank] = readBookingSheet(
      sheet(row(IN_LAYOUT, 'Farah Izzati', 1), row(IN_2, 'Nurul Aina', 2), row(IN_3, '', 3)),
      asSalesAdmin
    ).rows
    expect(other!.draft).not.toBeNull()
    expect(has(other!.warnings, ASSIGNED)).toBe(true)
    expect(own!.warnings.join(' ')).not.toContain('Assigned To')
    expect(blank!.warnings.join(' ')).not.toContain('Assigned To')
  })

  it('marks a Manager row To Fix when the agent is not a sales profile, naming the profiles', () => {
    const [unknown, known] = readBookingSheet(
      sheet(row(IN_LAYOUT, 'Jason Lee Agency', 1), row(IN_2, 'Farah Izzati', 2)),
      asManager
    ).rows
    expect(unknown!.draft).toBeNull()
    for (const name of SALES) expect(unknown!.errors.join(' | ')).toContain(name)
    expect(known!.draft).not.toBeNull()
    expect(known!.draft!.salesOwner).toBe('Farah Izzati')
    expect(known!.warnings.join(' ')).not.toContain('Assigned To')
  })

  it('leaves reading unchanged when no viewer is given', () => {
    const [plain] = readBookingSheet(sheet(row(IN_LAYOUT, 'Whoever Is Written')), base).rows
    expect(plain!.draft!.salesOwner).toBe('Whoever Is Written')
    expect(plain!.warnings).toEqual([])
  })
})

describe('units outside the project layout', () => {
  it('warns for any viewer when the unit is not in the layout, and keeps the row Ready', () => {
    for (const options of [asSalesAdmin, asManager]) {
      const [out] = readBookingSheet(sheet(row('D-05-01', '')), options).rows
      expect(out!.draft).not.toBeNull()
      expect(has(out!.warnings, OUTSIDE)).toBe(true)
    }
  })
  it('does not warn for a unit inside the layout', () => {
    const [inside] = readBookingSheet(sheet(row(IN_LAYOUT, '')), asManager).rows
    expect(has(inside!.warnings, OUTSIDE)).toBe(false)
  })
})

describe('the downloadable CSV template', () => {
  const template = parseCsv(
    readFileSync(new URL('../../../frontend/public/booking-sheet-template.csv', import.meta.url), 'utf8')
  )
  const demo = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
  const held = new Map(
    [...demo.bookings, ...STORIES.map((s) => s.booking)].map((b) => [unitKey(b.project, b.unit), b.id] as const)
  )

  it('sits in the demo layout and free of every demo booking, so it imports straight away', () => {
    expect(demo.bookings[0]!.project).toBe(SETTINGS.projectName)
    const reading = readBookingSheet(template, { ...asManager, held })
    expect(reading.rows.length).toBeGreaterThanOrEqual(3)
    const codes = new Set(projectUnits(SETTINGS).map((u) => u.code))
    for (const r of reading.rows) {
      expect(codes.has(r.draft?.unit ?? r.unit), `${r.unit} is inside the layout`).toBe(true)
      expect(r.errors, `row ${r.line}`).toEqual([])
      expect(r.warnings, `row ${r.line}`).toEqual([])
      expect(r.draft).not.toBeNull()
    }
  })

  it('as Sales Admin Nurul Aina, warns only on the rows that name Farah Izzati', () => {
    const reading = readBookingSheet(template, { ...asSalesAdmin, held })
    const farah = reading.rows.filter((r) => has(r.warnings, ASSIGNED))
    expect(farah.length).toBeGreaterThanOrEqual(1)
    for (const r of reading.rows) {
      expect(r.draft).not.toBeNull()
      expect(r.warnings.filter((w) => !ASSIGNED.test(w))).toEqual([])
    }
  })
})
