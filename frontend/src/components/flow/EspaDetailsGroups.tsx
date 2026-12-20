/**
 * eSPA details checklist: Buyer and Buyer's Witness items with tick boxes, an eye view of the backing
 * document, Undo, and the hand-entry and Delete And Request paths; Sale and Unit stay folded below.
 */
import { useState, type ReactNode } from 'react'
import { ChevronRight, Copy } from 'lucide-react'
import { type EspaDetailKey } from '@mortar/core'
import { formatRm } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import type { FlowView } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { EspaDetailsView, EspaItemView } from './espa/types'
import { DeleteRequestDialog } from './espa/DeleteRequestDialog'
import { EspaRow } from './espa/EspaRow'
import { EyeSheet } from './espa/EyeSheet'
import { BUYER_ITEM_KEYS, WITNESS_ITEM_KEYS } from './espa/keys'

const RECORD_LABELS: Record<'spaDate' | 'developerDiscount' | 'pricePerSqm' | 'schedules', string> = {
  spaDate: 'SPA Date',
  developerDiscount: 'Developer Discount',
  pricePerSqm: 'Price Per Square Metre',
  schedules: 'Schedules'
}

type FieldRow = { key: string; label: string; value: string | null }

const clean = (value: string | null | undefined): string | null => {
  const trimmed = (value ?? '').trim()
  return trimmed === '' ? null : trimmed
}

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

export type EspaItemActions = {
  tick: (key: EspaDetailKey) => Promise<unknown>
  untick: (key: EspaDetailKey) => Promise<unknown>
  value: (key: EspaDetailKey, value: string) => Promise<unknown>
  request: (key: EspaDetailKey) => Promise<unknown>
  undo: (key: EspaDetailKey) => Promise<unknown>
}

