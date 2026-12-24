/**
 * Record An Update: staff record what happened on a case by hand ("loan
 * approved", "SPA signed") and move it on without waiting for a message for
 * Jev to read. The update is confirmed as it is saved, so the stage, Waiting
 * On, the bank list and the Chase List all move as soon as the snapshot
 * refreshes.
 *
 * - Submitted To A Bank creates the bank application together with its
 *   submission (`POST /api/applications`); every other update is one event
 *   (`POST /api/events`).
 * - A bank's decision names the application it decides, so the right bank
 *   shows approved or rejected. Documents Received not for one bank puts the
 *   paper on file for every bank; naming a bank says it was sent there.
 * - SPA Appointment Set writes its note as `Appointment On YYYY-MM-DD`, the
 *   form the Legal desk and the SPA stall rule read the appointment date from.
 * - Loan Agreement Signed and Disbursed are offered only once the SPA is
 *   signed; neither can come before it.
 * - Closing the case (Cancelled, Lapsed) or recording a withdrawal asks first
 *   in a dialog, Cancel focused.
 * - `collapsible` opens the form closed behind a "Record An Update" button,
 *   so the case page does not carry three forms expanded on load.
 * - `initialKind` opens it already set to one update, and `lockKind` keeps
 *   it fixed, as the Legal queue's island action does, so a legal admin
 *   writes down a decision rather than remaking it.
 */

import { useEffect, useId, useRef, useState } from 'react'
import { BANKS, MESSAGE_LOAN_KINDS } from '@mortar/core'
import type {
  OwnerRole,
  ApplicationStatus,
  Booking,
  CaseSummary,
  DocumentKind,
  EventKind,
  LoanApplication,
  Track
} from '@mortar/core'
import { ApiError, postApplication, postEvent, postTask, postUpdateAssist, type UpdateAssist } from '@/lib/api'
import { UpdateAssistPanel } from './UpdateAssistPanel'
import { notify } from '@/components/ui/toastConfig'
import { Button } from '@/components/ui/button'
import { Fold } from '@/components/ui/fold'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { APPLICATION_STATUS_LABELS, DOCUMENT_LABELS } from './labels'
import { DateField } from './DateField'
import { cn } from '@/lib/utils'

/** What staff can record by hand; `booked` is written by the import alone. */
type UpdateKind = Exclude<EventKind, 'booked'>

/**
 * The application fields the form reads: which bank a decision lands on. A
 * full `LoanApplication` satisfies it, and so does a derived case summary's
 * application list, so the quick view can pass what it already holds.
 */
export type UpdateApplication = Pick<LoanApplication, 'id' | 'bank'>

/**
 * A text input that offers `options` in a popover list as the reader types.
 * Free text stays allowed: the list only fills the field when one is picked.
 */
