/**
 * Record a legal update from the queue's action island: the two things a legal
 * admin does all day, an appointment set and an SPA signed, without opening
 * the case page at all.
 *
 * The form is preset to the update the button names and opens straight away
 * rather than behind another button: the reader has already decided what
 * happened and is here to write it down. Saving re-reads the snapshot, which
 * moves the selected cases out of the queue section they were in, and the
 * dialog closes.
 */

import type { Booking, CaseSummary } from '@mortar/core'
import { RecordUpdateForm } from '@/components/bookings/RecordUpdateForm'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/** The two legal updates a queue can offer, in the wording the button uses. */
export const LEGAL_UPDATES = {
  spa_appointment_set: { label: 'Record Appointment', title: 'Record The SPA Appointment' },
  spa_signed: { label: 'Record Signing', title: 'Record The SPA Signing' }
} as const

export type LegalUpdateKind = keyof typeof LEGAL_UPDATES

export function RecordLegalUpdateDialog({
  bookings,
  kind,
  reschedule = false,
  summary,
  referenceDate,
  reportedBy,
  onRecorded,
  onPartialSaved,
  open,
  onOpenChange
}: {
  /** Selected bookings in queue order; one names its case, several show `{n} Bookings`. */
  bookings: Booking[]
  kind: LegalUpdateKind
  /** Rebooking an appointment already set: same preset, its own title. */
  reschedule?: boolean
  summary: CaseSummary
  referenceDate: string
  reportedBy: string
  /** Clears selection, closes the dialog and re-reads the snapshot once saved. */
  onRecorded: () => Promise<void>
  /** Updates selection and refreshes if a multi-booking save stops partway through. */
  onPartialSaved?: (savedIds: string[]) => Promise<void> | void
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  if (!open || bookings.length === 0) return null

  const copy = LEGAL_UPDATES[kind]
  const primary = bookings[0]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{reschedule ? 'Reschedule The SPA Appointment' : copy.title}</DialogTitle>
          <DialogDescription>
            {bookings.length === 1
              ? `${primary.id} · ${primary.unit} · ${primary.buyer.name}`
              : `${bookings.length} Bookings`}
          </DialogDescription>
        </DialogHeader>
        <RecordUpdateForm
          key={`${kind}-${reschedule}`}
          booking={primary}
          bookings={bookings}
          applications={summary.applications}
          summary={summary}
          referenceDate={referenceDate}
          reportedBy={reportedBy}
          onRecorded={onRecorded}
          onPartialSaved={onPartialSaved}
          initialKind={kind}
        />
      </DialogContent>
    </Dialog>
  )
}
