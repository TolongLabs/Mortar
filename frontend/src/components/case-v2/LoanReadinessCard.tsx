import { FINANCING_LABELS, PRE_APPROVAL_LABELS, type Booking } from '@mortar/core'
import { CARD } from '@/components/v2/Card'

/** The optional answers given at booking; a blank one reads Not Recorded, never an error. */
export function LoanReadinessCard({ booking }: { booking: Booking }) {
  const rows = [
    ['Financing', booking.financing ? FINANCING_LABELS[booking.financing] : null],
    ['Bank Applied', booking.bankApplied || null],
    ['Pre-Approval', booking.preApproval ? PRE_APPROVAL_LABELS[booking.preApproval] : null]
  ] as const
  return (
    <section aria-label="Loan Readiness At Booking" className={`${CARD} p-6`}>
      <p className="mb-3 text-[17px] font-medium">Loan Readiness At Booking</p>
      <dl className="space-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-v2-text-muted">{label}</dt>
            <dd className="min-w-0 break-words text-right">{value ?? 'Not Recorded'}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
