import {
  type Booking,
  type BuyerSignals,
  type CaseSummary,
  type Stage,
  ballInCourt,
  type EventKind,
  type Task
} from '@mortar/core'
import { STAGE_LABELS } from '@/components/case/StagePill'
import { BALL_HOLDER_LABELS } from '@/components/case/ball'
import { formatDays } from '@/components/case/format'
import { StatusPill, type V2Tone } from '@/components/v2/Card'
import { StuckAlarm } from '@/components/bookings/StuckAlarm'
import { BookingRowDetails } from '@/components/bookings/BookingRowDetails'
import { type SortState } from '@/components/ui/SortHeader'
import { Table } from '@/components/ui/table'
import { Checkbox } from '@/components/ui/checkbox'
import { Fragment, useEffect, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { formatSen } from '@mortar/core'
import { fetchFlowOptions } from '@/lib/api'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/utils'

export interface BookingRow {
  booking: Booking
  summary: CaseSummary
  signals: BuyerSignals | null
  confirmedKinds: ReadonlySet<EventKind>
  /** The open task due soonest; `null` when nobody is chasing the booking. */
  openTask: Task | null
  /** Open tasks for some other step than the case's current one. */
  otherOpen?: number
}

export type SortKey = 'age' | 'value' | 'risk'
export type Sort = SortState<SortKey>

const STAGE_TONES: Record<Stage, V2Tone> = {
  booked: 'neutral',
  loan_applied: 'neutral',
  lo_issued: 'positive',
  loan_agreement: 'positive',
  disbursed: 'positive',
  spa_signed: 'signed',
  cancelled: 'danger',
  lapsed: 'danger'
}

/** The banks a case has open applications with, for the Bank column. */
const banksOf = (summary: CaseSummary) =>
  [...new Set(summary.applications.map((entry) => entry.bank))].join(', ') || 'None'

const CHECKBOX =
  "relative after:absolute after:-inset-[3px] after:content-[''] size-[18px] rounded-v2-xs border-v2-strong bg-v2-surface data-[state=checked]:border-v2-primary data-[state=checked]:bg-v2-primary data-[state=checked]:text-v2-on-primary data-[state=indeterminate]:border-v2-primary data-[state=indeterminate]:bg-v2-primary data-[state=indeterminate]:text-v2-on-primary"

export function BookingsTable({
  rows,
  onInspect,
  selectedIds,
  onToggleSelected,
  onToggleAll
}: {
  rows: BookingRow[]
  sort?: Sort
  /** Called when a row is opened or closed, with the booking id (or null when it closes). */
  onInspect?: (bookingId: string | null) => void
  selectedIds: string[]
  onToggleSelected: (bookingId: string) => void
  onToggleAll: (checked: boolean) => void
}) {
  const isPhone = useMediaQuery('(max-width: 639px)')
  const [openId, setOpenId] = useState<string | null>(null)
  const [options, setOptions] = useState<Record<string, { paidSen: number | null; limitSen: number }>>({})
  useEffect(() => {
    // The deposit line is a quiet extra: a failed read leaves the row as it was.
    try {
      void fetchFlowOptions()
        .then((answer) => setOptions(answer.options))
        .catch(() => undefined)
    } catch {
      /* no deposit line */
    }
  }, [])
  const selectedCount = rows.filter(({ booking }) => selectedIds.includes(booking.id)).length
  const toggleRow = (bookingId: string) => {
    const next = openId === bookingId ? null : bookingId
    setOpenId(next)
    onInspect?.(next)
  }

  return (
    <Table
      aria-label="Bookings"
      className="w-full table-fixed text-[15px] text-v2-text [&_td]:px-2 [&_td]:py-3 [&_th]:px-2 [&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-4"
    >
      <colgroup>
        <col style={{ width: 44 }} />
        <col style={{ width: isPhone ? 140 : 112 }} />
        {!isPhone && <col style={{ minWidth: 140 }} />}
        <col style={{ width: 140 }} />
        <col style={{ width: 150 }} />
        {!isPhone && <col style={{ width: 150 }} />}
        {!isPhone && <col style={{ width: 90 }} />}
        <col style={{ width: 40 }} />
      </colgroup>
      <thead className="text-left text-[12px] text-v2-text-muted [&_th]:h-10 [&_th]:bg-v2-surface-muted [&_th]:font-medium">
        <tr>
          <th scope="col" className="rounded-l-v2-sm">
            <Checkbox
              className={CHECKBOX}
              aria-label="Select All Bookings"
              checked={selectedCount === rows.length ? true : selectedCount > 0 ? 'indeterminate' : false}
              onCheckedChange={(checked) => onToggleAll(checked === true)}
            />
          </th>
          <th scope="col">Unit</th>
          {!isPhone && <th scope="col">Buyer</th>}
          <th scope="col">Stage</th>
          <th scope="col">Waiting On</th>
          {!isPhone && <th scope="col">Bank</th>}
          {!isPhone && <th scope="col">Last Moved</th>}
          <th scope="col" className="rounded-r-v2-sm">
            <span className="sr-only">Details</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const { booking, summary } = row
          const selected = selectedIds.includes(booking.id)
          const open = openId === booking.id
          const holder = ballInCourt(summary).holder
          const holderLabel = holder ? BALL_HOLDER_LABELS[holder] : null
          const panelId = `booking-details-${booking.id}`
          return (
            <Fragment key={booking.id}>
              <tr
                data-open={open || undefined}
                className={cn(
                  'cursor-pointer border-b border-v2-hairline last:border-b-0',
                  summary.risk.level === 'high' && 'bg-v2-high-risk-row',
                  selected
                    ? summary.risk.level === 'high'
                      ? 'shadow-[inset_2px_0_var(--v2-data-lavender)]'
                      : 'bg-v2-tint-lavender shadow-[inset_2px_0_var(--v2-data-lavender)]'
                    : 'hover:bg-v2-hover'
                )}
                onClick={() => toggleRow(booking.id)}
              >
                <td onClick={(event) => event.stopPropagation()}>
                  <Checkbox
                    className={CHECKBOX}
                    aria-label={`Select ${booking.id}`}
                    checked={selected}
                    onCheckedChange={() => onToggleSelected(booking.id)}
                  />
                </td>
                <td className="font-v2-mono align-top">
                  <span className="block text-[13px] font-medium leading-[18px]">{booking.unit}</span>
                  <span className="block text-[12px] leading-4 text-v2-text-muted">{booking.id}</span>
                  {isPhone && <span className="mt-1 block font-v2-sans text-[13px]">{booking.buyer.name}</span>}
                  {/* On a phone the row's tint is not enough: the pill says why it is stuck, as before #654. */}
                  {isPhone && <StuckAlarm summary={summary} compact className="mt-1 font-v2-sans" />}
                </td>
                {!isPhone && <td className="align-top">{booking.buyer.name}</td>}
                <td className="align-top">
                  <StatusPill tone={STAGE_TONES[summary.stage]}>{STAGE_LABELS[summary.stage]}</StatusPill>
                </td>
                <td className="align-top text-[13px] text-v2-text-secondary">
                  {holderLabel ? holderLabel : 'None'}
                  {options[booking.id] && (
                    <span className="mt-1 block text-[12px] leading-4 text-v2-text-muted">
                      {options[booking.id]!.paidSen === null
                        ? 'Deposit Amount Needed'
                        : `Deposit ${formatSen(options[booking.id]!.paidSen!)} of ${formatSen(options[booking.id]!.limitSen)}`}
                    </span>
                  )}
                </td>
                {!isPhone && <td className="align-top text-[13px]">{banksOf(summary)}</td>}
                {!isPhone && (
                  <td className="align-top text-[13px] text-v2-text-secondary tabular-nums">
                    {formatDays(summary.daysSinceEvidence)}
                  </td>
                )}
                <td className="align-top">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={panelId}
                    aria-label={`Details for ${booking.buyer.name}`}
                    className="flex size-8 items-center justify-center rounded-v2-xs focus-visible:ring-2 focus-visible:ring-v2-focus"
                    onClick={(event) => {
                      event.stopPropagation()
                      toggleRow(booking.id)
                    }}
                  >
                    {open ? (
                      <ChevronDown aria-hidden="true" className="size-4" />
                    ) : (
                      <ChevronRight aria-hidden="true" className="size-4" />
                    )}
                  </button>
                </td>
              </tr>
              {open && (
                <tr className="border-b border-v2-hairline bg-v2-surface-muted">
                  <td colSpan={isPhone ? 5 : 8} className="px-4">
                    <BookingRowDetails row={row} id={panelId} />
                  </td>
                </tr>
              )}
            </Fragment>
          )
        })}
      </tbody>
    </Table>
  )
}
