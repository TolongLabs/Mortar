/**
 * The three intake figures on the Add Bookings Hero Card, computed on the
 * client from the loaded snapshot and case summaries. Each is `null` until a
 * snapshot loads, so a failed load reads as unavailable, not as zero.
 */

import { useMemo } from 'react'
import { isOpen } from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { missingLoanBookings } from '@/components/import/missingLoanInfo'

const HELD_THRESHOLD_DAYS = 42

export type IntakeFigures = {
  /** Bookings made in the reference month, from every intake source. */
  bookedThisMonth: number | null
  /** Open bookings with no loan application and no financing answer. */
  missingLoanInfo: number | null
  /** Open bookings over six weeks old without a signed SPA. */
  heldOverSixWeeks: number | null
}

export function useIntakeFigures(): IntakeFigures {
  const { snapshot } = useSnapshot()
  const cases = useCases()

  return useMemo(() => {
    if (!snapshot) return { bookedThisMonth: null, missingLoanInfo: null, heldOverSixWeeks: null }
    const referenceMonth = snapshot.meta.referenceDate.slice(0, 7)
    return {
      bookedThisMonth: snapshot.bookings.filter((b) => b.bookingDate.startsWith(referenceMonth)).length,
      missingLoanInfo: missingLoanBookings(snapshot.bookings, snapshot.applications, cases).length,
      heldOverSixWeeks: cases.filter((c) => isOpen(c) && !c.spaSigned && c.bookingAgeDays >= HELD_THRESHOLD_DAYS).length
    }
  }, [snapshot, cases])
}
