import { describe, expect, it } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE } from './sim/constants'
import { generateDataset } from './sim/generate'
import { forecastInsights } from './sim/insights'
import { parseCsv, readBookingSheet, type ReadSheetOptions } from './import'
import { DEFAULT_PROJECT_SETTINGS } from './projectSettings'

const SETTINGS = DEFAULT_PROJECT_SETTINGS
const DEFAULTS = {
  project: SETTINGS.projectName,
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Unassigned'
}
const OPTIONS: ReadSheetOptions = {
  referenceDate: REFERENCE_DATE,
  defaults: DEFAULTS,
  settings: SETTINGS
}

const HEADER = 'Unit No,Purchaser Name,IC Number,Phone,Age,SPA Price (RM),Booking Date,Gross Monthly Income (RM)'

function makeSheet(...rows: string[]) {
  return parseCsv([HEADER, ...rows].join('\n'))
}

describe('readBookingSheet plausibility and rounding checks', () => {
  it('flags an outlier SPA price as a warning without blocking the draft', () => {
    const reading = readBookingSheet(
      makeSheet('A-03-01,Sample Buyer,000000-00-0001,+60 00-000 0001,34,"1,500,000,000",1/9/2026,"7,200"'),
      OPTIONS
    )
    const [row] = reading.rows
    expect(row).toBeDefined()
    expect(row!.errors).toEqual([])
    expect(row!.draft).not.toBeNull()
    expect(row!.draft!.priceRm).toBe(1_500_000_000)
    expect(row!.warnings.length).toBeGreaterThan(0)
    expect(row!.warnings.join(' ')).toMatch(/outlier|unusual|price|range|high|confirm/i)
  })

  it('flags an extreme gross monthly income as a warning without blocking the draft', () => {
    const reading = readBookingSheet(
      makeSheet('A-03-02,Sample Buyer,000000-00-0002,+60 00-000 0002,34,"480,000",1/9/2026,99999999999'),
      OPTIONS
    )
    const [row] = reading.rows
    expect(row).toBeDefined()
    expect(row!.errors).toEqual([])
    expect(row!.draft).not.toBeNull()
    expect(row!.draft!.buyer.grossMonthlyIncomeRm).toBe(99_999_999_999)
    expect(row!.warnings.length).toBeGreaterThan(0)
    expect(row!.warnings.join(' ')).toMatch(/outlier|unusual|income|range|high|confirm/i)
  })

  it('does not emit outlier warnings for normal project prices and incomes', () => {
    const reading = readBookingSheet(
      makeSheet('A-03-03,Sample Buyer,000000-00-0003,+60 00-000 0003,34,"548,000",1/9/2026,"7,200"'),
      OPTIONS
    )
    const [row] = reading.rows
    expect(row).toBeDefined()
    expect(row!.errors).toEqual([])
    expect(row!.warnings).toEqual([])
  })

  it('emits a rounding notice when fractional SPA price or income is rounded to whole RM', () => {
    const reading = readBookingSheet(
      makeSheet('A-03-03A,Sample Buyer,000000-00-0004,+60 00-000 0004,34,480000.50,1/9/2026,7200.5'),
      OPTIONS
    )
    const [row] = reading.rows
    expect(row).toBeDefined()
    expect(row!.errors).toEqual([])
    expect(row!.draft).not.toBeNull()
    expect(row!.draft!.priceRm).toBe(480_001)
    expect(row!.draft!.buyer.grossMonthlyIncomeRm).toBe(7_201)
    expect(Number.isInteger(row!.draft!.priceRm)).toBe(true)
    expect(Number.isInteger(row!.draft!.buyer.grossMonthlyIncomeRm)).toBe(true)

    expect(row!.warnings).toContain('Price 480,000.5 Rounded To RM 480,001')
    expect(row!.warnings).toContain('Income 7,200.5 Rounded To RM 7,201')
    expect(row!.warnings.some((warning) => warning.includes('Confirm It Is Right'))).toBe(false)
  })

  it('keeps stored values as whole RM and preserves deterministic Manager Forecast maths', () => {
    const data = generateDataset({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 40 })
    const first = forecastInsights(data, REFERENCE_DATE)
    const second = forecastInsights(data, REFERENCE_DATE)
    expect(first).toEqual(second)
    expect(Number.isInteger(first.open.valueRm)).toBe(true)
  })
})
