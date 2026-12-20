/**
 * Grouped eSPA details (Buyer, Buyer's Witness, Sale, Unit) with per-field Copy buttons, an unfolded
 * Still Missing alert at the top when any stored field is empty, and one small form to save Buyer and
 * Buyer's Witness fields.
 */
import { useState, type ReactNode } from 'react'
import { ChevronRight, Copy } from 'lucide-react'
import {
  ESPA_DETAIL_LABELS,
  type EspaBuyerDetails,
  type EspaDetailKey,
  type EspaGroups,
  type EspaWitnessDetails
} from '@mortar/core'
import { formatRm } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { FlowView } from '@/lib/api'
import { cn } from '@/lib/utils'

const BUYER_EDIT_KEYS: readonly (keyof EspaBuyerDetails)[] = [
  'address',
  'postcode',
  'city',
  'state',
  'country',
  'citizenship',
  'race'
]

const WITNESS_EDIT_KEYS: readonly (keyof EspaWitnessDetails)[] = ['name', 'ic', 'mobile', 'email']

const RECORD_LABELS: Record<EspaGroups['fromProjectRecords'][number], string> = {
  spaDate: 'SPA Date',
  developerDiscount: 'Developer Discount',
  pricePerSqm: 'Price Per Square Metre',
  schedules: 'Schedules'
}

type FieldRow = { key: string; label: string; value: string | null }
type BuyerFormState = Record<keyof EspaBuyerDetails, string>
type WitnessFormState = Record<keyof EspaWitnessDetails, string>

const clean = (value: string | null | undefined): string | null => {
  const trimmed = (value ?? '').trim()
  return trimmed === '' ? null : trimmed
}

const buyerToForm = (buyer: EspaGroups['buyer']): BuyerFormState => ({
  address: buyer.address ?? '',
  postcode: buyer.postcode ?? '',
  city: buyer.city ?? '',
  state: buyer.state ?? '',
  country: buyer.country ?? '',
  citizenship: buyer.citizenship ?? '',
  race: buyer.race ?? ''
})

const witnessToForm = (witness: EspaWitnessDetails): WitnessFormState => ({
  name: witness.name ?? '',
  ic: witness.ic ?? '',
  mobile: witness.mobile ?? '',
  email: witness.email ?? ''
})

