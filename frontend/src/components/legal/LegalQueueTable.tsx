import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import { formatDate, formatRm } from '@/components/case'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Pagination, usePagination } from '@/components/ui/Pagination'
import { nextSort, type SortState } from '@/components/ui/SortHeader'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { CARD, SMALL_GHOST, StatusPill } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { LEGAL_FIRST_DIR, isLegalStall, sortLegalRows, type LegalRow, type LegalSortKey } from './legal'

const COLUMNS = [
  { key: 'unit', label: 'Unit', width: 124 },
  { key: 'buyer', label: 'Buyer' },
  { key: 'firm', label: 'Firm', width: 188, wideWidth: '@min-[1050px]:w-[200px]!' },
  { key: 'days', label: 'Days Waiting', width: 108, numeric: true },
  { key: 'appointment', label: 'SPA Appointment', width: 168, wideWidth: '@min-[1050px]:w-[240px]!' },
  { key: 'value', label: 'Value', width: 112, wideWidth: '@min-[1050px]:w-[122px]!', numeric: true }
] as const satisfies ReadonlyArray<{
  key: LegalSortKey
  label: string
  width?: number
  wideWidth?: string
  numeric?: boolean
}>

const CHECKBOX =
  'size-[18px] rounded-v2-xs border-v2-strong bg-v2-surface align-middle focus-visible:ring-2 focus-visible:ring-v2-focus data-[state=checked]:border-v2-primary data-[state=checked]:bg-v2-primary data-[state=checked]:text-v2-on-primary data-[state=indeterminate]:border-v2-primary data-[state=indeterminate]:bg-v2-primary data-[state=indeterminate]:text-v2-on-primary'

export function legalAppointmentDate(row: LegalRow): string {
  return /\d{4}-\d{2}-\d{2}/.exec(row.appointmentNote ?? '')?.[0] ?? ''
}

function SortButton({
  label,
  direction,
  onClick,
  className
}: {
  label: string
  direction?: 'asc' | 'desc'
  onClick: () => void
  className?: string
}) {
  const Icon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ChevronsUpDown
  return (
    <Button
      type="button"
      variant="ghost"
      className={cn(
        SMALL_GHOST,
        'group/sort gap-0.5 px-0 text-v2-text-muted hover:bg-transparent [&_svg]:size-3',
        direction && 'text-v2-text',
        className
      )}
      onClick={onClick}
    >
      {label}
      <Icon
        aria-hidden="true"
        className={cn(!direction && 'opacity-0 group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100')}
      />
    </Button>
  )
}