function SuggestInput({
  id,
  value,
  options,
  onValueChange,
  ...rest
}: {
  id: string
  value: string
  options: string[]
  onValueChange: (value: string) => void
} & Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange'>) {
  const listId = useId()
  const [show, setShow] = useState(false)
  const [active, setActive] = useState(-1)
  const typed = value.trim().toLowerCase()
  const items = options.filter((o) => o.toLowerCase().includes(typed))
  const open = show && items.length > 0
  const pick = (o: string) => {
    onValueChange(o)
    setShow(false)
    setActive(-1)
  }
  return (
    <Popover open={open}>
      <PopoverTrigger asChild>
        <Input
          {...rest}
          id={id}
          value={value}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          onFocus={() => setShow(true)}
          // The trigger would toggle the list shut on the click that follows focus.
          onClick={(e) => e.preventDefault()}
          onChange={(e) => {
            onValueChange(e.target.value)
            setShow(true)
            setActive(-1)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setShow(true)
              const step = e.key === 'ArrowDown' ? 1 : -1
              setActive((a) => (a + step + items.length) % items.length)
            } else if (e.key === 'Enter' && open && active >= 0) {
              e.preventDefault()
              pick(items[active])
            } else if (e.key === 'Escape' && open) {
              e.stopPropagation()
              setShow(false)
            }
          }}
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => !(e.target as Element).closest('[role=combobox]') && setShow(false)}
      >
        <ul id={listId} role="listbox" className="max-h-48 overflow-y-auto">
          {items.map((o, i) => (
            <li
              key={o}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cn(
                'cursor-pointer rounded-v2-xs px-2 py-1.5 text-sm',
                i === active ? 'bg-v2-hover text-v2-text' : 'hover:bg-v2-hover'
              )}
              // Keep the input focused so the click lands before the list closes.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
            >
              {o}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

const GROUPS: { track: Track; label: string; kinds: [UpdateKind, string][] }[] = [
  {
    track: 'sales',
    label: 'Sales',
    kinds: [
      ['buyer_contacted', 'Buyer Contacted'],
      ['buyer_hesitant', 'Buyer Hesitant'],
      ['buyer_withdrew', 'Buyer Withdrew'],
      ['cancelled', 'Cancelled'],
      ['lapsed', 'Lapsed']
    ]
  },
  {
    track: 'loan',
    label: 'Loan',
    kinds: [
      ['loan_submitted', 'Submitted To A Bank'],
      ['documents_requested', 'Documents Requested'],
      ['documents_received', 'Documents Received'],
      ['valuation_shortfall', 'Valuation Shortfall'],
      ['loan_approved', 'Loan Approved'],
      ['loan_rejected', 'Loan Rejected'],
      ['loan_agreement_signed', 'Loan Agreement Signed'],
      ['disbursed', 'Disbursed']
    ]
  },
  {
    track: 'legal',
    label: 'Legal',
    kinds: [
      ['spa_appointment_set', 'SPA Appointment Set'],
      ['spa_signed', 'SPA Signed']
    ]
  }
]

const TRACK_OF = Object.fromEntries(GROUPS.flatMap((g) => g.kinds.map(([kind]) => [kind, g.track]))) as Record<
  UpdateKind,
  Track
>
const LABEL_OF = Object.fromEntries(GROUPS.flatMap((g) => g.kinds)) as Record<UpdateKind, string>

/** Updates that must say which bank; a decision without its application cannot mark it. */
const BANK_REQUIRED: ReadonlySet<UpdateKind> = new Set(['loan_approved', 'loan_rejected', 'valuation_shortfall'])
/** Updates that may say which bank: a document can be asked for before any submission. */
const BANK_OPTIONAL: ReadonlySet<UpdateKind> = new Set(['documents_requested', 'documents_received'])
/** Updates that stand on a signed SPA: offered only once one is on the case, and refused by the server before. */
const AFTER_SPA: ReadonlySet<UpdateKind> = new Set(['loan_agreement_signed', 'disbursed'])
/**
 * A bank decides an application once; a second decision on it would change
 * nothing, and a valuation shortfall after it could never be settled.
 */
const DECISIONS: ReadonlySet<UpdateKind> = new Set(['loan_approved', 'loan_rejected', 'valuation_shortfall'])
const DECIDED: ReadonlySet<ApplicationStatus> = new Set(['approved', 'rejected'])
const STILL_OPEN: ReadonlySet<ApplicationStatus> = new Set(['submitted', 'documents_pending'])

const DOCUMENTS = Object.keys(DOCUMENT_LABELS) as DocumentKind[]
/** Select value for a documents update that is not tied to one bank. */
const NO_BANK = 'none'
/** Select value for documents received that clear everything outstanding. */
const ALL_DOCUMENTS = 'all'

/** Updates that close or end the case: each asks before it is recorded. */
const CONFIRM: Partial<Record<UpdateKind, { title: string; description: string; action: string }>> = {
  cancelled: {
    title: 'Record This Booking As Cancelled?',
    description:
      'The case closes: it leaves the Chase List and the forecast, its unit can be booked again, and this page stops taking updates. This cannot be undone from the case page.',
    action: 'Record Cancellation'
  },
  lapsed: {
    title: 'Record This Booking As Lapsed?',
    description:
      'The case closes: it leaves the Chase List and the forecast, its unit can be booked again, and this page stops taking updates. This cannot be undone from the case page.',
    action: 'Record Lapse'
  },
  buyer_withdrew: {
    title: 'Record That The Buyer Withdrew?',
    description:
      'Any bank application still waiting is marked withdrawn, and Waiting On moves to a decision to release the unit. This cannot be undone from the case page.',
    action: 'Record Withdrawal'
  }
}

/** The next calendar day, as a date string. */
const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

/** The server's limit on a note; the field stops here, so the AI is never asked about a note that cannot be saved. */
const NOTE_MAX = 300

/** A refusal's own words, unless they are a raw field message. */
const plainRefusal = (message: string) =>
  /^note must be/i.test(message) ? `Keep the note under ${NOTE_MAX} characters.` : message

const EYEBROW = 'text-[11px] font-medium uppercase tracking-[0.08em] text-v2-text-muted'

/** Runs when a save stops partway through or leaves a target in doubt. */
export type PartialSaveDetail = { unknown: boolean }

const isDefiniteRefusal = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.status !== null && error.status >= 400 && error.status < 500

export function RecordUpdateForm({
  booking,
  bookings,
  applications,
  panel = [],
  summary,
  referenceDate,
  reportedBy,
  messageId,
  onRecorded,
  onPartialSaved,
  initialKind,
  lockKind = false,
  saving = false,
  onSavingChange,
  isTargetEligible,
  collapsible = false,
  bare = false,
  assist,
  className
}: {
  booking: Booking
  /** When set for bulk updates, records the same update on each booking in order. */
  bookings?: Booking[]
  /** This booking's bank applications. */
  applications: UpdateApplication[]
  /** Every application in the snapshot: the known banks and their bankers, offered as suggestions. */
  panel?: Pick<LoanApplication, 'bank' | 'banker'>[]
  /** The case as derived now; gives each application its status. */
  summary: CaseSummary
  /** The desks' today: the default day, and the latest one an update can carry. */
  referenceDate: string
  /** The staff name the update is recorded under. */
  reportedBy: string
  /** The message this was opened from: only what it can say about a loan is offered, and the update belongs to it. */
  messageId?: string
  /** Re-reads the case once the update is saved. */
  onRecorded: () => Promise<void>
  /** Runs when a multi-booking save stops partway through or hits an unknown result. */
  onPartialSaved?: (savedIds: string[], detail?: PartialSaveDetail) => Promise<void> | void
  /**
   * Opens the form already set to this update, as the Legal queue's island
   * action does: a legal admin has already decided the appointment happened, and is
   * here only to write it down. Omitted, the form starts on the choice.
   */
  initialKind?: UpdateKind
  /** Locks What Happened to `initialKind` as plain text instead of a chooser. */
  lockKind?: boolean
  /** External busy flag held above the dialog so dismissal and re-entry stay blocked. */
  saving?: boolean
  /** Notifies the parent when a save starts and ends (after refresh callbacks). */
  onSavingChange?: (saving: boolean) => void
  /** Checked right before each post in a batch so targets that left their queue are skipped. */
  isTargetEligible?: (bookingId: string) => boolean
  /**
   * `true` on the case page, where the form opens closed behind a
   * "Record An Update" button. `false` leaves it open on load, for callers
   * that have no room for the toggle (a dialog, a narrow sheet).
   */
  collapsible?: boolean
  /** Inside the case panel, whose title already names the form: no heading or divider of its own. */
  bare?: boolean
  /**
   * The case page turns Mortar AI's read on: pressing Record Update first shows a clearer note and a follow-up,
   * and saves nothing until the person keeps one. `owner` is who a kept follow-up is for.
   */
  assist?: { owner: { role: OwnerRole; name: string }; nowSentence?: string }
  /** Sits on the caller's own separator, where the form is not the last block. */
  className?: string
}) {
  const [selectedKind, setSelectedKind] = useState<UpdateKind | ''>(initialKind ?? '')
  const lockedKind = lockKind ? initialKind : undefined
  const kind = lockedKind ?? selectedKind
  const [open, setOpen] = useState(false)
  const [applicationId, setApplicationId] = useState('')
  const [bank, setBank] = useState('')
  const [banker, setBanker] = useState('')
  const [documentKind, setDocumentKind] = useState('')
  const [appointmentOn, setAppointmentOn] = useState('')
  // Null until the person picks a date, so a form left open past midnight moves to the new day.
  const [pickedOn, setPickedOn] = useState<string | null>(null)
  const occurredOn = pickedOn ?? referenceDate
  const [note, setNote] = useState('')
  const [noteCut, setNoteCut] = useState(false)
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const onSavingChangeRef = useRef(onSavingChange)
  const isTargetEligibleRef = useRef(isTargetEligible)
  useEffect(() => {
    onSavingChangeRef.current = onSavingChange
    isTargetEligibleRef.current = isTargetEligible
  })
  const [read, setRead] = useState<{ note: string; result: UpdateAssist } | null>(null)
  const [readSaved, setReadSaved] = useState(false)
  const [followDone, setFollowDone] = useState(false)
  const busy = pending || saving

  const statusOf = new Map(summary.applications.map((a) => [a.id, a.status]))
  const status = (app: UpdateApplication): ApplicationStatus => statusOf.get(app.id) ?? 'submitted'
  const stillOpen = applications.filter((a) => STILL_OPEN.has(status(a)))
  // Same rule as the server's duplicate check: exact match, ignoring case and spaces.
  const sameBank = (a: { bank: string }) => a.bank.trim().toLowerCase() === bank.trim().toLowerCase()
  const bankAlreadyOpen = bank.trim() !== '' && stillOpen.some(sameBank)
  const bankRejected = bank.trim() !== '' && applications.some((a) => sameBank(a) && status(a) === 'rejected')
  const bankNames = [...new Set([...BANKS, ...panel.map((a) => a.bank)])]
  const bankerNames = [...new Set(panel.filter(sameBank).map((a) => a.banker))]
  /**
   * The bank a document update is for when the reader names none: the one
   * still deciding, or, once none is, the one that approved. Its request
   * clears only with a receipt that names it.
   */
  const approved = applications.filter((a) => status(a) === 'approved')
  const documentsBank =
    stillOpen.length === 1 ? stillOpen[0] : stillOpen.length === 0 && approved.length === 1 ? approved[0] : null
  const bankRequired = kind !== '' && BANK_REQUIRED.has(kind)
  const bankOptional = kind !== '' && BANK_OPTIONAL.has(kind)
  const takesDocument = kind !== '' && BANK_OPTIONAL.has(kind)
  const decision = kind !== '' && DECISIONS.has(kind)
  const confirmation = kind === '' ? undefined : CONFIRM[kind]
  const offered = (value: UpdateKind) =>
    (summary.spaSigned || !AFTER_SPA.has(value)) && (messageId === undefined || MESSAGE_LOAN_KINDS.has(value))

  const choose = (next: UpdateKind) => {
    if (lockedKind) return
    setSelectedKind(next)
    setDocumentKind('')
    setAppointmentOn('')
    setBank('')
    setBanker('')
    // One application still with a bank is the one meant (for documents, the
    // approving bank once none is deciding); otherwise a document is on file for
    // every bank until the reader names the one it was sent to.
    // Opened from a message whose bank was unclear, the form never picks one.
    if (messageId !== undefined) setApplicationId('')
    else if (BANK_REQUIRED.has(next)) setApplicationId(stillOpen.length === 1 ? stillOpen[0].id : '')
    else if (BANK_OPTIONAL.has(next)) setApplicationId(documentsBank ? documentsBank.id : NO_BANK)
    else setApplicationId('')
  }

  const reset = () => {
    setSelectedKind(initialKind ?? '')
    setApplicationId('')
    setBank('')
    setBanker('')
    setDocumentKind('')
    setAppointmentOn('')
    setPickedOn(null)
    setNote('')
    setNoteCut(false)
  }

  const targets = bookings ?? [booking]
  const isBulk = targets.length > 1
  const usesBankFields =
    kind !== '' && (kind === 'loan_submitted' || BANK_REQUIRED.has(kind) || BANK_OPTIONAL.has(kind))
  const bulkUsesBank = isBulk && usesBankFields

  const missing =
    targets.length === 0 ||
    kind === '' ||
    !occurredOn ||
    bulkUsesBank ||
    (kind === 'loan_submitted' && (!bank.trim() || !banker.trim() || bankAlreadyOpen)) ||
    (bankRequired && (!applicationId || applicationId === NO_BANK)) ||
    (messageId !== undefined && applications.length > 0 && !applicationId) ||
    (takesDocument && !documentKind) ||
    (kind === 'spa_appointment_set' && !appointmentOn)

  const minBookingDate = targets.reduce(
    (latest, item) => (item.bookingDate > latest ? item.bookingDate : latest),
    targets[0]?.bookingDate ?? ''
  )

  const saveOne = async (targetBookingId: string, extra: string) => {
    if (kind === '') return
    if (isBulk && usesBankFields) {
      throw new ApiError('This Update Must Be Recorded One Booking At A Time.', 400)
    }
    if (kind === 'loan_submitted') {
      await postApplication({
        bookingId: targetBookingId,
        bank: bank.trim(),
        banker: banker.trim(),
        occurredOn,
        note: extra || undefined,
        reportedBy
      })
      return
    }
    const application = isBulk ? undefined : applications.find((a) => a.id === applicationId)
    const written = kind === 'spa_appointment_set' ? [`Appointment On ${appointmentOn}`, extra] : [extra]
    await postEvent({
      bookingId: targetBookingId,
      track: TRACK_OF[kind],
      kind,
      applicationId: (bankRequired || bankOptional) && application ? application.id : undefined,
      document: takesDocument ? (documentKind === ALL_DOCUMENTS ? null : (documentKind as DocumentKind)) : undefined,
      occurredOn,
      messageId,
      note: written.filter(Boolean).join(' · ') || undefined,
      reportedBy
    })
  }

  /** Saves the update; `hold` leaves the panel open (a follow-up still waits). Says whether the update was saved. */
  const save = async (text?: string, hold = false): Promise<boolean> => {
    if (bulkUsesBank) {
      notify.error('This Update Must Be Recorded One Booking At A Time.')
      return false
    }
    if (kind === '' || missing || targets.length === 0) return false
    setPending(true)
    onSavingChangeRef.current?.(true)
    const extra = (text ?? note).trim()
    const savedIds: string[] = []
    try {
      for (const target of targets) {
        if (isTargetEligibleRef.current && !isTargetEligibleRef.current(target.id)) {
          continue
        }
        await saveOne(target.id, extra)
        savedIds.push(target.id)
      }
      if (savedIds.length < targets.length) {
        setConfirming(false)
        await onPartialSaved?.(savedIds, { unknown: false })
        if (isBulk) {
          notify.error(`Saved ${savedIds.length} Of ${targets.length} Bookings. The Rest Were Not Saved.`)
        } else {
          notify.error('This Booking Is No Longer In This Queue. It Was Not Saved.')
        }
        return false
      }
      if (targets.length === 1) {
        const application = kind === 'loan_submitted' ? undefined : applications.find((a) => a.id === applicationId)
        const detail = kind === 'loan_submitted' ? `, ${bank.trim()}` : application ? `, ${application.bank}` : ''
        notify.success(`Recorded: ${LABEL_OF[kind]}${detail}.`, { href: `/bookings/${targets[0]!.id}` })
      } else {
        notify.success(`Recorded ${LABEL_OF[kind]} For ${targets.length} Bookings.`, { href: '/bookings' })
      }
      setConfirming(false)
      // A follow-up still waits for Keep or Skip: the panel stays and closes when it has one.
      if (hold) return true
      reset()
      setRead(null)
      await onRecorded()
      return true
    } catch (e) {
      setConfirming(false)
      if (isBulk) {
        const definite = isDefiniteRefusal(e)
        await onPartialSaved?.(savedIds, { unknown: !definite })
        if (definite) {
          notify.error(`Saved ${savedIds.length} Of ${targets.length} Bookings. The Rest Were Not Saved.`)
        } else {
          const prefix = savedIds.length > 0 ? `Saved ${savedIds.length} Of ${targets.length} Bookings. ` : ''
          notify.error(`${prefix}The Last One May Or May Not Have Been Saved. Check It Before Trying Again.`)
        }
      } else if (onPartialSaved && !isDefiniteRefusal(e)) {
        await onPartialSaved(savedIds, { unknown: true })
        notify.error('The Last One May Or May Not Have Been Saved. Check It Before Trying Again.')
      } else {
        // The server's own words for a refusal it wants read (4xx); a plain sentence otherwise.
        notify.error(e instanceof ApiError ? plainRefusal(e.message) : 'Could not record the update. Try again.')
      }
      return false
    } finally {
      setPending(false)
      onSavingChangeRef.current?.(false)
    }
  }

  const record = () => {
    if (bulkUsesBank) {
      notify.error('This Update Must Be Recorded One Booking At A Time.')
      return
    }
    if (missing || busy) return
    if (confirmation) setConfirming(true)
    else void submit()
  }

  /** With Mortar AI on, the note is read first and nothing is saved; with it off or failing, the note is saved as typed. */
  const submit = async () => {
    const typed = note.trim()
    if (assist && !isBulk && !messageId && typed) {
      setPending(true)
      setConfirming(false)
      // The sheet holds open while Mortar AI reads, so closing it cannot leave a save running behind the person.
      onSavingChangeRef.current?.(true)
      const result = await postUpdateAssist(booking.id, typed).catch(() => null)
      onSavingChangeRef.current?.(false)
      if (!mountedRef.current) return
      setPending(false)
      if (result && (result.rewrite || result.followUp)) {
        setRead({ note: typed, result })
        setReadSaved(false)
        setFollowDone(false)
        return
      }
    }
    await save()
  }

  const finishRead = async () => {
    reset()
    setRead(null)
    await onRecorded()
  }

  /** Saves the update the panel is about, keeping the panel open; true when it is on record. */
  const saveRead = async (text: string) => {
    if (readSaved) return true
    const saved = await save(text, true)
    if (saved) setReadSaved(true)
    return saved
  }

  /** Runs `work` with the busy flag held (and the sheet told to stay open) until it and the refresh after it are done. */
  const whileBusy = async (work: () => Promise<void>) => {
    setPending(true)
    onSavingChangeRef.current?.(true)
    try {
      await work()
    } finally {
      onSavingChangeRef.current?.(false)
      if (mountedRef.current) setPending(false)
    }
  }

  /** Keep Rewrite, Keep Mine or Save Update: the note is recorded; the panel closes unless a follow-up still waits. */
  const keepNote = async (text: string) => {
    if (!(await saveRead(text))) return
    if ((!read?.result.followUp || followDone) && mountedRef.current) await whileBusy(finishRead)
  }

  /** Keep on the follow-up records the note as typed (if no choice was made yet) and creates the task, then closes. */
  const keepFollowUp = async (dueOn: string) => {
    const followUp = read?.result.followUp
    if (!read || !followUp || !assist) return
    if (!(await saveRead(read.note))) return
    await whileBusy(async () => {
      try {
        await postTask({
          bookingId: booking.id,
          action: followUp.action,
          title: followUp.title,
          ownerRole: assist.owner.role,
          ownerName: assist.owner.name,
          dueOn,
          origin: 'staff'
        })
      } catch (e) {
        notify.error(e instanceof ApiError ? plainRefusal(e.message) : 'Could not add the follow-up. Try again.')
        return
      }
      notify.success('Follow-up added.', { href: `/bookings/${booking.id}` })
      // A closed panel has already refreshed the case on its way out.
      if (!mountedRef.current) return
      setFollowDone(true)
      await finishRead()
    })
  }
  /** Skip records the note as typed (if no choice was made yet) with no follow-up, then closes. */
  const skipFollowUp = async () => {
    if (!read || !(await saveRead(read.note))) return
    if (!mountedRef.current) return
    setFollowDone(true)
    await whileBusy(finishRead)
  }

  // Leaving the panel before any choice saves nothing, and the person is told so.
  const unsavedRead = read !== null && !readSaved
  // A note saved while its follow-up still waits has not refreshed the case yet: closing the panel does that.
  const staleRead = read !== null && readSaved
  const unsavedRef = useRef(false)
  const staleRef = useRef(false)
  const busyRef = useRef(false)
  const mountedRef = useRef(true)
  const onRecordedRef = useRef(onRecorded)
  useEffect(() => {
    unsavedRef.current = unsavedRead
    staleRef.current = staleRead
    busyRef.current = busy
    onRecordedRef.current = onRecorded
  })
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (unsavedRef.current && !busyRef.current) notify.info('Nothing was saved. The update was not recorded.')
      if (staleRef.current) void onRecordedRef.current()
    }
  }, [])

  // The form itself, unchanged: the toggle only decides whether it is on screen.
  const form = read ? (
    <UpdateAssistPanel
      note={read.note}
      assist={read.result}
      nowSentence={assist?.nowSentence}
      today={referenceDate}
      tomorrow={nextDay(referenceDate)}
      saved={readSaved}
      followDone={followDone}
      busy={busy}
      onSave={(text) => void keepNote(text)}
      onKeepFollowUp={(dueOn) => void keepFollowUp(dueOn)}
      onSkipFollowUp={() => void skipFollowUp()}
    />
  ) : (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          {lockedKind ? (
            <>
              <span className="text-xs font-medium leading-none">What Happened</span>
              <p className="flex h-9 items-center text-sm text-v2-text">{LABEL_OF[lockedKind]}</p>
            </>
          ) : (
            <>
              <Label htmlFor="record-update-kind">What Happened</Label>
              <Select value={kind} onValueChange={(next) => choose(next as UpdateKind)}>
                <SelectTrigger id="record-update-kind" className="w-full">
                  <SelectValue placeholder="Choose What Happened" />
                </SelectTrigger>
                <SelectContent>
                  {GROUPS.filter((group) => group.kinds.some(([value]) => offered(value))).map((group, i) => (
                    <SelectGroup key={group.track}>
                      {i > 0 && <SelectSeparator />}
                      <SelectLabel>{group.label}</SelectLabel>
                      {group.kinds
                        .filter(([value]) => offered(value))
                        .map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="record-update-when">When It Happened</Label>
          <DateField
            id="record-update-when"
            label="When It Happened"
            value={occurredOn}
            onChange={setPickedOn}
            min={minBookingDate}
            max={referenceDate}
            today={referenceDate}
          />
        </div>
      </div>

      {bulkUsesBank && (
        <p role="alert" className="text-xs text-v2-danger-fg">
          This Update Must Be Recorded One Booking At A Time.
        </p>
      )}

      {!bulkUsesBank && kind === 'loan_submitted' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="record-update-bank-name">Bank</Label>
            <SuggestInput
              id="record-update-bank-name"
              value={bank}
              options={bankNames}
              onValueChange={setBank}
              placeholder="e.g. Apex Bank"
            />
            {bankAlreadyOpen && (
              <p role="alert" className="text-xs text-v2-danger-fg">
                {bank.trim()} Already Has An Open Application On This Booking
              </p>
            )}
            {!bankAlreadyOpen && bankRejected && (
              <p className="text-xs text-v2-text-secondary">{bank.trim()} Previously Rejected This Booking</p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="record-update-banker">Banker</Label>
            <SuggestInput
              id="record-update-banker"
              value={banker}
              options={bankerNames}
              onValueChange={setBanker}
              placeholder="Who handles it at the bank"
            />
          </div>
        </div>
      )}

      {!bulkUsesBank && (bankRequired || (bankOptional && applications.length > 0) || takesDocument) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {bankRequired && applications.length === 0 ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium leading-none">Which Bank</span>
              <p className="flex h-9 items-center text-sm text-v2-text-secondary">Record Submitted To A Bank First</p>
            </div>
          ) : bankRequired || (bankOptional && applications.length > 0) ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="record-update-application">Which Bank</Label>
              <Select value={applicationId} onValueChange={setApplicationId}>
                <SelectTrigger id="record-update-application" className="w-full">
                  <SelectValue placeholder="Choose The Bank" />
                </SelectTrigger>
                <SelectContent>
                  {bankOptional && (
                    <SelectItem value={NO_BANK}>
                      {kind === 'documents_received' ? 'On File, For Every Bank' : 'Not For One Bank'}
                    </SelectItem>
                  )}
                  {applications.map((app) => (
                    <SelectItem key={app.id} value={app.id} disabled={decision && DECIDED.has(status(app))}>
                      <span>{app.bank}</span>
                      <span className="text-v2-text-muted">{`· ${APPLICATION_STATUS_LABELS[status(app)]}`}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {takesDocument && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="record-update-document">Document</Label>
              <Select value={documentKind} onValueChange={setDocumentKind}>
                <SelectTrigger id="record-update-document" className="w-full">
                  <SelectValue placeholder="Choose The Document" />
                </SelectTrigger>
                <SelectContent>
                  {kind === 'documents_received' && (
                    <SelectItem value={ALL_DOCUMENTS}>All Outstanding Documents</SelectItem>
                  )}
                  {DOCUMENTS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {DOCUMENT_LABELS[d]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      )}

      {kind === 'spa_appointment_set' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="record-update-appointment">Appointment Date</Label>
            <DateField
              id="record-update-appointment"
              label="Appointment Date"
              value={appointmentOn}
              onChange={setAppointmentOn}
              min={minBookingDate}
              today={referenceDate}
            />
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="record-update-note">Note</Label>
        <textarea
          id="record-update-note"
          rows={2}
          value={note}
          onChange={(e) => {
            // A paste over the limit is cut, and the person is told, not left to find the end missing.
            setNoteCut(e.target.value.length > NOTE_MAX)
            setNote(e.target.value.slice(0, NOTE_MAX))
          }}
          aria-describedby="record-update-note-left"
          placeholder="Optional: what the bank, buyer or solicitor said"
          className="v2-body flex w-full resize-y rounded-v2-sm border border-v2-strong bg-v2-surface px-3 py-2 text-v2-text outline-none placeholder:text-v2-text-muted focus-visible:border-v2-focus focus-visible:shadow-[inset_0_0_0_1px_var(--v2-focus)]"
        />
        <p
          id="record-update-note-left"
          className={cn(
            'text-[12px] leading-4 tabular-nums',
            noteCut ? 'font-medium text-v2-danger-fg' : 'text-v2-text-muted'
          )}
        >
          {noteCut
            ? `Cut to ${NOTE_MAX} characters. The rest was not kept.`
            : `${NOTE_MAX - note.length} of ${NOTE_MAX} characters left`}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" variant="secondary" disabled={missing || busy} onClick={record}>
          {busy ? 'Recording…' : 'Record Update'}
        </Button>
        <span className="text-[13px] text-v2-text-muted">Recorded As {reportedBy}</span>
      </div>

      <Dialog
        open={confirming}
        onOpenChange={(next) => {
          if (!busy) setConfirming(next)
        }}
      >
        {confirmation && (
          <DialogContent
            onOpenAutoFocus={(e) => {
              e.preventDefault()
              cancelRef.current?.focus()
            }}
          >
            <DialogHeader>
              <DialogTitle>{confirmation.title}</DialogTitle>
              <DialogDescription>{confirmation.description}</DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
              <DialogClose asChild>
                <Button ref={cancelRef} type="button" variant="secondary" disabled={busy}>
                  Cancel
                </Button>
              </DialogClose>
              <Button type="button" variant="destructive" disabled={busy} onClick={() => void submit()}>
                {busy ? 'Recording…' : confirmation.action}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  )

  if (bare) return <div className="flex flex-col gap-3">{form}</div>

  if (!collapsible) {
    return (
      <section
        aria-labelledby="record-update-heading"
        className={cn('flex flex-col gap-3 border-t border-v2-hairline pt-4', className)}
      >
        <h2 id="record-update-heading" className={EYEBROW}>
          Record An Update
        </h2>
        {form}
      </section>
    )
  }

  return (
    <section
      aria-label="Record An Update"
      className={cn('flex flex-col items-start gap-3 border-t border-v2-hairline pt-4', className)}
    >
      <Button
        type="button"
        size="sm"
        variant="secondary"
        aria-expanded={open}
        aria-controls="record-update-form"
        onClick={() => setOpen((was) => !was)}
      >
        {open ? 'Close' : 'Record An Update'}
      </Button>
      <Fold open={open} id="record-update-form" className="-mt-3 w-full">
        <div className="flex flex-col gap-3 pt-3">{form}</div>
      </Fold>
    </section>
  )
}
