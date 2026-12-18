import {
  ballInCourt,
  type Booking,
  type BuyerSignals,
  type CaseSummary,
  type EventKind,
  type Stage,
  type Task
} from '@mortar/core'
import { RISK_LABELS } from '@/components/case/RiskChip'
import { STAGE_LABELS } from '@/components/case/StagePill'
import { BALL_HOLDER_LABELS } from '@/components/case/ball'
import { formatDays, formatDaysLong, formatRm } from '@/components/case/format'
import { StatusPill, type V2Tone } from '@/components/v2/Card'
import { StuckAlarm } from '@/components/bookings/StuckAlarm'
import { type SortState } from '@/components/ui/SortHeader'
import { Table } from '@/components/ui/table'
import { Checkbox } from '@/components/ui/checkbox'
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

const RISK_TONES = { low: 'positive', medium: 'warning', high: 'danger' } as const

const CHECKBOX =
  'size-[18px] rounded-v2-xs border-v2-strong bg-v2-surface data-[state=checked]:border-v2-primary data-[state=checked]:bg-v2-primary data-[state=checked]:text-v2-on-primary data-[state=indeterminate]:border-v2-primary data-[state=indeterminate]:bg-v2-primary data-[state=indeterminate]:text-v2-on-primary'

export function BookingsTable({
  rows,
  sort,
  onInspect,
  selectedIds,
  onToggleSelected,
  onToggleAll
}: {
  rows: BookingRow[]
  sort: Sort
  onInspect: (bookingId: string) => void
  selectedIds: string[]
  onToggleSelected: (bookingId: string) => void
  onToggleAll: (checked: boolean) => void
}) {
  const isPhone = useMediaQuery('(max-width: 639px)')
  const selectedCount = rows.filter(({ booking }) => selectedIds.includes(booking.id)).length
  const sortDirection = (key: SortKey) =>
    sort?.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined

  return (
    <Table
      aria-label="Bookings"
      className={cn(
        'w-full table-fixed text-[15px] text-v2-text [&_td]:px-2 [&_td]:py-3 [&_th]:px-2 [&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-4',
        isPhone ? 'min-w-[860px]' : 'min-w-[1056px]'
      )}
    >
      <colgroup>
        {/* Fixed widths sum to 916 px (720 px on phones without Alarm); Buyer takes at least 140 px. */}
        <col style={{ width: 44 }} />
        <col style={{ width: 112 }} />
        <col style={{ minWidth: 140 }} />
        <col style={{ width: 56 }} />
        <col style={{ width: 140 }} />
        <col style={{ width: 132 }} />
        {!isPhone && <col style={{ width: 196 }} />}
        <col style={{ width: 120 }} />
        <col style={{ width: 116 }} />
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
          <th scope="col" className="min-w-[140px]">
            Buyer
          </th>
          <th scope="col" aria-sort={sortDirection('age')}>
            Age
          </th>
          <th scope="col">Stage</th>
          <th scope="col">Waiting On</th>
          {!isPhone && <th scope="col">Alarm</th>}
          <th scope="col" aria-sort={sortDirection('risk')}>
            Risk
          </th>
          <th scope="col" aria-sort={sortDirection('value')} className="rounded-r-v2-sm text-right">
            Value
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ booking, summary }) => {
          const { holder, stalled } = ballInCourt(summary)
          const label = holder && BALL_HOLDER_LABELS[holder]
          const selected = selectedIds.includes(booking.id)
          return (
            <tr
              key={booking.id}
              aria-label={`Open Booking ${booking.id}`}
              className={cn(
                'cursor-pointer border-b border-v2-hairline last:border-b-0',
                summary.risk.level === 'high' && 'bg-v2-high-risk-row',
                selected
                  ? summary.risk.level === 'high'
                    ? 'shadow-[inset_2px_0_var(--v2-data-lavender)]'
                    : 'bg-v2-tint-lavender shadow-[inset_2px_0_var(--v2-data-lavender)]'
                  : 'hover:bg-v2-hover'
              )}
              onClick={() => onInspect(booking.id)}
            >
              <td onClick={(event) => event.stopPropagation()}>
                <Checkbox
                  className={CHECKBOX}
                  aria-label={`Select ${booking.id}`}
                  checked={selected}
                  onCheckedChange={() => onToggleSelected(booking.id)}
                />
              </td>
              <td className="font-v2-mono">
                <span className="block text-[13px] font-medium leading-[18px]">{booking.unit}</span>
                <span className="block text-[12px] leading-4 text-v2-text-muted">{booking.id}</span>
                {isPhone && <StuckAlarm summary={summary} compact className="mt-1 font-v2-sans" />}
              </td>
              <td className="min-w-[140px] truncate">{booking.buyer.name}</td>
              <td className="text-v2-text-secondary tabular-nums">{formatDays(summary.bookingAgeDays)}</td>
              <td>
                <StatusPill tone={STAGE_TONES[summary.stage]}>{STAGE_LABELS[summary.stage]}</StatusPill>
              </td>
              <td>
                <button
                  type="button"
                  aria-label={
                    label
                      ? `Quick View ${booking.unit}: Waiting On ${label}${stalled ? `, No Update For ${formatDaysLong(summary.daysSinceEvidence)}` : ''}`
                      : `Open Booking ${booking.id}`
                  }
                  className="rounded-v2-xs text-[13px] text-v2-text-secondary tabular-nums focus-visible:ring-2 focus-visible:ring-v2-focus"
                  onClick={(event) => {
                    event.stopPropagation()
                    onInspect(booking.id)
                  }}
                >
                  {label ? `${label} · ${formatDays(summary.daysSinceEvidence)}` : 'None'}
                </button>
              </td>
              {!isPhone && (
                <td>
                  <StuckAlarm summary={summary} />
                </td>
              )}
              <td>
                <StatusPill tone={RISK_TONES[summary.risk.level]}>{RISK_LABELS[summary.risk.level]}</StatusPill>
              </td>
              <td className="text-right whitespace-nowrap tabular-nums">{formatRm(booking.priceRm)}</td>
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}
