/**
 * The SPA execution queue: every case sitting between loan approval and a
 * signed SPA, paged at 15 rows with row selection. Rows navigate to the case
 * page, and each row keeps one action line so rows stay 44px high: a
 * secondary action (on appointment-set rows) lives in the row's More Actions
 * menu.
 *
 * Every header sorts: a first click in the column's natural direction (names
 * A to Z, waits and values largest first, unset appointments first), a second
 * flips it, a third returns to the incoming queue order; sorting returns to
 * page one. Columns have fixed widths and the two long headers wrap, so a
 * header never runs into its neighbour at either desktop width.
 *
 * The appointment cell carries the date alone: the column header already says
 * SPA Appointment, so the cell never repeats it.
 *
 * Days Since Loan Approved is the column the desk is really reading, so it
 * carries the only emphasis in the row: past the stall threshold it turns
 * danger-coloured. In the set-but-unsigned queue, an appointment whose date
 * has passed says so in the danger tone, because that is the case to chase.
 * Everything else stays plain text, per DESIGN.md Screen Density: a pill on
 * every row would discriminate between nothing.
 */

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MoreHorizontal } from 'lucide-react'
import { formatDate, formatRm } from '@/components/case'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu'
import { Pagination, usePagination } from '@/components/ui/Pagination'
import { SortHeader, nextSort, type SortState } from '@/components/ui/SortHeader'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import {
  RecordLegalUpdateDialog,
  LEGAL_UPDATES,
  type LegalUpdateKind
} from '@/components/legal/RecordLegalUpdateDialog'
import { LEGAL_FIRST_DIR, isLegalStall, sortLegalRows, type LegalRow, type LegalSortKey } from './legal'

/**
 * Column widths in px, cell padding included; Buyer takes what is left. The two
 * long headers wrap onto two lines rather than widening the table, which is what
 * used to run "Days Since Loan Approved" into "SPA Appointment" at 1440 px.
 *
 * Select holds the 40px checkbox column. Booking and unit hold 80px each.
 * Firm, action and appointment are sized to their widest real content plus
 * 24px of cell padding: `Kuan & Teh Advocates` and `Wong Rahman Chambers` are
 * 172px of 14px text (196px), `Record Appointment` needs 152px inside a padded
 * button (204px fits it, and on rows with a second action the leading label is
 * at most `Record Signing` beside the 32px More Actions trigger), and `value`
 * (108px) fits `RM 778,000`.
 */
const WIDTHS = {
  select: 40,
  booking: 80,
  unit: 80,
  firm: 196,
  days: 116,
  appointment: 148,
  action: 204,
  value: 108
} as const

/** Every fixed column except Buyer, whose width is whatever is left over. */
const FIXED_WIDTH = Object.values(WIDTHS).reduce((total, width) => total + width, 0)

/** The narrowest the table may be: every fixed column plus a Buyer worth reading (fits inside 1150px at 1280px). */
const MIN_BUYER_WIDTH = 176
const TABLE_MIN_WIDTH = FIXED_WIDTH + MIN_BUYER_WIDTH

/** The appointment's date as written in its note, `null` when none is set. */
function appointmentDate(note: string | null): string | null {
  return /\d{4}-\d{2}-\d{2}/.exec(note ?? '')?.[0] ?? null
}

const SIGN = { kind: 'spa_signed', reschedule: false, label: LEGAL_UPDATES.spa_signed.label } as const
const RESCHEDULE = { kind: 'spa_appointment_set', reschedule: true, label: 'Reschedule' } as const

const COLUMNS: { key: LegalSortKey | 'action'; label: string; className?: string }[] = [
  { key: 'booking', label: 'Booking' },
  { key: 'unit', label: 'Unit' },
  { key: 'buyer', label: 'Buyer' },
  { key: 'firm', label: 'Firm' },
  { key: 'days', label: 'Days Since Loan Approved', className: 'text-right' },
  { key: 'appointment', label: 'SPA Appointment' },
  { key: 'action', label: 'Record' },
  { key: 'value', label: 'Value', className: 'text-right' }
]