function GroupFold({
  title,
  ready,
  total,
  hasMissing,
  defaultOpen,
  children
}: {
  title: string
  ready: number
  total: number
  hasMissing: boolean
  defaultOpen: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen || hasMissing)

  return (
    <details
      open={hasMissing || open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="group min-w-0 rounded-v2-md border border-v2-hairline bg-v2-surface"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2 text-[14px] font-medium text-v2-text outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronRight
            aria-hidden="true"
            className="size-4 shrink-0 text-v2-text-muted group-open:rotate-90 motion-safe:transition-transform motion-safe:duration-[var(--motion-fast)]"
          />
          <span className="truncate">{title}</span>
        </span>
        <span
          className={cn(
            'shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-medium leading-4 tabular-nums',
            hasMissing ? 'bg-v2-danger-bg text-v2-danger-fg' : 'bg-v2-positive-bg text-v2-positive-fg'
          )}
        >
          {ready} of {total} ready
        </span>
      </summary>
      <div className="border-t border-v2-hairline px-3.5 pb-2">{children}</div>
    </details>
  )
}

function ValueRows({
  rows,
  copiedKey,
  onCopy
}: {
  rows: FieldRow[]
  copiedKey: string | null
  onCopy: (key: string, value: string | null) => void
}) {
  return (
    <ul className="divide-y divide-v2-hairline">
      {rows.map((row) => {
        const present = clean(row.value) !== null
        return (
          <li
            key={row.key}
            className={cn(
              'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2 text-[14px] sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]',
              !present && '-mx-2 rounded-v2-sm bg-v2-danger-bg px-2'
            )}
          >
            <span className="col-span-full text-[13px] text-v2-text-secondary sm:col-span-1">{row.label}</span>
            <span className="min-w-0 wrap-anywhere font-v2-mono text-[13px] text-v2-text">
              {present ? (
                row.value
              ) : (
                <span className="inline-flex rounded-full bg-v2-danger-bg px-2 py-0.5 font-v2-sans text-[12px] font-medium text-v2-danger-fg">
                  Missing
                </span>
              )}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!present || row.value?.includes('•')}
              onClick={() => onCopy(row.key, row.value)}
            >
              <Copy aria-hidden="true" /> {copiedKey === row.key ? 'Copied' : 'Copy'}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}

/** Displays the four eSPA detail groups, missing summary, Copy buttons, and the editable Buyer/Witness form. */
export function EspaDetailsGroups({
  espaDetails,
  askWho,
  canEdit = true,
  saveMain = false,
  onSave,
  onError
}: {
  espaDetails: NonNullable<FlowView['espaDetails']>
  askWho?: string | null
  canEdit?: boolean
  saveMain?: boolean
  onSave: (details: { buyer: EspaBuyerDetails; witness: EspaWitnessDetails }) => Promise<void> | void
  onError?: (error: unknown) => void
}) {
  const { groups, missing } = espaDetails
  const [buyerEdits, setBuyerEdits] = useState<Partial<BuyerFormState>>({})
  const [witnessEdits, setWitnessEdits] = useState<Partial<WitnessFormState>>({})
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const buyerForm: BuyerFormState = { ...buyerToForm(groups.buyer), ...buyerEdits }
  const witnessForm: WitnessFormState = { ...witnessToForm(groups.witness), ...witnessEdits }

  const copyValue = async (key: string, value: string | null) => {
    const text = clean(value)
    if (!text) return
    try {
      if (!navigator.clipboard) throw new Error('No clipboard')
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
    } catch {
      onError?.(new Error('Could Not Copy. Select The Text And Copy It.'))
    }
  }

  const submit = async () => {
    setSaving(true)
    try {
      await onSave({
        buyer: {
          address: clean(buyerForm.address),
          postcode: clean(buyerForm.postcode),
          city: clean(buyerForm.city),
          state: clean(buyerForm.state),
          country: clean(buyerForm.country),
          citizenship: clean(buyerForm.citizenship),
          race: clean(buyerForm.race)
        },
        witness: {
          name: clean(witnessForm.name),
          ic: clean(witnessForm.ic),
          mobile: clean(witnessForm.mobile),
          email: clean(witnessForm.email)
        }
      })
      setBuyerEdits({})
      setWitnessEdits({})
    } finally {
      setSaving(false)
    }
  }

  const buyerRows: FieldRow[] = [
    { key: 'buyer.name', label: 'Name', value: groups.buyer.name },
    { key: 'buyer.phone', label: 'Phone', value: groups.buyer.phone },
    { key: 'buyer.ic', label: 'IC Number', value: groups.buyer.ic },
    { key: 'buyer.address', label: 'Address', value: groups.buyer.address },
    { key: 'buyer.postcode', label: 'Postcode', value: groups.buyer.postcode },
    { key: 'buyer.city', label: 'City', value: groups.buyer.city },
    { key: 'buyer.state', label: 'State', value: groups.buyer.state },
    { key: 'buyer.country', label: 'Country', value: groups.buyer.country },
    { key: 'buyer.citizenship', label: 'Citizenship', value: groups.buyer.citizenship },
    { key: 'buyer.race', label: 'Race', value: groups.buyer.race }
  ]
  const buyerReady = buyerRows.filter((row) => clean(row.value) !== null).length
  const buyerMissing = buyerRows.length - buyerReady

  const witnessRows: FieldRow[] = [
    { key: 'witness.name', label: 'Name', value: groups.witness.name },
    { key: 'witness.ic', label: 'IC Or Passport', value: groups.witness.ic },
    { key: 'witness.mobile', label: 'Mobile', value: groups.witness.mobile },
    { key: 'witness.email', label: 'Email', value: groups.witness.email }
  ]
  const witnessReady = witnessRows.filter((row) => clean(row.value) !== null).length
  const witnessMissing = witnessRows.length - witnessReady

  const saleRows: FieldRow[] = [
    { key: 'sale.firstNamedBuyer', label: 'First-Named Buyer', value: groups.sale.firstNamedBuyer },
    {
      key: 'sale.financing',
      label: 'Financing Type',
      value: groups.sale.financing === 'cash' ? 'Cash' : 'Bank Loan'
    },
    { key: 'sale.priceRm', label: 'Price', value: formatRm(groups.sale.priceRm) }
  ]

  const unitRows: FieldRow[] = [
    { key: 'unit.unit', label: 'Unit', value: groups.unit.unit },
    { key: 'unit.project', label: 'Project', value: groups.unit.project }
  ]

  const projectRecordList = groups.fromProjectRecords.map((key) => RECORD_LABELS[key]).join(', ')

  return (
    <div className="space-y-3">
      {missing.length > 0 && (
        <div role="alert" className="rounded-v2-md bg-v2-danger-bg p-3 text-[14px] text-v2-danger-fg">
          <p className="font-medium">Still Missing</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {missing.map((key: EspaDetailKey) => (
              <li key={key}>
                {ESPA_DETAIL_LABELS[key]}
                {askWho ? `: Ask ${askWho}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-2">
        <GroupFold
          title="Buyer"
          ready={buyerReady}
          total={buyerRows.length}
          hasMissing={buyerMissing > 0}
          defaultOpen={!canEdit || buyerMissing > 0}
        >
          <ValueRows rows={buyerRows} copiedKey={copiedKey} onCopy={copyValue} />
        </GroupFold>

        <GroupFold
          title="Buyer's Witness"
          ready={witnessReady}
          total={witnessRows.length}
          hasMissing={witnessMissing > 0}
          defaultOpen={witnessMissing > 0}
        >
          <ValueRows rows={witnessRows} copiedKey={copiedKey} onCopy={copyValue} />
        </GroupFold>

        <GroupFold title="Sale" ready={saleRows.length} total={saleRows.length} hasMissing={false} defaultOpen={false}>
          <ValueRows rows={saleRows} copiedKey={copiedKey} onCopy={copyValue} />
        </GroupFold>

        <GroupFold title="Unit" ready={unitRows.length} total={unitRows.length} hasMissing={false} defaultOpen={false}>
          <ValueRows rows={unitRows} copiedKey={copiedKey} onCopy={copyValue} />
        </GroupFold>
      </div>

      <p className="text-[13px] text-v2-text-secondary">From your project records: {projectRecordList}.</p>

      {canEdit && (
        <form
          aria-label="Edit eSPA Details"
          className="space-y-4 rounded-v2-md border border-v2-hairline bg-v2-surface-muted/40 p-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {BUYER_EDIT_KEYS.map((field) => {
              const detailKey: EspaDetailKey = `buyer.${field}`
              const id = `espa-buyer-${field}`
              return (
                <div key={detailKey} className={cn('min-w-0 space-y-1', field === 'address' && 'sm:col-span-2')}>
                  <Label htmlFor={id}>{ESPA_DETAIL_LABELS[detailKey]}</Label>
                  <Input
                    id={id}
                    value={buyerForm[field]}
                    maxLength={200}
                    onChange={(event) => setBuyerEdits((before) => ({ ...before, [field]: event.target.value }))}
                  />
                </div>
              )
            })}
            {WITNESS_EDIT_KEYS.map((field) => {
              const detailKey: EspaDetailKey = `witness.${field}`
              const id = `espa-witness-${field}`
              return (
                <div key={detailKey} className="min-w-0 space-y-1">
                  <Label htmlFor={id}>{ESPA_DETAIL_LABELS[detailKey]}</Label>
                  <Input
                    id={id}
                    type={field === 'email' ? 'email' : 'text'}
                    value={witnessForm[field]}
                    maxLength={200}
                    onChange={(event) => setWitnessEdits((before) => ({ ...before, [field]: event.target.value }))}
                  />
                </div>
              )
            })}
          </div>
          <Button
            type="submit"
            variant={saveMain ? 'accent' : 'secondary'}
            disabled={saving}
            {...(saveMain ? { 'data-flow-main': '' } : {})}
          >
            Save eSPA Details
          </Button>
        </form>
      )}
    </div>
  )
}
