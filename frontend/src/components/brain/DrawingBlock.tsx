/** Shared frame and drawn-from-record blocks inside a streamed Mortar AI answer. */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { JourneyStep } from '@mortar/core'
import { PapersStatusBar } from '@/components/case-v2/PapersStatusBar'
import { paperItems } from '@/components/case-v2/UsualPapersCard'
import { BarTrack, ChartBlock, VerticalBars } from '@/components/forecast/ReportCharts'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { StatusPill } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import type {
  AnalysisBlock as AnalysisBlockData,
  BookingProgressBlock as BookingProgressBlockData,
  ForecastChartBlock as ForecastChartBlockData
} from '@/lib/api'

const AS_OF_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kuala_Lumpur'
})

function formatDrawnAt(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `As Of ${AS_OF_FORMAT.format(date).replace(/\bam\b|\bpm\b/gi, (m) => m.toLowerCase())}`
}

export function BlockFrame({
  kind,
  label,
  tour,
  children
}: {
  kind: string
  label: string
  tour?: string
  children: ReactNode
}) {
  return (
    <div
      data-block={kind}
      data-tour={tour}
      role="region"
      aria-label={label}
      className="flex flex-col gap-3 rounded-v2-lg border border-v2-hairline bg-v2-surface px-5 py-[18px] text-v2-text"
    >
      {children}
    </div>
  )
}

export function BlockFooter({
  drawnAt,
  to,
  linkLabel,
  onNavigate
}: {
  /** Left out by a drawing that always shows the present state. */
  drawnAt?: string
  /** Left out by a drawing with no page of its own. */
  to?: string
  linkLabel?: string
  onNavigate?: () => void
}) {
  const stamp = drawnAt && formatDrawnAt(drawnAt)
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-v2-hairline pt-2.5 text-[12px] leading-4 text-v2-text-muted">
      <span className="tabular-nums">{stamp}</span>
      {to && (
        <Link
          to={to}
          onClick={onNavigate}
          className="font-medium text-v2-link underline-offset-4 outline-hidden hover:underline focus-visible:rounded-v2-xs focus-visible:ring-2 focus-visible:ring-v2-focus"
        >
          {linkLabel}
        </Link>
      )}
    </div>
  )
}

export const STEP_STATE = { done: 'Done', current: 'In Progress', to_come: 'To Come' } as const
const STEP_BAR = { done: 'bg-v2-inverse', current: 'bg-v2-data-coral', to_come: 'bg-v2-surface-muted' } as const

/**
 * The booking page's Stage Tracker, drawn once and without its buttons. Five labels do not fit a phone, so there
 * only the stage in progress is named, or the last one reached.
 */
function Steps({ steps }: { steps: JourneyStep[] }) {
  const named = steps.find((s) => s.state === 'current') ?? [...steps].reverse().find((s) => s.state === 'done')
  return (
    <div className="@container">
      <ol aria-label="Booking Journey" className="grid grid-cols-5 gap-1.5 @md:gap-2">
        {steps.map(({ label, state }) => (
          <li key={label} aria-current={state === 'current' ? 'step' : undefined} className="min-w-0">
            <span aria-hidden="true" className={cn('block h-1.5 rounded-full', STEP_BAR[state])} />
            <span
              className={cn(
                'sr-only text-[12px] leading-[14px] @md:not-sr-only @md:mt-1.5 @md:block',
                state === 'to_come' ? 'text-v2-text-muted' : 'text-v2-text'
              )}
            >
              {label}
              <span className="sr-only">: {STEP_STATE[state]}</span>
            </span>
          </li>
        ))}
      </ol>
      {named && (
        <p aria-hidden="true" className="mt-1.5 text-[12px] leading-[14px] text-v2-text @md:hidden">
          {named.label}
        </p>
      )}
    </div>
  )
}

export function BookingProgressBlock({
  block,
  onNavigate
}: {
  block: BookingProgressBlockData
  onNavigate?: () => void
}) {
  return (
    <BlockFrame kind="booking_progress" label={`Progress For ${block.bookingId}`}>
      {block.closed && (
        <StatusPill tone="danger" className="self-start">
          {block.closed === 'cancelled' ? 'Cancelled' : 'Lapsed'}
        </StatusPill>
      )}
      <Steps steps={block.steps} />
      {block.papers.length > 0 && <PapersStatusBar title="Usual Papers" papers={paperItems(block.papers)} embedded />}
      <BlockFooter
        drawnAt={block.drawnAt}
        to={`/bookings/${encodeURIComponent(block.bookingId)}`}
        linkLabel="Open Booking"
        onNavigate={onNavigate}
      />
    </BlockFrame>
  )
}

