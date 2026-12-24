/**
 * Close Case: the one place staff end a booking when the client stops. It
 * records an existing event (`cancelled`, `lapsed` or `buyer_withdrew`) through
 * the same events API as Record An Update; the reason rides in the event note.
 */

import { useState } from 'react'
import type { Booking, CaseSummary } from '@mortar/core'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Fold } from '@/components/ui/fold'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { notify } from '@/components/ui/toastConfig'
import { ApiError, postEvent } from '@/lib/api'
import { returnFocus } from './returnFocus'

type Reason = 'withdrew' | 'rejected' | 'lapsed' | 'mistake' | 'other'

const REASONS: { id: Reason; label: string }[] = [
  { id: 'withdrew', label: 'Buyer Withdrew' },
  { id: 'rejected', label: 'Loan Rejected By All Banks' },
  { id: 'lapsed', label: 'Buyer Did Not Respond (Lapsed)' },
  { id: 'mistake', label: 'Duplicate Or Mistake' },
  { id: 'other', label: 'Other' }
]

/** The server keeps a note to 300 characters; the reason, the other text and the note must fit together. */
const MAX_OTHER = 120
const MAX_NOTE = 140

/** Only these reasons may leave the unit held while a release decision is made. */
const MAY_HOLD: ReadonlySet<Reason> = new Set(['withdrew', 'rejected'])

const FIELD =
  'min-h-20 w-full rounded-v2-sm border border-v2-strong bg-v2-surface px-3 py-2 v2-body text-v2-text placeholder:text-v2-text-muted outline-none focus-visible:border-v2-focus focus-visible:shadow-[inset_0_0_0_1px_var(--v2-focus)] disabled:cursor-not-allowed disabled:bg-v2-hover motion-safe:transition-colors'

export function CloseCaseDialog({
  open,
  onOpenChange,
  returnFocusTo,
  booking,
  summary,
  referenceDate,
  reportedBy,
  onClosed
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Takes focus when the dialog closes, since the menu item that opened it is gone. */
  returnFocusTo?: () => HTMLElement | null
  booking: Booking
  summary: CaseSummary
  referenceDate: string
  reportedBy: string
  /** Re-reads the case once the event is saved. */
  onClosed: () => Promise<void>
}) {
  const [reason, setReason] = useState<Reason>('withdrew')
  const [other, setOther] = useState('')
  const [note, setNote] = useState('')
  const [release, setRelease] = useState(true)
  const [releaseChoiceMayHold, setReleaseChoiceMayHold] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)

  // A buyer who already withdrew would get a second, identical event if the unit were held again.
  const mayHold = MAY_HOLD.has(reason) && !summary.buyerWithdrew
  const releasing = mayHold ? release : true
  // The snapshot can change while the dialog is open. An unticked release must not silently become a close.
  const releaseChoiceStale = !release && releaseChoiceMayHold !== null && releaseChoiceMayHold !== mayHold
  const kind = releasing ? (reason === 'lapsed' ? 'lapsed' : 'cancelled') : 'buyer_withdrew'
  const label = REASONS.find((r) => r.id === reason)?.label ?? ''
  const missing = reason === 'other' && !other.trim()

  const reset = () => {
    setReason('withdrew')
    setOther('')
    setNote('')
    setRelease(true)
    setReleaseChoiceMayHold(null)
  }

  const confirm = async () => {
    if (missing || busy) return
    const written = [reason === 'other' ? `${label}: ${other.trim()}` : label, note.trim()].filter(Boolean)
    setBusy(true)
    try {
      await postEvent({
        bookingId: booking.id,
        track: 'sales',
        kind,
        occurredOn: referenceDate,
        note: written.join(' · '),
        reportedBy
      })
      notify.success(
        releasing ? `Closed ${booking.unit}. The unit can be booked again.` : 'Recorded: Buyer Withdrew.',
        {
          href: `/bookings/${booking.id}`
        }
      )
      reset()
      onOpenChange(false)
      await onClosed()
    } catch (e) {
      notify.error(e instanceof ApiError ? e.message : 'Could not close the case. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return
        if (!next) reset()
        onOpenChange(next)
      }}
    >
      <DialogContent onCloseAutoFocus={returnFocus(returnFocusTo)}>
        <DialogHeader>
          <DialogTitle>Close Case · {booking.id}</DialogTitle>
          <DialogDescription>Say why the client stopped. This is saved on the case.</DialogDescription>
        </DialogHeader>
        <div>
          <RadioGroup
            aria-label="Close reason"
            value={reason}
            onValueChange={(value) => {
              setReason(value as Reason)
              setRelease(true)
            }}
            className="gap-2"
          >
            {REASONS.map((r) => (
              <div key={r.id} className="flex items-center gap-2">
                <RadioGroupItem id={`close-reason-${r.id}`} value={r.id} />
                <Label htmlFor={`close-reason-${r.id}`}>{r.label}</Label>
              </div>
            ))}
          </RadioGroup>
          <Fold open={reason === 'other'}>
            <div className="pt-5">
              <Input
                aria-label="Other reason"
                value={other}
                maxLength={MAX_OTHER}
                onChange={(e) => setOther(e.target.value)}
                placeholder="Write the reason in plain words"
              />
            </div>
          </Fold>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="close-case-note">Note</Label>
          <textarea
            id="close-case-note"
            value={note}
            maxLength={MAX_NOTE}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add context for the case history."
            className={FIELD}
          />
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Checkbox
              id="close-case-release"
              checked={releasing}
              disabled={!mayHold}
              onCheckedChange={(next) => {
                setRelease(next === true)
                if (next !== true) setReleaseChoiceMayHold(mayHold)
              }}
            />
            <Label htmlFor="close-case-release">Release Unit {booking.unit} Back To Sale</Label>
          </div>
          {!mayHold && (
            <p className="text-[13px] text-v2-text-muted">
              {MAY_HOLD.has(reason)
                ? 'The buyer has already withdrawn, so closing the case releases the unit.'
                : 'This reason closes the booking for good, so the unit is released.'}
            </p>
          )}
          {releaseChoiceStale && (
            <p className="text-[13px] text-v2-text-muted">
              The Release Unit choice changed, so review the close reason again.
            </p>
          )}
          {mayHold && !release && !summary.spaSigned && (
            <p className="text-[13px] text-v2-text-muted">
              The case stays open and Waiting On moves to a decision to release the unit.
            </p>
          )}
        </div>
        {releasing && (
          <p className="rounded-v2-sm border border-v2-hairline bg-v2-hover px-3 py-2 text-[13px] text-v2-text-secondary">
            The case closes: it leaves the Chase List and the forecast, any bank application still waiting is marked
            withdrawn, and this page stops taking updates. This cannot be undone from the case page.
          </p>
        )}
        <DialogFooter className="gap-2">
          <DialogClose asChild>
            <Button type="button" variant="secondary" disabled={busy}>
              Keep Booking
            </Button>
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={missing || busy || releaseChoiceStale}
            onClick={() => void confirm()}
          >
            {busy ? 'Recording…' : releasing ? 'Close Case' : 'Record Withdrawal'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
