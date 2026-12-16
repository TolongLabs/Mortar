/**
 * Add Message form: paste a new message onto the case (sender role, name,
 * when it was sent, body). Posting runs Jev live-first; the reply panel shows
 * the extraction and its source tag once the snapshot refreshes.
 *
 * Sent At (labelled Message Sent On and Message Sent Time) is when the message
 * was sent, not when it was pasted in: Jev reads the buyer's reply speed from
 * the gaps between messages, and a proposal it makes is dated from it, whatever
 * day the message's words name. It defaults to now (the desks' today, at the
 * current Malaysia time); left untouched, it is read afresh when the message is
 * added. A hint under it says so, and points an earlier event to Record An Update.
 *
 * `collapsible` opens the form closed behind a "Paste A Message" button, so
 * the case page does not carry three forms expanded on load.
 */

import { useState } from 'react'
import {
  simNow,
  noBankReason,
  type Booking,
  type CaseEvent,
  type Extraction,
  type LoanApplication,
  type Message,
  type SenderRole
} from '@mortar/core'
import { JevTag } from '@/components/case/JevTag'
import { DOCUMENT_LABELS, EXTRACTED_EVENT_LABELS, SENDER_ROLE_LABELS } from './labels'
import { DateField } from './DateField'
import { ApiError, postMessage, reviewEvent } from '@/lib/api'
import { DECISION_TOASTS, isLoanReading, NoBankLine, ProposalBlock } from './MessagesPanel'
import { notify } from '@/components/ui/toastConfig'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { UseSampleButton } from '@/components/samples/samples'

const ROLES: SenderRole[] = ['buyer', 'banker', 'solicitor', 'sales_agent']

/** `9:05` or `09:05`, on the 24-hour clock. */
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/

function defaultName(role: SenderRole, booking: Booking, banker?: string): string {
  if (role === 'buyer') return booking.buyer.name
  if (role === 'banker') return banker ?? ''
  if (role === 'solicitor') return booking.legalFirm
  return booking.salesOwner
}

/** A synthetic banker message for this booking, for a live demo: it asks for the missing payslips. */
function sampleBankerMessage(booking: Booking): string {
  return `Hi, for ${booking.buyer.name} unit ${booking.unit}, still need latest 3 months slip gaji. Current one only got June. Can get from buyer asap?`
}

/** The current Malaysia time as `HH:MM`, on the desks' today. */
function timeNow(referenceDate: string): string {
  return simNow(referenceDate).slice(11, 16)
}

/** `9:05` → `09:05`; `null` when the text is not a time. */
function normalTime(text: string): string | null {
  const match = TIME.exec(text.trim())
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : null
}