export function ForecastChartBlock({ block, onNavigate }: { block: ForecastChartBlockData; onNavigate?: () => void }) {
  return (
    <BlockFrame kind="forecast_chart" label={block.supported ? 'Forecast Chart' : 'Forecast Note'}>
      {block.supported ? (
        <>
          <dl className="grid grid-cols-1 gap-3 min-[320px]:grid-cols-2">
            <div className="flex flex-col-reverse gap-0.5">
              <dt className="text-[12px] leading-4 text-v2-text-muted">Expected SPAs By Day 30</dt>
              <dd className="text-[24px] leading-7 font-normal tracking-[-0.03em] text-v2-text tabular-nums">
                {block.expectedSignings}
              </dd>
            </div>
            <div className="flex flex-col-reverse gap-0.5">
              <dt className="text-[12px] leading-4 text-v2-text-muted">Likely Range</dt>
              <dd className="text-[24px] leading-7 font-normal tracking-[-0.03em] text-v2-text tabular-nums">
                {`${block.rangeLow} \u2013 ${block.rangeHigh}`}
              </dd>
            </div>
          </dl>
          <VerticalBars
            title="By Day-30 Deadline Week"
            label="Expected SPAs grouped by the week of each booking's day-30 deadline"
            rows={block.weekly}
            compact
          />
        </>
      ) : (
        <p role="status" className="text-[13px] leading-[18px] text-v2-text-muted">
          The signing estimate needs more resolved booking history.
        </p>
      )}
      <BlockFooter drawnAt={block.drawnAt} to="/forecast" linkLabel="Open Forecast" onNavigate={onNavigate} />
    </BlockFrame>
  )
}

const ANALYSES = {
  nearby_projects: { label: 'Nearby Projects', to: '/forecast' },
  second_bank: { label: 'Second Bank After A Rejection', to: '/forecast?report=lost' },
  nearby_bumiputera: { label: 'Nearby Bumiputera Units', to: '/forecast' },
  nearby_unit_types: { label: 'Nearby Unit Types', to: '/forecast' },
  loans_by_bank: { label: 'Loans By Bank', to: '/bookings' }
} as const
/** The table's first column and the bars' labels share one width, so the names read down one line. */
const NAMES = 'w-[38%]'

/** The takeaway, the table, the bars, then what they are based on. Our own project is in coral on its warm row. */
export function AnalysisBlock({ block, onNavigate }: { block: AnalysisBlockData; onNavigate?: () => void }) {
  const { takeaway, table, bars, basis } = block
  const { label, to } = ANALYSES[block.name]
  return (
    <BlockFrame kind="analysis" label={label}>
      <p className="text-[15px] leading-[22px] tracking-[-0.01em] text-pretty sm:text-[17px] sm:leading-6">
        {takeaway}
      </p>
      {table.rows.length > 0 && (
        <div className="-mx-1.5">
          <Table aria-label={label} className="text-[13px] sm:table-fixed sm:text-[14px]">
            <TableHeader>
              <TableRow className="in-[thead]:border-b in-[thead]:bg-transparent in-[thead]:hover:bg-transparent">
                {table.columns.map((column, i) => (
                  <TableHead
                    key={column}
                    scope="col"
                    className={cn(
                      'px-1.5 leading-4 tracking-normal text-balance normal-case whitespace-normal',
                      i === 0 ? NAMES : 'text-right'
                    )}
                  >
                    {column}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {table.rows.map(({ name, note, bookingId, values, ours }) => (
                <TableRow key={bookingId ?? name} className={cn(ours && 'bg-v2-tint-warm')}>
                  <TableHead
                    scope="row"
                    className="px-1.5 py-1.5 text-[length:inherit] leading-5 whitespace-normal text-v2-text"
                  >
                    {bookingId ? (
                      <Link
                        to={`/bookings/${encodeURIComponent(bookingId)}`}
                        onClick={onNavigate}
                        className="font-v2-mono underline-offset-4 outline-hidden hover:underline focus-visible:rounded-v2-xs focus-visible:ring-2 focus-visible:ring-v2-focus"
                      >
                        {name}
                      </Link>
                    ) : (
                      <span className="[overflow-wrap:anywhere]">{name}</span>
                    )}
                    {(note ?? bookingId) && (
                      <span className="block text-[12px] leading-4 font-normal text-v2-text-secondary">
                        {note ?? bookingId}
                      </span>
                    )}
                  </TableHead>
                  {values.map((value, i) => (
                    <TableCell
                      key={i}
                      className="px-1.5 text-right text-[length:inherit] leading-5 tabular-nums last:rounded-r-v2-sm"
                    >
                      {value}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {bars.rows.length > 0 && (
        <ChartBlock title={bars.title}>
          <ul data-tour="analysis-bars" className="space-y-2">
            {bars.rows.map(({ label, value, display, ours }) => (
              <li key={label} className="flex items-center gap-2 text-[13px] leading-[18px]">
                <span className={cn(NAMES, 'shrink-0 [overflow-wrap:anywhere]')}>{label}</span>
                <span className="min-w-0 flex-1">
                  {value === null ? null : (
                    <BarTrack share={bars.of ? value / bars.of : 0} fill={ours ? 'ours' : 'foreground'} />
                  )}
                </span>
                <span className="min-w-10 shrink-0 text-right tabular-nums">{display}</span>
              </li>
            ))}
          </ul>
        </ChartBlock>
      )}
      <p className="text-[13px] leading-[18px] text-v2-text-secondary">{basis}</p>
      <BlockFooter
        drawnAt={block.drawnAt}
        to={to}
        linkLabel={to === '/bookings' ? 'Open Bookings' : 'Open Forecast'}
        onNavigate={onNavigate}
      />
    </BlockFrame>
  )
}
