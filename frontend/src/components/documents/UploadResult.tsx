/**
 * The three results of an upload (design eyeball, Part B): Updated Automatically (Undo for 24 h),
 * Needs Your Check (Confirm / Pick Another Booking / Dismiss) and Could Not Match (Choose Another
 * File / Attach To A Booking). The server's `undoUntil` is the only deadline; the browser never
 * computes the 24 hours.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Booking, CaseSummary, DocumentKind, LoanApplication } from '@mortar/core'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { DateField } from '@/components/bookings/DateField'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CARD, StatusPill } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import {
  dismissDocument,
  linkDocument,
  reviewEvent,
  undoDocument,
  type UploadedDocument,
  type UploadResult as Result
} from '@/lib/api'

type Props = {
  document: UploadedDocument
  result: Result
  /** Only the bookings this profile may open (the snapshot is already scoped by the server). */
  bookings: Booking[]
  applications: LoanApplication[]
  /** Case summaries, for each bank's status (derived from the log, never stored on the application). */
  cases?: CaseSummary[]
  /** The desks' today (the snapshot's reference date), where the date picker opens. */
  today: string
  reviewer: string
  /** Sits beside the file name, such as the link that opens a demo sample. */
  filePreview?: ReactNode
  onAnother: () => void
  onChanged: () => void | Promise<void>
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })

const REDUCED_MOTION = 'motion-reduce:transition-none'

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something Went Wrong. Try Again.')

