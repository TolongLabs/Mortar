import type { Booking, LoanApplication } from '../types'

const PRE_APPROVAL_CYCLE = ['yes', 'not_yet', 'no'] as const

/**
 * The demo's Loan Readiness answers for a booking, taken from its booking
 * number and first loan application with no random draw, so seeding them
 * leaves every other demo figure unchanged. One booking in five keeps the
 * answers blank, as a buyer may skip them; a booking with no application
 * keeps them blank too.
 */
export function seededLoanReadiness(
  bookingId: string,
  applications: readonly LoanApplication[]
): Pick<Booking, 'financing' | 'bankApplied' | 'preApproval'> {
  const n = Number(bookingId.replace(/\D/g, ''))
  if (!Number.isFinite(n) || n % 5 === 0) return {}
  const first = applications.filter((a) => a.bookingId === bookingId).sort((a, b) => a.id.localeCompare(b.id))[0]
  if (!first) return {}
  return { financing: 'bank_loan', bankApplied: first.bank, preApproval: PRE_APPROVAL_CYCLE[n % 3] }
}