export function LegalQueueTable({
  rows,
  referenceDate,
  selectedIds,
  onToggleSelected,
  onToggleAll
}: {
  rows: LegalRow[]
  referenceDate: string
  selectedIds: string[]
  onToggleSelected: (bookingId: string) => void
  onToggleAll: (bookingIds: string[], checked: boolean) => void
}) {
  const [sort, setSort] = useState<SortState<LegalSortKey>>(null)
  const sorted = useMemo(() => sortLegalRows(rows, sort), [rows, sort])
  const { pageRows, pagination } = usePagination(sorted)
  const pageIds = pageRows.map(({ booking }) => booking.id)
  const pageSelected = pageIds.filter((id) => selectedIds.includes(id)).length

  const sortBy = (key: LegalSortKey) => {
    setSort((current) => nextSort(current, key, LEGAL_FIRST_DIR[key]))
    pagination.onPageChange(1)
  }

  return (
    <div className={cn(CARD, 'min-w-0 p-4 sm:p-6')}>
      <TooltipProvider delayDuration={300}>
        <Table
          style={{ minWidth: 870 }}
          className="table-fixed text-[15px] leading-[22px] [&_td]:px-2 [&_td]:py-[3px] [&_th]:px-2"
        >
          <colgroup>
            <col style={{ width: 56 }} />
            {COLUMNS.map((column) => (
              <col
                key={column.key}
                style={'width' in column ? { width: column.width } : undefined}
                className={'wideWidth' in column ? column.wideWidth : undefined}
              />
            ))}
          </colgroup>
          <TableHeader className="bg-transparent [&_tr]:border-0">
            <TableRow className="h-10 bg-v2-surface-muted hover:bg-v2-surface-muted">
              <TableHead className="rounded-l-v2-sm !pl-4">
                <Checkbox
                  className={CHECKBOX}
                  aria-label="Select all bookings"
                  checked={pageSelected > 0 && (pageSelected === pageIds.length || 'indeterminate')}
                  onCheckedChange={(checked) => onToggleAll(pageIds, checked === true)}
                />
              </TableHead>
              {COLUMNS.map((column) => {
                const { key, label } = column
                const bookingSort = key === 'unit' && sort?.key === 'booking'
                const direction = sort?.key === key ? sort.dir : undefined
                const activeDirection = bookingSort ? sort.dir : direction
                return (
                  <TableHead
                    key={key}
                    className={cn(
                      'group/header normal-case tracking-normal',
                      'numeric' in column && 'text-right',
                      key === 'value' && 'rounded-r-v2-sm !pr-3'
                    )}
                    aria-sort={
                      activeDirection === 'asc' ? 'ascending' : activeDirection === 'desc' ? 'descending' : 'none'
                    }
                  >
                    <SortButton
                      label={label}
                      direction={direction}
                      onClick={() => sortBy(key)}
                      className={'numeric' in column ? 'flex-row-reverse' : undefined}
                    />
                    {key === 'unit' && (
                      <SortButton
                        label="Booking"
                        direction={bookingSort ? sort.dir : undefined}
                        onClick={() => sortBy('booking')}
                        className={cn(
                          'ml-1',
                          !bookingSort &&
                            'opacity-0 group-hover/header:opacity-100 group-focus-within/header:opacity-100'
                        )}
                      />
                    )}
                  </TableHead>
                )
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((row) => {
              const { booking, summary } = row
              const flagged = summary.stallReasons.some(isLegalStall)
              const appointment = legalAppointmentDate(row)
              const passed = Boolean(appointment && appointment < referenceDate)
              const daysWaiting = summary.daysSinceLoIssued === null ? null : `${summary.daysSinceLoIssued} d`
              const link = (
                <Link
                  to={`/bookings/${booking.id}`}
                  aria-label={`Open Booking ${booking.id}`}
                  className="block rounded-v2-xs outline-none before:absolute before:inset-0 before:content-[''] focus-visible:ring-2 focus-visible:ring-v2-focus"
                  onKeyDown={(event) => {
                    if (event.key === ' ') {
                      event.preventDefault()
                      event.currentTarget.click()
                    }
                  }}
                >
                  <span className="block text-[13px] font-medium leading-[18px]">{booking.unit}</span>
                  <span className="block text-[12px] leading-4 text-v2-text-muted">{booking.id}</span>
                </Link>
              )

              return (
                <TableRow
                  key={booking.id}
                  aria-label={`Open Booking ${booking.id}`}
                  data-state={selectedIds.includes(booking.id) ? 'selected' : undefined}
                  className="relative h-[50px] border-v2-hairline hover:bg-v2-hover data-[state=selected]:bg-v2-tint-lavender data-[state=selected]:shadow-none"
                >
                  <TableCell className="!pl-4">
                    <Checkbox
                      className={cn(CHECKBOX, 'relative z-10')}
                      data-row-id={booking.id}
                      aria-label={`Select ${booking.id}`}
                      checked={selectedIds.includes(booking.id)}
                      onCheckedChange={() => onToggleSelected(booking.id)}
                    />
                  </TableCell>
                  <TableCell className="font-v2-mono">
                    {passed && daysWaiting ? (
                      <Tooltip>
                        <TooltipTrigger asChild>{link}</TooltipTrigger>
                        <TooltipContent>{daysWaiting} Since Loan Approval</TooltipContent>
                      </Tooltip>
                    ) : (
                      link
                    )}
                  </TableCell>
                  <TableCell className="whitespace-normal">{booking.buyer.name}</TableCell>
                  <TableCell className="whitespace-normal text-v2-text-secondary">{booking.legalFirm}</TableCell>
                  <TableCell
                    className={cn(
                      'text-right tabular-nums text-v2-text-secondary',
                      flagged && 'font-medium text-v2-danger-fg'
                    )}
                  >
                    {!passed && daysWaiting}
                  </TableCell>
                  <TableCell className="text-v2-text-secondary">
                    {passed ? (
                      <StatusPill tone="danger">Was On {formatDate(appointment)}</StatusPill>
                    ) : appointment ? (
                      formatDate(appointment)
                    ) : (
                      'Not Set'
                    )}
                  </TableCell>
                  <TableCell className="!pr-3 text-right tabular-nums">{formatRm(booking.priceRm)}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </TooltipProvider>
      <Pagination
        {...pagination}
        className="mt-2 border-v2-hairline [&>p]:text-v2-text-muted [&_button]:rounded-full [&_button]:border-v2-strong [&_button]:bg-v2-surface [&_button]:text-v2-text"
      />
    </div>
  )
}
