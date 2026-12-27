import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { detectDateOrder, parseSheetDate, SHEET_FIELD_LABELS, unitKey, type SheetField } from '@mortar/core'
import { DateField } from '@/components/bookings/DateField'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { fetchInventory, importBookings } from '@/lib/api'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { useProjectSettings } from '@/lib/projectSettings'
import { fakeBuyer } from '../import/demoBuyer'
import { checkChatBooking } from './bookingDraft'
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
  onSaved: () => void
  onNavigate?: () => void
}

export function BookingDialog({ request, onClose, onSaved, onNavigate }: Props) {
  const { persona } = usePersona()
  const allowed = persona === 'sales-admin' || persona === 'manager'
  const [saving, setSaving] = useState(false)
  const [created, setCreated] = useState<string>()
  const problem = allowed ? request.error : 'Only Sales Admin and Manager can create bookings.'
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose()
      }}
    >
      <DialogContent overlayClassName="z-[72]" className="z-[73] max-h-[90dvh] max-w-[560px] gap-4 p-5 sm:p-6">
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
            <Link
              to={`/bookings/${created}`}
              onClick={() => {
                onClose()
                onNavigate?.()
              }}
            >
              Open {created}
            </Link>
          </Button>
        ) : problem ? (
          <Button type="button" variant="secondary" onClick={onClose}>
            Back To Chat
          </Button>
        ) : (
          <Review
            request={request}
            onClose={onClose}
            onCreated={(id) => {
              onSaved()
              setCreated(id)
            }}
            saving={saving}
            setSaving={setSaving}
          />
        )}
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
      <details
        className="min-w-0 border-y border-v2-hairline py-3"
        open={extra.some((key) => request.fields[key] !== undefined) || Boolean(request.fields.project)}
      >
        <summary className="cursor-pointer text-sm font-medium">Buyer And Assignment Details</summary>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {request.fields.project && field('project')}
          {extra.map(field)}
        </div>
      </details>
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
          checked the price and income.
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
