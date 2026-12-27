import {
  DEMO_PROFILES,
  PERSONA_STAFF,
  SHEET_FIELD_LABELS,
  isLayoutUnit,
  readBookingSheet,
  unitKey,
  type ProjectSettings,
  type SheetField,
  type SheetRow,
  type StaffProfile
} from '@mortar/core'
import { fakeBuyer } from '../import/demoBuyer'

const columns = Object.keys(SHEET_FIELD_LABELS) as SheetField[]
const sampleFields = ['ic', 'phone', 'age', 'propertiesOwned', 'monthlyCommitmentsRm'] as const
const salesProfiles = DEMO_PROFILES.filter((p) => p.persona === 'sales-admin').map((p) => p.name)

type Options = {
  settings: ProjectSettings
  profile: StaffProfile
  referenceDate: string
  held: ReadonlyMap<string, string>
}
type Result = Pick<SheetRow, 'draft' | 'errors' | 'warnings' | 'needsConfirm'>

// The sheet reader quotes some rejected values. Keep chat errors free of pasted details.
function safeError(error: string) {
  if (error.startsWith('Financing "')) return 'Choose Cash, Bank Loan or Not Sure.'
  if (error.startsWith('Pre-Approval "')) return 'Choose Yes, No or Not Yet for pre-approval.'
  if (error.startsWith('Sales Agent ')) return `Choose a sales agent from this project: ${salesProfiles.join(', ')}.`
  if (error.startsWith('Buyer Age ')) return 'Enter an age from 18 to 100.'
  return error
}

export function checkChatBooking(
  fields: Partial<Record<SheetField, string>>,
  { settings, profile, referenceDate, held }: Options
): Result {
  const { persona, name } = profile
  if (persona !== 'manager' && persona !== 'sales-admin') {
    return {
      draft: null,
      errors: ['Only Sales Admins and Managers can add bookings.'],
      warnings: [],
      needsConfirm: false
    }
  }

  const values = { ...fields, project: settings.projectName }
  const sample = fakeBuyer(0)
  const missing = sampleFields.filter((field) => !values[field]?.trim())
  for (const field of missing) values[field] = String(sample[field])

  const [row] = readBookingSheet(
    [columns.map((field) => SHEET_FIELD_LABELS[field]), columns.map((field) => values[field])],
    {
      referenceDate,
      settings,
      viewer: profile,
      salesProfiles,
      defaults: {
        project: settings.projectName,
        salesOwner: persona === 'manager' ? PERSONA_STAFF['sales-admin'].name : name,
        loanOwner: PERSONA_STAFF['loan-admin'].name,
        legalFirm: settings.defaultLawFirm
      }
    }
  ).rows
  const errors = row.errors.map(safeError)
  if (fields.project?.trim() && fields.project.trim().toLowerCase() !== settings.projectName.trim().toLowerCase()) {
    errors.push('Choose the current project.')
  }
  if (row.unit && !isLayoutUnit(row.unit, settings)) errors.push('Choose a unit in the project layout.')
  if (held.has(unitKey(settings.projectName, row.unit))) errors.push('This unit is already booked.')

  if (!/^00000000\d{4}$/.test(values.ic!.replace(/[\s-]/g, '')))
    errors.push('Use a sample IC in the format 000000-00-XXXX.')
  if (!/^\+6000000\d{4}$/.test(values.phone!.replace(/[\s-]/g, '')))
    errors.push('Use a sample phone in the format +60 00-000 XXXX.')

  if (errors.length || !row.draft) return { draft: null, errors, warnings: [], needsConfirm: false }
  const warnings = [...row.warnings]
  if (missing.length)
    warnings.push(
      `Using sample values for ${missing.map((field) => `${SHEET_FIELD_LABELS[field]} ${field === 'monthlyCommitmentsRm' ? 'RM ' : ''}${sample[field]}`).join(', ')}.`
    )
  return { draft: row.draft, errors, warnings, needsConfirm: row.needsConfirm }
}
