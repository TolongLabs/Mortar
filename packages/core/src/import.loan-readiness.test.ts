import { describe, expect, it } from 'vitest'
import {
  REQUIRED_FIELDS,
  SHEET_FIELD_LABELS,
  checkBookingDraft,
  readBookingSheet,
  type BookingDraft,
  type SheetCell
} from './import'

const DEFAULTS = {
  project: 'Aster Heights',
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates'
}

const OPTIONS = { referenceDate: '2026-09-18', defaults: DEFAULTS }

const BASE_HEADER = [
  'Unit No',
  'Purchaser Name',
  'NRIC',
  'HP No',
  'SPA Price (RM)',
  'Booking Date',
  'Monthly Income',
  'Age'
]

const BASE_ROW: SheetCell[] = [
  'A-12-03',
  'SAMPLE BUYER A',
  '000000-00-0001',
  '+60 00-000 0001',
  '650000',
  '2/9/2026',
  '8500',
  '32'
]

function validDraft(overrides: Partial<BookingDraft> = {}): BookingDraft {
  return {
    project: 'Aster Heights',
    unit: 'A-12-03',
    priceRm: 650000,
    bookingDate: '2026-09-02',
    buyer: {
      name: 'SAMPLE BUYER A',
      ic: '000000-00-0001',
      phone: '+60 00-000 0001',
      age: 32,
      grossMonthlyIncomeRm: 8500,
      monthlyCommitmentsRm: 500,
      propertiesOwned: 0
    },
    salesOwner: 'Nurul Aina',
    loanOwner: 'Tan Mei Ling',
    legalFirm: 'Khor & Associates',
    ...overrides
  }
}