export function UploadResultCard({
  document: doc,
  result,
  bookings,
  applications,
  cases = [],
  today,
  reviewer,
  filePreview,
  onAnother,
  onChanged
}: Props) {
  const fileTitle = (
    <div className="flex items-center gap-1">
      <p className="wrap-anywhere text-[17px] font-medium leading-6">{doc.fileName}</p>
      {filePreview}
    </div>
  )
  /** `done` replaces the controls once the user has acted on the result. */
  const [done, setDone] = useState<{ text: string; bookingId?: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  // One timer to the server deadline, so Undo turns into the closed note without a reload.
  useEffect(() => {
    if (!result.undoUntil) return
    const wait = new Date(result.undoUntil).getTime() - Date.now()
    if (wait <= 0) return
    const t = setTimeout(() => setNow(Date.now()), wait + 50)
    return () => clearTimeout(t)
  }, [result.undoUntil])
  const [confirmUndo, setConfirmUndo] = useState(false)
  const [picking, setPickingRaw] = useState<'dismiss-first' | 'direct' | null>(null)
  /** The proposal was dismissed on the server (Pick Another Booking): it is no longer a proposal. */
  const [dismissed, setDismissed] = useState(false)
  const outcome = dismissed ? 'no_match' : result.outcome
  // A stale error from one flow must not show in the next.
  const setPicking = (next: typeof picking) => {
    setError(null)
    setPickingRaw(next)
  }
  const askUndo = (open: boolean) => {
    setError(null)
    setConfirmUndo(open)
  }

  const booking = bookings.find((b) => b.id === result.bookingId)
  const bookingLink = result.bookingId ? (
    <Button asChild variant="ghost" size="sm" className={REDUCED_MOTION}>
      <Link to={`/bookings/${result.bookingId}`}>Open Booking</Link>
    </Button>
  ) : null

  async function act(run: () => Promise<unknown>, text: string, bookingId?: string) {
    setBusy(true)
    setError(null)
    try {
      await run()
      setDone({ text, bookingId })
      await onChanged()
      return true
    } catch (e) {
      setError(messageOf(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <div className="flex items-center justify-between gap-3">
      {outcome === 'auto' ? (
        <StatusPill tone="positive">Updated Automatically</StatusPill>
      ) : outcome === 'proposal' ? (
        <StatusPill tone="warning">Needs Your Check</StatusPill>
      ) : outcome === 'linked' ? (
        <StatusPill tone="neutral">Already Linked</StatusPill>
      ) : (
        <StatusPill tone="neutral">Could Not Match</StatusPill>
      )}
      {booking ? <span className="font-v2-mono text-[13px] text-v2-text-muted">{booking.unit}</span> : null}
    </div>
  )

  const reasons = result.reasons.length ? (
    <ul className="list-disc space-y-1 pl-5 text-[13px] text-v2-text-muted">
      {result.reasons.map((r) => (
        <li key={r}>{r}</li>
      ))}
    </ul>
  ) : null

  let body
  if (done) {
    body = (
      <>
        <p className="text-sm">{done.text}</p>
        <div className="flex flex-wrap gap-2">
          {done.bookingId ? (
            <Button asChild variant="secondary" size="sm" className={REDUCED_MOTION}>
              <Link to={`/bookings/${done.bookingId}`}>Open Booking</Link>
            </Button>
          ) : null}
          <Button type="button" variant="primary" size="sm" className={REDUCED_MOTION} onClick={onAnother}>
            Upload Another
          </Button>
        </div>
      </>
    )
  } else if (picking) {
    body = (
      <AttachPicker
        bookings={bookings}
        applications={applications}
        cases={cases}
        docType={doc.docType ?? null}
        today={today}
        busy={busy}
        error={error}
        clearError={() => setError(null)}
        onCancel={() => setPicking(null)}
        onAttach={(body) =>
          act(
            async () => {
              if (picking === 'dismiss-first' && !dismissed && result.eventId) {
                await reviewEvent(result.eventId, { decision: 'dismiss', reviewer })
                // The dismissal is final: a failed attach must retry as a plain attach, and Cancel
                // must not go back to a proposal that no longer exists.
                setDismissed(true)
                setPickingRaw('direct')
                await onChanged()
              }
              await linkDocument(doc.id, body)
            },
            'Attached. It now shows in that booking’s documents.',
            body.bookingId
          )
        }
      />
    )
  } else if (outcome === 'auto') {
    const open = result.undoUntil !== null && new Date(result.undoUntil).getTime() > now
    body = (
      <>
        <div className="flex flex-col gap-1">
          {fileTitle}
          <p className="text-[13px] text-v2-text-muted">{result.message}</p>
          {reasons}
          <p className="text-[13px] text-v2-text-muted">
            {open ? `Undo is open until ${when(result.undoUntil!)}.` : 'Undo Closed. Stays In History.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {open ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className={REDUCED_MOTION}
              onClick={() => askUndo(true)}
            >
              Undo
            </Button>
          ) : null}
          {bookingLink}
        </div>
        <Dialog open={confirmUndo} onOpenChange={askUndo}>
          <DialogContent className="rounded-v2-lg border-v2-hairline bg-v2-surface font-v2-sans text-v2-text shadow-v2-overlay motion-reduce:animate-none">
            <DialogHeader>
              <DialogTitle>Undo This Update?</DialogTitle>
              <DialogDescription className="text-v2-text-secondary">
                The booking goes back to how it was before. The update and the file stay in its history.
              </DialogDescription>
            </DialogHeader>
            {error ? <p className="text-[13px] text-v2-danger-fg">{error}</p> : null}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className={REDUCED_MOTION}
                onClick={() => askUndo(false)}
              >
                Keep It
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                className={REDUCED_MOTION}
                disabled={busy}
                onClick={async () => {
                  if (
                    await act(
                      () => undoDocument(doc.id),
                      'Undone. The update stays in history.',
                      result.bookingId ?? undefined
                    )
                  )
                    setConfirmUndo(false)
                }}
              >
                Undo Update
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </>
    )
  } else if (outcome === 'proposal') {
    body = (
      <>
        <div className="flex flex-col gap-1">
          {fileTitle}
          <p className="text-[13px] text-v2-text-muted">{result.message}. Nothing on the booking has changed yet.</p>
          {reasons}
        </div>
        {error ? <p className="text-[13px] text-v2-danger-fg">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            className={REDUCED_MOTION}
            disabled={busy || !result.eventId}
            onClick={() =>
              act(
                () => reviewEvent(result.eventId!, { decision: 'confirm', reviewer }),
                'Confirmed. The booking is updated.',
                result.bookingId ?? undefined
              )
            }
          >
            Confirm
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={REDUCED_MOTION}
            disabled={busy}
            onClick={() => setPicking('dismiss-first')}
          >
            Pick Another Booking
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={REDUCED_MOTION}
            disabled={busy || !result.eventId}
            onClick={() =>
              act(
                () => reviewEvent(result.eventId!, { decision: 'dismiss', reviewer }),
                'Dismissed. The file is not on any booking.'
              )
            }
          >
            Dismiss
          </Button>
        </div>
      </>
    )
  } else if (outcome === 'linked') {
    body = (
      <>
        <div className="flex flex-col gap-1">
          {fileTitle}
          <p className="text-[13px] text-v2-text-muted">{result.message}</p>
          {reasons}
        </div>
        <div className="flex flex-wrap gap-2">
          {bookingLink}
          <Button type="button" variant="primary" size="sm" className={REDUCED_MOTION} onClick={onAnother}>
            Choose Another File
          </Button>
        </div>
      </>
    )
  } else {
    body = (
      <>
        <div className="flex flex-col gap-1">
          {fileTitle}
          <p className="text-[13px] text-v2-text-muted">Nothing on any booking was changed.</p>
          {reasons}
          <p className="text-[13px] text-v2-text-muted">
            Only you and Managers can see this file until it is attached.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="primary" size="sm" className={REDUCED_MOTION} onClick={onAnother}>
            Choose Another File
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={REDUCED_MOTION}
            onClick={() => setPicking('direct')}
          >
            Attach To A Booking
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={REDUCED_MOTION}
            disabled={busy}
            onClick={() => act(() => dismissDocument(doc.id), 'Removed. The file is deleted.')}
          >
            Remove File
          </Button>
        </div>
        {error ? <p className="text-[13px] text-v2-danger-fg">{error}</p> : null}
      </>
    )
  }

  return (
    <div className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 font-v2-sans text-v2-text sm:p-6')}>
      {header}
      {body}
    </div>
  )
}

const BUYER_DOCS = Object.keys(DOCUMENT_LABELS) as DocumentKind[]

type Record_ = 'spa_signed' | 'loan_approved' | 'documents_received' | 'loan_agreement_signed' | 'spa_appointment_set'
const RECORDS: { kind: Record_; label: string }[] = [
  { kind: 'spa_signed', label: 'Signed SPA' },
  { kind: 'loan_approved', label: 'Letter Of Offer' },
  { kind: 'documents_received', label: 'Buyer Document' },
  { kind: 'loan_agreement_signed', label: 'Loan Agreement Signed' },
  { kind: 'spa_appointment_set', label: 'SPA Appointment Letter' }
]
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** What a document type from the server records on a booking, to preselect the choice. */
function recordFor(docType: string | null): { kind: Record_; document: DocumentKind | null } | null {
  if (!docType) return null
  if (docType === 'signed_spa') return { kind: 'spa_signed', document: null }
  if (docType === 'letter_of_offer') return { kind: 'loan_approved', document: null }
  if (docType === 'loan_agreement_signed') return { kind: 'loan_agreement_signed', document: null }
  if (docType === 'spa_appointment_letter') return { kind: 'spa_appointment_set', document: null }
  return BUYER_DOCS.includes(docType as DocumentKind)
    ? { kind: 'documents_received', document: docType as DocumentKind }
    : null
}

type LinkBody = { bookingId: string; kind: string; applicationId?: string; document?: string; occurredOn?: string }

/** Lists only the bookings it is given; the user picks one and says what the file records. */
function AttachPicker({
  bookings,
  applications,
  cases,
  docType,
  today,
  busy,
  error,
  clearError,
  onCancel,
  onAttach
}: {
  bookings: Booking[]
  applications: LoanApplication[]
  cases: CaseSummary[]
  docType: string | null
  today: string
  busy: boolean
  error: string | null
  clearError: () => void
  onCancel: () => void
  onAttach: (body: LinkBody) => void
}) {
  const preset = recordFor(docType)
  const [query, setQuery] = useState('')
  const [bookingId, setBookingId] = useState<string | null>(null)
  const [kind, setKind] = useState<Record_ | null>(preset?.kind ?? null)
  const [document, setDocument] = useState<DocumentKind | null>(preset?.document ?? null)
  const [applicationId, setApplicationId] = useState<string | null>(null)
  const [date, setDate] = useState('')
  const q = query.trim().toLowerCase()
  const shown = bookings.filter((b) => !q || `${b.unit} ${b.buyer.name} ${b.id}`.toLowerCase().includes(q))
  // A bank that has decided takes no more updates, so only banks still deciding are offered.
  const banks = applications.filter((a) => {
    if (a.bookingId !== bookingId) return false
    const status = cases.find((c) => c.bookingId === a.bookingId)?.applications.find((x) => x.id === a.id)?.status
    return !status || status === 'submitted' || status === 'documents_pending'
  })
  const needsBank = kind === 'loan_approved' || (kind === 'documents_received' && banks.length > 1)

  const ready =
    !!bookingId &&
    !!kind &&
    (!needsBank || !!applicationId) &&
    (kind !== 'documents_received' || !!document) &&
    (kind !== 'spa_appointment_set' || DAY.test(date))

  const field = (
    id: string,
    label: string,
    value: string | null,
    onChange: (value: string) => void,
    placeholder: string,
    options: string[][]
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value ?? ''} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map(([v, l]) => (
            <SelectItem key={v} value={v}>
              {l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-semibold">Pick The Booking</p>
      <Input
        placeholder="Search Unit Or Buyer"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search bookings"
      />
      <ul className="max-h-60 divide-y divide-v2-hairline overflow-y-auto rounded-v2-sm border border-v2-hairline">
        {shown.map((b) => (
          <li key={b.id}>
            <Button
              type="button"
              variant="ghost"
              aria-pressed={bookingId === b.id}
              onClick={() => {
                setBookingId(b.id)
                setApplicationId(null)
              }}
              className={cn(
                'flex h-auto w-full justify-between gap-3 rounded-none px-3 py-2 text-left whitespace-normal',
                bookingId === b.id && 'bg-v2-surface-muted'
              )}
            >
              <span className="font-v2-mono text-[13px]">{b.unit}</span>
              <span className="min-w-0 flex-1 truncate text-v2-text-muted">{b.buyer.name}</span>
            </Button>
          </li>
        ))}
        {shown.length === 0 ? (
          <li className="px-3 py-2 text-[13px] text-v2-text-muted">No booking matches that.</li>
        ) : null}
      </ul>
      {field(
        'attach-kind',
        'What Does The File Record?',
        kind,
        (v) => {
          setKind(v as Record_)
          setApplicationId(null)
          setDocument(v === preset?.kind ? (preset.document ?? null) : null)
          setDate('')
          clearError()
        },
        'Choose What It Records',
        RECORDS.map((r) => [r.kind, r.label])
      )}
      {kind === 'loan_approved' ? (
        bookingId && banks.length === 0 ? (
          <p className="text-[13px] text-v2-text-muted">This booking has no bank application yet.</p>
        ) : (
          field(
            'attach-bank',
            'Which Bank?',
            applicationId,
            setApplicationId,
            bookingId ? 'Choose The Bank' : 'Pick The Booking First',
            banks.map((a) => [a.id, a.bank])
          )
        )
      ) : null}
      {kind === 'documents_received'
        ? field(
            'attach-document',
            'Which Document?',
            document,
            (v) => setDocument(v as DocumentKind),
            'Choose The Document',
            BUYER_DOCS.map((k) => [k, DOCUMENT_LABELS[k]])
          )
        : null}
      {kind === 'documents_received' && needsBank
        ? field(
            'attach-bank',
            'Which Bank Received It?',
            applicationId,
            setApplicationId,
            'Choose The Bank',
            banks.map((a) => [a.id, a.bank])
          )
        : null}
      {kind === 'spa_appointment_set' ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="appointment-date">Appointment Date</Label>
          <DateField id="appointment-date" label="Appointment Date" value={date} onChange={setDate} today={today} />
        </div>
      ) : null}
      {error ? <p className="text-[13px] text-v2-danger-fg">{error}</p> : null}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="primary"
          size="sm"
          className={REDUCED_MOTION}
          disabled={busy || !ready}
          onClick={() =>
            onAttach({
              bookingId: bookingId!,
              kind: kind!,
              ...(needsBank ? { applicationId: applicationId! } : {}),
              ...(kind === 'documents_received' ? { document: document! } : {}),
              ...(kind === 'spa_appointment_set' ? { occurredOn: date } : {})
            })
          }
        >
          Attach
        </Button>
        <Button type="button" variant="ghost" size="sm" className={REDUCED_MOTION} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