export function AddMessageForm({
  booking,
  banker,
  referenceDate,
  onAdded,
  collapsible = false,
  bare = false,
  applications,
  reviewer,
  onRecord
}: {
  booking: Booking
  /** The latest application's banker, used to prefill the sender name. */
  banker?: string
  /** Opens Record An Update, offered when the bank a message is about is unclear. */
  onRecord?: () => void
  /** The desks' today: Sent At defaults to it and cannot run past it. */
  referenceDate: string
  onAdded: () => Promise<void>
  /**
   * `true` on the case page, where the form opens closed behind a
   * "Paste A Message" button. `false` leaves it open on load, for callers that
   * have no room for the toggle (a dialog, a narrow sheet).
   */
  collapsible?: boolean
  /** Inside the case panel, whose title already names the form: no heading or divider of its own. */
  bare?: boolean
  /** Inside the case panel, where the proposal is not on screen: with both, Confirm, Dispute and Dismiss show here. */
  applications?: readonly LoanApplication[]
  reviewer?: string
}) {
  const [role, setRole] = useState<SenderRole>('buyer')
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(() => booking.buyer.name)
  const [body, setBody] = useState('')
  const [sentOn, setSentOn] = useState(referenceDate)
  const [sentTime, setSentTime] = useState(() => timeNow(referenceDate))
  /** Whether the reader changed Sent At; until then it follows the clock. */
  const [sentAtChosen, setSentAtChosen] = useState(false)
  const [timeError, setTimeError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<{
    message: Message
    extraction: Extraction
    event: CaseEvent | null
    reason: string
  } | null>(null)
  const [reviewing, setReviewing] = useState(false)

  const oneBanker = new Set((applications ?? []).map((a) => a.banker)).size <= 1
  const time = normalTime(sentTime)

  const submit = async () => {
    if (!name.trim() || !body.trim()) return
    let day = sentOn
    let at = time
    if (!sentAtChosen) {
      // Untouched, Sent At means now: read the clock at the moment of adding.
      day = referenceDate
      at = timeNow(referenceDate)
      setSentOn(day)
      setSentTime(at)
    }
    if (at === null) {
      setTimeError('Enter The Time As HH:MM, For Example 09:30.')
      return
    }
    if (day === referenceDate && at > timeNow(referenceDate)) {
      setTimeError('That Time Has Not Come Yet Today.')
      return
    }
    setTimeError(null)
    setPending(true)
    try {
      const posted = await postMessage({
        bookingId: booking.id,
        senderRole: role,
        senderName: name,
        body,
        sentAt: `${day}T${at}:00+08:00`
      })
      // The reason as it was when the message was read: the banks can change while this stays open.
      setResult({ ...posted, reason: noBankReason(posted.message, applications ?? []) })
      setBody('')
      setSentOn(referenceDate)
      setSentTime(timeNow(referenceDate))
      setSentAtChosen(false)
      notify.success('Message added.')
      await onAdded()
    } catch (e) {
      // The server's own words for a refusal it wants read (4xx); a plain sentence
      // for anything else, never a raw status or technical wording (DESIGN.md).
      notify.error(e instanceof ApiError ? e.message : 'The Message Could Not Be Added. Try Again.')
    } finally {
      setPending(false)
    }
  }

  /** Fills the form with the sample and sends nothing: the person still clicks Add Message. */
  const useSample = () => {
    setRole('banker')
    setName(defaultName('banker', booking, oneBanker ? banker : undefined) || 'Bank Officer')
    setBody(sampleBankerMessage(booking))
  }

  const form = (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr]">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="add-message-role">Sender Role</Label>
          <Select
            value={role}
            onValueChange={(next) => {
              const senderRole = next as SenderRole
              setRole(senderRole)
              // With several bankers on the booking the sender says which bank wrote, so a person names them.
              setName(defaultName(senderRole, booking, oneBanker ? banker : undefined))
            }}
          >
            <SelectTrigger id="add-message-role" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {SENDER_ROLE_LABELS[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="add-message-name">Sender Name</Label>
          <Input id="add-message-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_140px]">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="add-message-sent-on">Message Sent On</Label>
          <DateField
            id="add-message-sent-on"
            label="Message Sent On"
            value={sentOn}
            onChange={(next) => {
              setSentOn(next)
              setSentAtChosen(true)
              setTimeError(null)
            }}
            min={booking.bookingDate}
            max={referenceDate}
            today={referenceDate}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="add-message-sent-time">Message Sent Time</Label>
          <Input
            id="add-message-sent-time"
            value={sentTime}
            onChange={(e) => {
              setSentTime(e.target.value)
              setSentAtChosen(true)
              setTimeError(null)
            }}
            inputMode="numeric"
            autoComplete="off"
            maxLength={5}
            placeholder="HH:MM"
            aria-invalid={timeError !== null || (sentAtChosen && time === null) || undefined}
            aria-describedby={timeError ? 'add-message-sent-error add-message-sent-hint' : 'add-message-sent-hint'}
            className="tabular-nums"
          />
        </div>
        {timeError && (
          <p id="add-message-sent-error" className="text-[13px] text-v2-danger-fg sm:col-span-2">
            {timeError}
          </p>
        )}
        <p id="add-message-sent-hint" className="text-[13px] text-v2-text-secondary sm:col-span-2">
          Use The Original Message Time. If The Event Happened Earlier, Dismiss The Proposal And Use Record An Update.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="add-message-body">Message</Label>
          <UseSampleButton onClick={useSample} disabled={pending} />
        </div>
        <textarea
          id="add-message-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          placeholder="Paste the buyer, banker or solicitor message here."
          className="min-h-24 w-full rounded-v2-sm border border-v2-strong bg-v2-surface px-3 py-2 v2-body text-v2-text placeholder:text-v2-text-muted outline-none focus-visible:border-v2-focus focus-visible:shadow-[inset_0_0_0_1px_var(--v2-focus)] aria-invalid:border-v2-danger-fg disabled:cursor-not-allowed disabled:bg-v2-hover disabled:text-v2-text-muted motion-safe:transition-colors motion-safe:duration-[var(--motion-fast)]"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="secondary"
          disabled={pending || !name.trim() || !body.trim()}
          onClick={() => void submit()}
        >
          {pending ? 'Sending…' : 'Add Message'}
        </Button>
        {result && !(result.event && reviewer) && (
          <p className="flex flex-wrap items-center gap-2 text-[13px] text-v2-text-secondary">
            <JevTag meta={result.extraction.meta} />
            <span>
              {EXTRACTED_EVENT_LABELS[result.extraction.event.value]}
              {result.extraction.document.value !== 'none'
                ? ` · ${DOCUMENT_LABELS[result.extraction.document.value]}`
                : ''}
              {result.event ? ': Review The Proposal Above.' : ''}
            </span>
          </p>
        )}
      </div>
      {result && !result.event && onRecord && isLoanReading(result.extraction) && (
        <NoBankLine reason={result.reason} onRecord={onRecord} />
      )}
      {result?.event && reviewer && (
        <ProposalBlock
          body={result.message.body}
          bookingDate={booking.bookingDate}
          referenceDate={referenceDate}
          extraction={result.extraction}
          proposal={result.event}
          applications={applications ?? []}
          pending={reviewing}
          onReview={(eventId, decision, appointmentOn) => {
            setReviewing(true)
            reviewEvent(eventId, { decision, reviewer, appointmentOn })
              .then(async (event) => {
                setResult((r) => r && { ...r, event })
                notify.success(DECISION_TOASTS[decision])
                await onAdded()
              })
              .catch((e) => notify.error(e instanceof ApiError ? e.message : 'Something Went Wrong. Try Again.'))
              .finally(() => setReviewing(false))
          }}
        />
      )}
    </>
  )

  if (bare) return <div className="flex flex-col gap-3">{form}</div>

  if (!collapsible) {
    return (
      <div className="flex flex-col gap-3 border-t border-v2-hairline pt-4">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-v2-text-muted">Add Message</h3>
        {form}
      </div>
    )
  }

  // The button says what it opens, so it needs no heading above it.
  return (
    <div className="flex flex-col items-start gap-3 border-t border-v2-hairline pt-4">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        aria-expanded={open}
        aria-controls="add-message-form"
        onClick={() => setOpen((was) => !was)}
      >
        {open ? 'Close' : 'Paste A Message'}
      </Button>
      {open && (
        <div id="add-message-form" className="flex w-full flex-col gap-3">
          {form}
        </div>
      )}
    </div>
  )
}
