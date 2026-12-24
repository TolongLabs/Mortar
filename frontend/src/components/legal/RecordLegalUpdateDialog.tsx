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
import { RecordUpdateForm, type PartialSaveDetail } from '@/components/bookings/RecordUpdateForm'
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
  saving = false,
  onSavingChange,
  isTargetEligible,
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
  onPartialSaved?: (savedIds: string[], detail?: PartialSaveDetail) => Promise<void> | void
  /** Held above the dialog while saving so Escape, outside click and Close do nothing. */
  saving?: boolean
  onSavingChange?: (saving: boolean) => void
  /** Checked before each post in a batch so bookings that left this queue are skipped. */
  isTargetEligible?: (bookingId: string) => boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  if (bookings.length === 0) return null

  const copy = LEGAL_UPDATES[kind]
  const primary = bookings[0]

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && saving) return
        onOpenChange(next)
      }}
    >
      <DialogContent
        inert={!open}
        onEscapeKeyDown={(e) => {
          if (saving) e.preventDefault()
        }}
        onPointerDownOutside={(e) => {
          if (saving) e.preventDefault()
        }}
        onInteractOutside={(e) => {
          if (saving) e.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>{reschedule ? 'Reschedule The SPA Appointment' : copy.title}</DialogTitle>
          <DialogDescription>
            {bookings.length === 1
              ? `${primary.id} · ${primary.unit} · ${primary.buyer.name}`
              : `${bookings.length} Bookings`}
          </DialogDescription>
        </DialogHeader>
        <RecordUpdateForm
          key={`${kind}-${reschedule}-${bookings.map((b) => b.id).join(',')}`}
          booking={primary}
          bookings={bookings}
          applications={summary.applications}
          summary={summary}
          referenceDate={referenceDate}
          reportedBy={reportedBy}
          onRecorded={onRecorded}
          onPartialSaved={onPartialSaved}
          initialKind={kind}
          lockKind
          saving={saving}
          onSavingChange={onSavingChange}
          isTargetEligible={isTargetEligible}
        />
      </DialogContent>
    </Dialog>
  )
}
