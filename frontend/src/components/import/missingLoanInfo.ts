import { isOpen, type Booking, type CaseSummary, type LoanApplication } from '@mortar/core'

/** Open bookings with no loan application and no financing answer: the Missing Loan Info list. */
export function missingLoanBookings(
  bookings: readonly Booking[],
  applications: readonly LoanApplication[],
  summaries: readonly CaseSummary[]
): Booking[] {
  const applied = new Set(applications.map((a) => a.bookingId))
  const open = new Set(summaries.filter(isOpen).map((s) => s.bookingId))
  return bookings.filter((b) => open.has(b.id) && !applied.has(b.id) && !b.financing)
}

export const countMissingLoanInfo = (
  bookings: readonly Booking[],
  applications: readonly LoanApplication[],
  summaries: readonly CaseSummary[]
): number => missingLoanBookings(bookings, applications, summaries).length
