/**
 * Pass To: hands an open case to another desk with a short reason. It records a
 * confirmed `passed_to` event through the events API; the server writes the
 * timeline wording and checks who may pass and which cases are still open.
 */

import { useState } from 'react'
import { PASS_DESKS, PASS_DESK_LABELS, PASS_NOTE_MAX, type Booking, type PassDesk } from '@mortar/core'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { notify } from '@/components/ui/toastConfig'
import { ApiError, postEvent } from '@/lib/api'

const FIELD =
  'min-h-20 w-full rounded-v2-sm border border-v2-strong bg-v2-surface px-3 py-2 v2-body text-v2-text placeholder:text-v2-text-muted outline-none focus-visible:border-v2-focus focus-visible:shadow-[inset_0_0_0_1px_var(--v2-focus)] aria-invalid:border-v2-danger-fg disabled:cursor-not-allowed disabled:bg-v2-hover motion-safe:transition-colors'

export function PassToDialog({
  open,
  onOpenChange,
  returnFocusTo,
  booking,
  referenceDate,
  reportedBy,
  onPassed
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Takes focus when the dialog closes, since the menu item that opened it is gone. */
  returnFocusTo?: () => HTMLElement | null
  booking: Booking
  referenceDate: string
  reportedBy: string
  /** Re-reads the case once the pass is saved. */
  onPassed: () => Promise<void>
}) {
  const [desk, setDesk] = useState<PassDesk | ''>('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const trimmed = note.trim()
  const tooLong = trimmed.length > PASS_NOTE_MAX
  const missing = desk === '' || !trimmed || tooLong

  const confirm = async () => {
    if (missing || busy) return
    setBusy(true)
    setProblem(null)
    try {
      await postEvent({
        bookingId: booking.id,
        track: 'sales',
        kind: 'passed_to',
        targetDesk: desk,
        occurredOn: referenceDate,
        note: trimmed,
        reportedBy
      })
      notify.success(`Passed ${booking.unit} to ${PASS_DESK_LABELS[desk]}.`)
      onOpenChange(false)
      setDesk('')
      setNote('')
      await onPassed()
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : 'Could not pass the case on. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next)
      }}
    >
      <DialogContent
        onCloseAutoFocus={(event) => {
          const target = returnFocusTo?.()
          if (!target) return
          event.preventDefault()
          target.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>Pass To · {booking.id}</DialogTitle>
          <DialogDescription>Pick the desk that works this booking next, and say why.</DialogDescription>
        </DialogHeader>
        <RadioGroup
          aria-label="Desk"
          value={desk}
          onValueChange={(value) => setDesk(value as PassDesk)}
          className="gap-2"
        >
          {PASS_DESKS.map((d) => (
            <div key={d} className="flex items-center gap-2">
              <RadioGroupItem id={`pass-desk-${d}`} value={d} />
              <Label htmlFor={`pass-desk-${d}`}>{PASS_DESK_LABELS[d]}</Label>
            </div>
          ))}
        </RadioGroup>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pass-to-note">Note</Label>
          <textarea
            id="pass-to-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-invalid={tooLong}
            placeholder="Say what the next desk needs to do."
            className={FIELD}
          />
          <p className={`text-[13px] ${tooLong ? 'text-v2-danger-fg' : 'text-v2-text-muted'}`}>
            {trimmed.length} / {PASS_NOTE_MAX}
          </p>
        </div>
        <p className="rounded-v2-sm border border-v2-hairline bg-v2-hover px-3 py-2 text-[13px] text-v2-text-secondary">
          The case moves to the other desk&apos;s queue. You may lose access to this booking once it is passed.
        </p>
        {problem && (
          <p role="alert" className="text-[13px] text-v2-danger-fg">
            {problem}
          </p>
        )}
        <DialogFooter className="gap-2">
          <DialogClose asChild>
            <Button type="button" variant="secondary" disabled={busy}>
              Keep Booking
            </Button>
          </DialogClose>
          <Button type="button" disabled={missing || busy} onClick={() => void confirm()}>
            {busy ? 'Passing…' : 'Pass To'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
