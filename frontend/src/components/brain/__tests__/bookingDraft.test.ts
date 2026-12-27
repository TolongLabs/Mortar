import { expect, it } from 'vitest'
import {
  DEFAULT_PROJECT_SETTINGS,
  DEMO_PROFILES,
  PERSONA_STAFF,
  profileForPersona,
  unitKey,
  type SheetField
} from '@mortar/core'
import { checkChatBooking } from '../bookingDraft'

const settings = { ...DEFAULT_PROJECT_SETTINGS, projectName: 'Demo', defaultLawFirm: 'Sample Firm' }
const options = {
  settings,
  profile: profileForPersona('manager'),
  referenceDate: '2026-12-28',
  held: new Map<string, string>()
}
const fields = {
  unit: 'A-18-06',
  buyerName: 'Gin',
  priceRm: 'RM 480,000',
  bookingDate: '24/12/2026',
  grossMonthlyIncomeRm: 'RM 8,200'
}

it('builds one draft with disclosed sample details and the project defaults', () => {
  const result = checkChatBooking(fields, options)
  expect(result.draft).toEqual({
    project: settings.projectName,
    unit: fields.unit,
    priceRm: 480000,
    bookingDate: '2026-12-24',
    salesOwner: PERSONA_STAFF['sales-admin'].name,
    loanOwner: PERSONA_STAFF['loan-admin'].name,
    legalFirm: settings.defaultLawFirm,
    buyer: {
      name: 'Gin',
      ic: '000000-00-0001',
      phone: '+60 00-000 0000',
      age: 30,
      grossMonthlyIncomeRm: 8200,
      monthlyCommitmentsRm: 2000,
      propertiesOwned: 0
    }
  })
  expect(result.warnings.join(' ')).toMatch(/sample.*IC.*Phone.*Age.*Properties.*Commitments/i)
  expect(result.needsConfirm).toBe(false)
})

it.each(Object.keys(fields))('requires %s', (key) => {
  expect(checkChatBooking({ ...fields, [key]: ' ' }, options).draft).toBeNull()
})

it('keeps supplied details and lets a manager choose the sales agent', () => {
  const salesOwner = DEMO_PROFILES[1].name
  const result = checkChatBooking(
    {
      ...fields,
      buyerName: 'Sample Buyer',
      ic: '000000-00-0032',
      phone: '+60 00-000 0032',
      age: '41',
      monthlyCommitmentsRm: '0',
      propertiesOwned: '1',
      financing: 'Bank Loan',
      bankApplied: 'Demo Bank',
      preApproval: 'Not Yet',
      salesOwner,
      legalFirm: 'Firm B'
    },
    options
  )
  expect(result.draft).toMatchObject({
    salesOwner,
    legalFirm: 'Firm B',
    financing: 'bank_loan',
    bankApplied: 'Demo Bank',
    preApproval: 'not_yet',
    buyer: {
      name: 'Sample Buyer',
      ic: '000000-00-0032',
      phone: '+60 00-000 0032',
      age: 41,
      monthlyCommitmentsRm: 0,
      propertiesOwned: 1
    }
  })
  expect(result.warnings).toEqual([])
})

it('assigns sales admins their own bookings and refuses other desks', () => {
  for (const profile of DEMO_PROFILES.filter((p) => p.persona !== 'manager')) {
    const result = checkChatBooking(fields, { ...options, profile })
    if (profile.persona === 'sales-admin') expect(result.draft?.salesOwner).toBe(profile.name)
    else expect(result.draft).toBeNull()
  }
})

it.each<SheetField>([
  'ic',
  'phone',
  'age',
  'propertiesOwned',
  'monthlyCommitmentsRm',
  'salesOwner',
  'financing',
  'preApproval',
  'project'
])('rejects invalid %s without repeating the pasted value', (key) => {
  const result = checkChatBooking({ ...fields, [key]: 'Gin' }, options)
  expect(result.draft).toBeNull()
  expect(result.errors.length).toBeGreaterThan(0)
  expect(result.errors.join(' ')).not.toContain('Gin')
})

it('blocks unavailable units and future bookings without leaking inventory details', () => {
  const held = new Map([[unitKey(settings.projectName, fields.unit), 'private-id']])
  const result = checkChatBooking({ ...fields, unit: 'a-18-6' }, { ...options, held })
  expect(result.draft).toBeNull()
  expect(result.errors.join(' ')).not.toContain('private-id')
  expect(checkChatBooking({ ...fields, unit: 'A-99-06' }, options).draft).toBeNull()
  expect(checkChatBooking({ ...fields, bookingDate: '2026-12-29' }, options).draft).toBeNull()
})

it.each([{ priceRm: '48000000' }, { grossMonthlyIncomeRm: '1' }])(
  'requires confirmation of unusual figures',
  (override) => {
    const result = checkChatBooking({ ...fields, ...override }, options)
    expect(result.needsConfirm).toBe(true)
    expect(result.warnings.length).toBeGreaterThan(1)
  }
)

it('assigns a sales admin their own booking even when another agent is named', () => {
  const profile = profileForPersona('sales-admin')
  const result = checkChatBooking({ ...fields, salesOwner: DEMO_PROFILES[1].name }, { ...options, profile })
  expect(result.draft?.salesOwner).toBe(profile.name)
  expect(result.warnings.join(' ')).toContain(`Assigned To ${profile.name}`)
})

it('refuses non-sample contact details without repeating them', () => {
  const result = checkChatBooking({ ...fields, ic: '987654-32-1098', phone: '+60 98-765 4321' }, options)
  expect(result.draft).toBeNull()
  expect(result.errors.join(' ')).toMatch(/sample IC/)
  expect(result.errors.join(' ')).toMatch(/sample phone/)
  expect(result.errors.join(' ')).not.toContain('987654')
  expect(result.errors.join(' ')).not.toContain('98-765')
})
