import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { detectDateOrder, parseSheetDate, SHEET_FIELD_LABELS, unitKey, type SheetField } from '@mortar/core'
import { DateField } from '@/components/bookings/DateField'
import { Swap } from '@/components/ui/arrive'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Fold, FoldChevron } from '@/components/ui/fold'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { fetchInventory, importBookings } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useSnapshot } from '@/lib/data'
import { canPersonaOpen, usePersona } from '@/lib/persona'
import { useProjectSettings } from '@/lib/projectSettings'
import { fakeBuyer } from '../import/demoBuyer'
import { checkChatBooking } from './bookingDraft'
import { MascotTile } from './Mascot'
import type { Ask } from './useAsk'

const required = ['buyerName', 'unit', 'bookingDate', 'priceRm', 'grossMonthlyIncomeRm'] as const
const extra = [
  'ic',
  'phone',
  'age',
  'monthlyCommitmentsRm',
  'propertiesOwned',
  'financing',
  'bankApplied',
  'preApproval',
  'salesOwner',
  'legalFirm'
] as const
const sample = fakeBuyer(0)
const examples: Partial<Record<SheetField, string>> = {
  unit: 'A-18-06',
  priceRm: 'RM 480,000',
  grossMonthlyIncomeRm: 'RM 8,200',
  ic: sample.ic,
  phone: sample.phone,
  age: String(sample.age),
  monthlyCommitmentsRm: String(sample.monthlyCommitmentsRm),
  propertiesOwned: String(sample.propertiesOwned),
  financing: 'Cash, Bank Loan or Not Sure',
  preApproval: 'Yes, No or Not Yet'
}

interface Props {
  request: NonNullable<Ask['bookingRequest']>
  onClose: () => void
  onSaved?: () => void
  onNavigate?: () => void
}

export function BookingDialog({ request, onClose, onSaved, onNavigate }: Props) {
  const { persona } = usePersona()
  const allowed = canPersonaOpen(persona, '/import')
  const [suggesting, setSuggesting] = useState(request.kind === 'suggest')
  const [saving, setSaving] = useState(false)
  const [created, setCreated] = useState<string>()
  const problem = allowed ? request.error : 'Only Sales Admin and Manager can create bookings.'
  const leave = () => {
    onClose()
    onNavigate?.()
  }
  const [open, setOpen] = useState(true)
  const dismiss = () => {
    if (!saving) setOpen(false)
  }
  const prompt = !problem && suggesting
  const unit = request.fields.unit?.trim()
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss()
      }}
    >
      <DialogContent
        overlayClassName="z-[72] motion-safe:data-[state=closed]:[animation-delay:0ms] motion-safe:data-[state=closed]:[animation-duration:var(--motion-fast)]"
        className={cn(
          'z-[73] max-h-[90dvh] grid-cols-[minmax(0,1fr)] p-5 sm:p-6',
          prompt || created || problem ? 'max-w-[440px]' : 'max-w-[560px]'
        )}
        onCloseAutoFocus={onClose}
      >
        <Swap id={prompt ? 'prompt' : (created ?? 'review')} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
          {prompt ? (
            <>
              <MascotTile tile={40} image={28} />
              <div className="space-y-1">
                <DialogTitle>Do You Want To Create A New Booking?</DialogTitle>
                <DialogDescription>
                  {unit && /^[a-z0-9-]{1,24}$/i.test(unit)
                    ? `I found booking details for unit ${unit}.`
                    : 'These look like booking details.'}{' '}
                  You can check and edit them before saving.
                </DialogDescription>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="secondary" onClick={dismiss}>
                  Not Now
                </Button>
                <Button type="button" variant="accent" onClick={() => setSuggesting(false)}>
                  Review Booking
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1 pr-9">
                <DialogTitle>
                  {created
                    ? 'Booking Created'
                    : problem
                      ? 'New Booking'
                      : request.kind === 'help'
                        ? 'What You Need To Create A Booking'
                        : 'Review New Booking'}
                </DialogTitle>
                <DialogDescription>
                  {created
                    ? `${created} is ready to open.`
                    : (problem ??
                      'Enter the buyer, unit, booking date, price and gross monthly income. Use only sample contact details.')}
                </DialogDescription>
              </div>
              {created ? (
                <Button variant="accent" asChild>
                  <Link to={`/bookings/${created}`} onClick={leave}>
                    Open {created}
                  </Link>
                </Button>
              ) : problem ? (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="secondary" onClick={dismiss}>
                    Back To Chat
                  </Button>
                  {allowed && request.multiple && (
                    <Button variant="accent" asChild>
                      <Link to="/import" onClick={leave}>
                        Add Bookings
                      </Link>
                    </Button>
                  )}
                </div>
              ) : (
                <Review
                  request={request}
                  onClose={dismiss}
                  onCreated={(id) => {
                    onSaved?.()
                    setCreated(id)
                  }}
                  saving={saving}
                  setSaving={setSaving}
                />
              )}
            </>
          )}
        </Swap>
      </DialogContent>
    </Dialog>
  )
}