/** Displays the eSPA checklist (Buyer, Buyer's Witness) and the folded Sale and Unit groups. */
export function EspaDetailsGroups({
  espaDetails,
  canEdit = true,
  canType = false,
  actions,
  onError
}: {
  espaDetails: NonNullable<FlowView['espaDetails']> & Partial<EspaDetailsView>
  canEdit?: boolean
  /** Type It In and Delete And Request: Sales Admin and Manager only, never Legal Admin. */
  canType?: boolean
  actions: EspaItemActions
  onError?: (error: unknown) => void
}) {
  const { groups } = espaDetails
  const items = espaDetails.items ?? []
  const approved = espaDetails.approved ?? false
  const todoMessage = espaDetails.todoMessage ?? null
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState<{ key: EspaDetailKey; text: string } | null>(null)
  const [eye, setEye] = useState<EspaItemView | null>(null)
  const [deleting, setDeleting] = useState<EspaItemView | null>(null)

  const itemOf = (key: EspaDetailKey) => items.find((entry) => entry.key === key)
  const rowsOf = (keys: readonly EspaDetailKey[]) => keys.map(itemOf).filter((entry): entry is EspaItemView => !!entry)
  const buyerItems = rowsOf(BUYER_ITEM_KEYS)
  const witnessItems = rowsOf(WITNESS_ITEM_KEYS)
  const tickedOf = (list: EspaItemView[]) => list.filter((entry) => entry.state === 'ticked').length
  const allTicked = items.length > 0 && items.every((entry) => entry.state === 'ticked')

  const change = async (item: EspaItemView, text: string, send: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await send()
      setUndo({ key: item.key, text })
    } catch (error) {
      onError?.(error)
    } finally {
      setBusy(false)
    }
  }

  const undoLast = async () => {
    if (!undo) return
    setBusy(true)
    try {
      await actions.undo(undo.key)
      setUndo(null)
    } catch (error) {
      onError?.(error)
    } finally {
      setBusy(false)
    }
  }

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

  const checklist = (title: string, list: EspaItemView[]) => (
    <section
      aria-label={title}
      className="min-w-0 overflow-hidden rounded-v2-md border border-v2-hairline bg-v2-surface"
    >
      <div className="flex min-h-11 items-center justify-between gap-2 bg-v2-surface-muted px-3.5 py-2 text-[14px] font-medium text-v2-text">
        <span>{title}</span>
        <span
          className={cn(
            'shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-medium leading-4 tabular-nums',
            tickedOf(list) === list.length
              ? 'bg-v2-positive-bg text-v2-positive-fg'
              : 'bg-v2-warning-bg text-v2-warning-fg'
          )}
        >
          {tickedOf(list)} Of {list.length}
        </span>
      </div>
      <ul className="divide-y divide-v2-hairline">
        {list.map((item) => (
          <EspaRow
            key={item.key}
            item={item}
            canEdit={canEdit && !approved}
            canType={canType && !approved}
            busy={busy}
            onTick={() => void change(item, `${item.label} Ticked.`, () => actions.tick(item.key))}
            onUntick={() => void change(item, `${item.label} Unticked.`, () => actions.untick(item.key))}
            onValue={(value) => void change(item, `${item.label} Saved.`, () => actions.value(item.key, value))}
            onAskDelete={() => setDeleting(item)}
            onEye={() => setEye(item)}
          />
        ))}
      </ul>
    </section>
  )

  const buyerOnRecord: FieldRow[] = [
    { key: 'buyer.name', label: 'Name', value: groups.buyer.name },
    { key: 'buyer.phone', label: 'Phone', value: groups.buyer.phone },
    { key: 'buyer.ic', label: 'IC Number', value: groups.buyer.ic }
  ]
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
      {checklist('Buyer', buyerItems)}
      {checklist("Buyer's Witness", witnessItems)}

      {undo && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-v2-md bg-v2-inverse px-3.5 py-2 text-[14px] text-v2-on-primary"
        >
          <span>{undo.text}</span>
          {itemOf(undo.key)?.undoable !== false && (
            <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void undoLast()}>
              Undo
            </Button>
          )}
        </div>
      )}

      {todoMessage && (
        <div className="space-y-2 rounded-v2-md bg-v2-warning-bg p-3 text-[14px] text-v2-warning-fg">
          <p className="whitespace-pre-wrap">{todoMessage}</p>
          <Button type="button" size="sm" variant="secondary" onClick={() => void copyValue('todo', todoMessage)}>
            <Copy aria-hidden="true" /> {copiedKey === 'todo' ? 'Copied' : 'Copy Message'}
          </Button>
        </div>
      )}

      <p className="text-[13px] text-v2-text-secondary">
        {allTicked ? 'Every Item Is Ticked.' : 'Approval Opens When Every Item Is Ticked.'}
      </p>

      <div className="space-y-2">
        <GroupFold title="Buyer On Record" ready={3} total={3} hasMissing={false} defaultOpen={false}>
          <ValueRows rows={buyerOnRecord} copiedKey={copiedKey} onCopy={copyValue} />
        </GroupFold>
        <GroupFold title="Sale" ready={saleRows.length} total={saleRows.length} hasMissing={false} defaultOpen={false}>
          <ValueRows rows={saleRows} copiedKey={copiedKey} onCopy={copyValue} />
        </GroupFold>
        <GroupFold title="Unit" ready={unitRows.length} total={unitRows.length} hasMissing={false} defaultOpen={false}>
          <ValueRows rows={unitRows} copiedKey={copiedKey} onCopy={copyValue} />
        </GroupFold>
      </div>

      <p className="text-[13px] text-v2-text-secondary">From your project records: {projectRecordList}.</p>

      <EyeSheet item={eye} onClose={() => setEye(null)} />
      <DeleteRequestDialog
        item={deleting}
        busy={busy}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          const item = deleting
          setDeleting(null)
          if (item)
            void change(item, `${item.label} Deleted. A New Document Is Requested.`, () => actions.request(item.key))
        }}
      />
    </div>
  )
}