describe('Loan Readiness in import.ts', () => {
  it('registers Financing, Bank Applied, and Pre-Approval as optional sheet fields', () => {
    const labels = SHEET_FIELD_LABELS as Record<string, string>
    expect(labels.financing).toBe('Financing')
    expect(labels.bankApplied).toBe('Bank Applied')
    expect(labels.preApproval).toBe('Pre-Approval')
    expect(REQUIRED_FIELDS as readonly string[]).not.toContain('financing')
    expect(REQUIRED_FIELDS as readonly string[]).not.toContain('bankApplied')
    expect(REQUIRED_FIELDS as readonly string[]).not.toContain('preApproval')
  })

  it('reads a sheet without Loan Readiness columns cleanly with no errors', () => {
    const reading = readBookingSheet([BASE_HEADER, BASE_ROW], OPTIONS)
    expect(reading.missing).toEqual([])
    expect(reading.rows).toHaveLength(1)
    expect(reading.rows[0]?.errors).toEqual([])
    expect(reading.rows[0]?.draft).toBeTruthy()
    expect(reading.rows[0]?.draft?.financing ?? null).toBeNull()
    expect(reading.rows[0]?.draft?.bankApplied ?? null).toBeNull()
    expect(reading.rows[0]?.draft?.preApproval ?? null).toBeNull()
  })

  it('reads blank Loan Readiness cells cleanly without blocking the row', () => {
    const reading = readBookingSheet(
      [
        [...BASE_HEADER, 'Financing', 'Bank Applied', 'Pre-Approval'],
        [...BASE_ROW, '', '   ', null]
      ],
      OPTIONS
    )
    expect(reading.rows[0]?.errors).toEqual([])
    expect(reading.rows[0]?.draft).toBeTruthy()
    expect(reading.rows[0]?.draft?.financing ?? null).toBeNull()
    expect(reading.rows[0]?.draft?.bankApplied ?? null).toBeNull()
    expect(reading.rows[0]?.draft?.preApproval ?? null).toBeNull()
  })

  it('ignores a Payment Method column instead of reading it as Financing', () => {
    const reading = readBookingSheet(
      [
        [...BASE_HEADER, 'Payment Method'],
        [...BASE_ROW, 'Bank Transfer']
      ],
      OPTIONS
    )
    expect(reading.columns.financing).toBeUndefined()
    expect(reading.rows[0]?.errors).toEqual([])
    expect(reading.rows[0]?.draft?.financing ?? null).toBeNull()
  })

  it('normalizes mixed casing and spacing for Financing and Pre-Approval, and trims Bank Applied', () => {
    const reading = readBookingSheet(
      [
        [...BASE_HEADER, 'Financing', 'Bank Applied', 'Pre-Approval'],
        ['A-12-01', ...BASE_ROW.slice(1), 'Bank Loan', '  Panel Bank A  ', 'Not Yet'],
        ['A-12-02', ...BASE_ROW.slice(1), 'bank_loan', 'Panel Bank B', 'yes'],
        ['A-12-03', ...BASE_ROW.slice(1), 'Not Sure', '', 'NO'],
        ['A-12-04', ...BASE_ROW.slice(1), 'cash', '', 'not_yet']
      ],
      OPTIONS
    )

    expect(reading.rows.map((r) => r.errors)).toEqual([[], [], [], []])
    expect(reading.rows[0]?.draft).toMatchObject({
      financing: 'bank_loan',
      bankApplied: 'Panel Bank A',
      preApproval: 'not_yet'
    })
    expect(reading.rows[1]?.draft).toMatchObject({
      financing: 'bank_loan',
      bankApplied: 'Panel Bank B',
      preApproval: 'yes'
    })
    expect(reading.rows[2]?.draft).toMatchObject({
      financing: 'not_sure',
      preApproval: 'no'
    })
    expect(reading.rows[3]?.draft).toMatchObject({
      financing: 'cash',
      preApproval: 'not_yet'
    })
  })

  it('accepts Bank Applied at 80 characters and rejects 81 characters or unrecognized values', () => {
    const ok80 = 'B'.repeat(80)
    const tooLong81 = 'B'.repeat(81)
    const reading = readBookingSheet(
      [
        [...BASE_HEADER, 'Financing', 'Bank Applied', 'Pre-Approval'],
        ['A-12-01', ...BASE_ROW.slice(1), 'Cash', ok80, 'Yes'],
        ['A-12-02', ...BASE_ROW.slice(1), 'Personal Loan', 'Panel Bank A', 'Pending'],
        ['A-12-03', ...BASE_ROW.slice(1), 'Bank Loan', tooLong81, 'No']
      ],
      OPTIONS
    )

    expect(reading.rows[0]?.errors).toEqual([])
    expect(reading.rows[0]?.draft?.bankApplied).toBe(ok80)

    expect(reading.rows[1]?.draft).toBeNull()
    expect(reading.rows[1]?.errors.length).toBeGreaterThanOrEqual(2)

    expect(reading.rows[2]?.draft).toBeNull()
    expect(reading.rows[2]?.errors.length).toBeGreaterThanOrEqual(1)
  })
})

describe('checkBookingDraft Loan Readiness validation', () => {
  it('accepts omitted, null, and valid Loan Readiness fields', () => {
    expect(checkBookingDraft(validDraft(), '2026-09-18')).toEqual([])
    expect(
      checkBookingDraft(validDraft({ financing: null, bankApplied: null, preApproval: null }), '2026-09-18')
    ).toEqual([])
    expect(
      checkBookingDraft(
        validDraft({
          financing: 'bank_loan',
          bankApplied: 'B'.repeat(80),
          preApproval: 'not_yet'
        }),
        '2026-09-18'
      )
    ).toEqual([])
  })

  it('rejects invalid financing, preApproval, and bankApplied over 80 characters', () => {
    expect(
      checkBookingDraft(validDraft({ financing: 'personal_loan' as BookingDraft['financing'] }), '2026-09-18').length
    ).toBeGreaterThan(0)
    expect(
      checkBookingDraft(validDraft({ preApproval: 'pending' as BookingDraft['preApproval'] }), '2026-09-18').length
    ).toBeGreaterThan(0)
    expect(checkBookingDraft(validDraft({ bankApplied: 'B'.repeat(81) }), '2026-09-18').length).toBeGreaterThan(0)
  })
})