function Review({
  request,
  onClose,
  onCreated,
  saving,
  setSaving
}: Pick<Props, 'request' | 'onClose'> & {
  onCreated: (id: string) => void
  saving: boolean
  setSaving: (active: boolean) => void
}) {
  const { profile } = usePersona()
  const { snapshot, refresh } = useSnapshot()
  const { settings, loading, error } = useProjectSettings()
  const [fields, setFields] = useState(request.fields)
  const [expanded, setExpanded] = useState(
    () => extra.some((key) => request.fields[key] !== undefined) || Boolean(request.fields.project)
  )
  const [held, setHeld] = useState<Map<string, string>>()
  const [inventoryError, setInventoryError] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [failure, setFailure] = useState('')
  const pending = useRef(false)
  const id = useId()
  useEffect(() => {
    let current = true
    void fetchInventory()
      .then(({ held }) => {
        if (current) setHeld(new Map(held.map(({ project, unit }) => [unitKey(project, unit), 'another booking'])))
      })
      .catch(() => {
        if (current) setInventoryError(true)
      })
    return () => {
      current = false
    }
  }, [])

  const referenceDate = snapshot?.meta.referenceDate
  const review =
    held && referenceDate && !loading && !error
      ? checkChatBooking(fields, { settings, profile, referenceDate, held })
      : null
  const draft = review?.draft
  const missing = required.filter((key) => !fields[key]?.trim())
  const ready = draft && (!review.needsConfirm || confirmed)
  const save = async () => {
    if (!ready || !draft || pending.current) return
    pending.current = true
    setSaving(true)
    setFailure('')
    try {
      const { bookings } = await importBookings({ bookings: [draft], reportedBy: profile.name, source: 'Mortar AI' })
      onCreated(bookings[0].id)
      void refresh()
    } catch (cause) {
      pending.current = false
      setFailure(
        cause instanceof Error ? cause.message : 'Could not add this booking. Check Bookings before trying again.'
      )
    } finally {
      setSaving(false)
    }
  }
  function field(key: SheetField) {
    const label = SHEET_FIELD_LABELS[key]
    const fieldId = id + key
    const update = (value: string) => {
      setFields((before) => ({ ...before, [key]: value }))
      setFailure('')
      setConfirmed(false)
    }
    return (
      <div key={key} className={key === 'buyerName' ? 'col-span-full space-y-1.5' : 'min-w-0 space-y-1.5'}>
        <Label htmlFor={fieldId}>{label}</Label>
        {key === 'bookingDate' && referenceDate ? (
          <DateField
            id={fieldId}
            label={label}
            value={parseSheetDate(fields[key], detectDateOrder([fields[key]]).order) ?? ''}
            today={referenceDate}
            max={referenceDate}
            onChange={update}
            disabled={saving}
          />
        ) : (
          <Input
            id={fieldId}
            autoComplete="off"
            value={fields[key] ?? ''}
            placeholder={examples[key]}
            onChange={(e) => update(e.target.value)}
            disabled={saving}
          />
        )}
      </div>
    )
  }
  return (
    <>
      <div className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">{required.map(field)}</div>
      <div className="min-w-0 border-y border-v2-hairline py-3">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id + 'details'}
          onClick={() => setExpanded(!expanded)}
          className="flex w-full items-center justify-between gap-1 rounded-v2-xs text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus"
        >
          Buyer And Assignment Details
          <FoldChevron open={expanded} />
        </button>
        <Fold open={expanded} id={id + 'details'} keep>
          <div className="grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2">
            {request.fields.project && field('project')}
            {extra.map(field)}
          </div>
        </Fold>
      </div>
      <div aria-live="polite" className="space-y-1 text-sm text-v2-text-secondary">
        {error || inventoryError ? (
          <p role="alert">Could not check project settings or available units. Close and try again.</p>
        ) : !review ? (
          <p>Checking available units...</p>
        ) : missing.length ? (
          <p>Still needed: {missing.map((key) => SHEET_FIELD_LABELS[key]).join(', ')}.</p>
        ) : (
          review.errors.map((message) => (
            <p key={message} className="text-v2-danger-fg">
              {message}
            </p>
          ))
        )}
        {draft && (
          <p>
            {draft.project} · {draft.salesOwner} · {draft.legalFirm}
          </p>
        )}
        {review?.warnings.map((message) => (
          <p key={message}>{message}</p>
        ))}
        {failure && (
          <p role="alert" className="text-v2-danger-fg">
            {failure}
          </p>
        )}
      </div>
      {review?.needsConfirm && (
        <Label className="flex items-center gap-2">
          <Checkbox checked={confirmed} onCheckedChange={(value) => setConfirmed(value === true)} disabled={saving} />I
          Checked The Price And Income
        </Label>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" variant="accent" disabled={!ready || saving} onClick={() => void save()}>
          {saving ? 'Creating...' : 'Create Booking'}
        </Button>
      </div>
    </>
  )
}