export function LegalQueueTable({
  rows,
  kind,
  referenceDate,
  reportedBy,
  onRecorded,
  selectedIds,
  onToggleSelected,
  onToggleAll
}: {
  rows: LegalRow[]
  /** Which queue this is, and with it the update each row offers. */
  kind: LegalUpdateKind
  /** The desks' today: the default and latest day an update can carry. */
  referenceDate: string
  /** The staff name the update is recorded under. */
  reportedBy: string
  /** Re-reads the snapshot once an update is saved. */
  onRecorded: () => Promise<void>
  selectedIds: string[]
  onToggleSelected: (bookingId: string) => void
  onToggleAll: (bookingIds: string[], checked: boolean) => void
}) {
  const navigate = useNavigate()
  const [sort, setSort] = useState<SortState<LegalSortKey>>(null)
  const sorted = useMemo(() => sortLegalRows(rows, sort), [rows, sort])
  const { pageRows, pagination } = usePagination(sorted)
  const [recording, setRecording] = useState<{ row: LegalRow; kind: LegalUpdateKind; reschedule: boolean } | null>(null)

  return (
    <>
      <TooltipProvider delayDuration={300}>
        <Table className="table-fixed [&_td]:px-3 [&_th]:px-3" style={{ minWidth: TABLE_MIN_WIDTH }}>
          <colgroup>
            <col style={{ width: WIDTHS.select }} />
            <col style={{ width: WIDTHS.booking }} />
            <col style={{ width: WIDTHS.unit }} />
            <col />
            <col style={{ width: WIDTHS.firm }} />
            <col style={{ width: WIDTHS.days }} />
            <col style={{ width: WIDTHS.appointment }} />
            <col style={{ width: WIDTHS.action }} />
            <col style={{ width: WIDTHS.value }} />
          </colgroup>
          <TableHeader>
            <TableRow>
              <TableHead>
                <Checkbox
                  aria-label="Select all bookings"
                  checked={pageRows.length > 0 && pageRows.every(({ booking }) => selectedIds.includes(booking.id))}
                  onCheckedChange={(checked) =>
                    onToggleAll(
                      pageRows.map(({ booking }) => booking.id),
                      checked === true
                    )
                  }
                />
              </TableHead>
              {COLUMNS.map((column) =>
                column.key === 'action' ? (
                  <TableHead key="action" className="px-3">
                    <span className="sr-only">Record An Update</span>
                  </TableHead>
                ) : (
                  <SortHeader
                    key={column.key}
                    label={column.label}
                    columnKey={column.key}
                    sort={sort}
                    onSort={(key) => {
                      setSort((current) => nextSort(current, key, LEGAL_FIRST_DIR[key]))
                      pagination.onPageChange(1)
                    }}
                    className={cn(
                      column.className,
                      '[&>button]:whitespace-normal [&>button]:text-left [&>button]:leading-[14px]'
                    )}
                  />
                )
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((row) => {
              const { booking, summary, appointmentNote } = row
              const flagged = summary.stallReasons.some(isLegalStall)
              // A set appointment whose date has passed with nothing signed is
              // the row a legal admin works next, so it says so.
              const appointment = appointmentDate(appointmentNote)
              const passed = Boolean(appointment && appointment < referenceDate)
              const primaryAction =
                kind === 'spa_signed'
                  ? passed
                    ? RESCHEDULE
                    : SIGN
                  : { kind, reschedule: false, label: LEGAL_UPDATES[kind].label }
              const secondaryAction = kind === 'spa_signed' ? (passed ? SIGN : RESCHEDULE) : null

              return (
                <TableRow
                  key={booking.id}
                  tabIndex={0}
                  aria-label={`Open Booking ${booking.id}`}
                  data-state={selectedIds.includes(booking.id) ? 'selected' : undefined}
                  className="cursor-pointer"
                  onClick={() => navigate(`/bookings/${booking.id}`)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      navigate(`/bookings/${booking.id}`)
                    }
                  }}
                >
                  <TableCell
                    className="py-1"
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    <Checkbox
                      aria-label={`Select ${booking.id}`}
                      checked={selectedIds.includes(booking.id)}
                      onCheckedChange={() => onToggleSelected(booking.id)}
                    />
                  </TableCell>
                  <TableCell className="font-medium">{booking.id}</TableCell>
                  <TableCell className="whitespace-nowrap">{booking.unit}</TableCell>
                  <TableCell className="truncate">{booking.buyer.name}</TableCell>
                  <TableCell className="truncate text-muted-foreground">{booking.legalFirm}</TableCell>
                  <TableCell
                    className={cn(
                      'text-right tabular-nums',
                      flagged ? 'font-semibold text-status-danger-fg' : undefined
                    )}
                  >
                    {summary.daysSinceLoIssued ?? '—'}
                  </TableCell>
                  <TableCell className={cn(passed ? 'font-semibold text-status-danger-fg' : 'text-muted-foreground')}>
                    {passed ? `Was On ${formatDate(appointment!)}` : appointment ? formatDate(appointment) : 'Not Set'}
                  </TableCell>
                  <TableCell
                    className="py-1"
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    {/* The row's own action, kept on one line so rows stay 44px high;
                      a secondary action moves into the More Actions menu. */}
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className={secondaryAction ? 'min-w-0 flex-1' : 'w-full'}
                        onClick={(e) => {
                          e.stopPropagation()
                          setRecording({ row, kind: primaryAction.kind, reschedule: primaryAction.reschedule })
                        }}
                      >
                        {primaryAction.label}
                      </Button>
                      {secondaryAction && (
                        <DropdownMenu>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="size-8 shrink-0"
                                  aria-label={`More Actions For ${booking.id}`}
                                  onClick={(e) => e.stopPropagation()}
                                  onKeyDown={(e) => e.stopPropagation()}
                                >
                                  <MoreHorizontal aria-hidden="true" />
                                </Button>
                              </DropdownMenuTrigger>
                            </TooltipTrigger>
                            <TooltipContent>More Actions</TooltipContent>
                          </Tooltip>
                          <DropdownMenuContent
                            align="end"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <DropdownMenuItem
                              onSelect={() =>
                                setRecording({
                                  row,
                                  kind: secondaryAction.kind,
                                  reschedule: secondaryAction.reschedule
                                })
                              }
                            >
                              {secondaryAction.label}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatRm(booking.priceRm)}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </TooltipProvider>
      <Pagination {...pagination} />

      {recording && (
        <RecordLegalUpdateDialog
          open
          onOpenChange={(next) => {
            if (!next) setRecording(null)
          }}
          booking={recording.row.booking}
          kind={recording.kind}
          reschedule={recording.reschedule}
          summary={recording.row.summary}
          referenceDate={referenceDate}
          reportedBy={reportedBy}
          onRecorded={async () => {
            await onRecorded()
            setRecording(null)
          }}
        />
      )}
    </>
  )
}
