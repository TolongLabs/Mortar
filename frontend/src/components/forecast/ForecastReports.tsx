import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { Dataset, ForecastInsights } from '@mortar/core'
import { cohortResult } from '@mortar/core'
import { DateField } from '@/components/bookings/DateField'
import {
  BALL_HOLDER_LABELS,
  STAGE_LABELS,
  formatDate,
  formatDays,
  formatDaysLong,
  formatPercent,
  formatRm,
  formatRmCompact
} from '@/components/case'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { OutlookReport } from './OutlookReport'
import { BookingReference, REPORT_CARD, ReportPane } from './ReportPane'
import { StageRatesCard } from './StageRatesCard'
import {
  ASSIGNED_REACH_NOTE,
  REPORT_IDS,
  defaultCohortDates,
  forecastReport,
  type HistoryReach,
  type ReportId
} from './forecast'

export type { HistoryReach } from './forecast'

const ROW_LIMIT = 8

function useVisibleRows<Row>(rows: Row[]) {
  const [expanded, setExpanded] = useState(false)
  return {
    visibleRows: expanded ? rows : rows.slice(0, ROW_LIMIT),
    control:
      rows.length > ROW_LIMIT ? (
        <div className="flex justify-center pt-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? 'Show Fewer' : `Show All ${rows.length} Bookings`}
          </Button>
        </div>
      ) : null
  }
}

function TableFrame({ children, minWidth = 'min-w-[720px]' }: { children: ReactNode; minWidth?: string }) {
  return <Table className={minWidth}>{children}</Table>
}

function Definition({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 border-b border-border py-2 sm:grid-cols-[minmax(10rem,1fr)_2fr] sm:gap-4">
      <dt className="text-sm font-medium text-foreground">{label}</dt>
      <dd className="min-w-0 text-sm text-muted-foreground">{children}</dd>
    </div>
  )
}

function ApprovedReport({ insights }: { insights: ForecastInsights }) {
  const { visibleRows, control } = useVisibleRows(insights.approved.rows)

  return (
    <div className="min-w-0 space-y-5">
      <p className="text-sm leading-5 text-muted-foreground">
        {insights.approved.count} approved booking{insights.approved.count === 1 ? '' : 's'} awaiting an SPA, with{' '}
        {formatRm(insights.approved.valueRm)} in booked value. {insights.approved.withoutAppointmentCount} have no
        recorded appointment. Loan approval does not verify legal readiness or an LO signature.
      </p>
      {insights.approved.rows.length > 0 ? (
        <>
          <TableFrame>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Unit / Booking</TableHead>
                <TableHead>Waiting Since Approval</TableHead>
                <TableHead>Appointment</TableHead>
                <TableHead>Assigned To</TableHead>
                <TableHead className="text-right">Booking Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleRows.map((row) => (
                <TableRow key={row.bookingId}>
                  <TableCell>
                    <BookingReference bookingId={row.bookingId} unit={row.unit} />
                  </TableCell>
                  <TableCell>{formatDaysLong(row.daysSinceApproval)}</TableCell>
                  <TableCell>
                    {row.appointmentRecorded
                      ? row.appointmentOn
                        ? formatDate(row.appointmentOn)
                        : 'Recorded, Date Missing'
                      : 'Not Recorded'}
                  </TableCell>
                  <TableCell>{row.assigneeName ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRm(row.priceRm)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </TableFrame>
          {control}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">No qualifying open bookings have a recorded loan approval.</p>
      )}
    </div>
  )
}

function WaitingReport({ insights }: { insights: ForecastInsights }) {
  const { visibleRows, control } = useVisibleRows(insights.waiting.rows)

  return (
    <div className="min-w-0 space-y-5">
      <p className="text-sm leading-5 text-muted-foreground">
        The unsigned pipeline has {insights.open.count} bookings, including {insights.open.olderCount} older than the
        estimate’s 30-day window. A confirmed buyer withdrawal is shown as a release review when no closure is recorded;
        it does not indicate active legal readiness.
      </p>
      <p className="text-sm leading-5 text-muted-foreground">
        Ages measure time in the recorded stage, not time with the current bank or person. A later bank submission does
        not reset the clock for the same stage.
      </p>

      <section aria-labelledby="waiting-groups-heading" className="space-y-3">
        <h3 id="waiting-groups-heading" className="text-base font-semibold text-foreground">
          Waiting Groups
        </h3>
        {insights.waiting.groups.length > 0 ? (
          <TableFrame minWidth="min-w-[560px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Waiting On</TableHead>
                <TableHead className="text-right">Bookings</TableHead>
                <TableHead className="text-right">Booked Value</TableHead>
                <TableHead>Oldest Time In Stage</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {insights.waiting.groups.map((group) => (
                <TableRow key={group.holder}>
                  <TableCell>{BALL_HOLDER_LABELS[group.holder]}</TableCell>
                  <TableCell className="text-right tabular-nums">{group.count}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRm(group.valueRm)}</TableCell>
                  <TableCell>
                    {group.oldestDays === null
                      ? 'No recorded progress date'
                      : `${formatDaysLong(group.oldestDays)} in stage`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </TableFrame>
        ) : (
          <p className="text-sm text-muted-foreground">No open bookings are waiting on a recorded holder.</p>
        )}
      </section>

      <section aria-labelledby="waiting-cases-heading" className="space-y-3">
        <h3 id="waiting-cases-heading" className="text-base font-semibold text-foreground">
          Unsigned Bookings
        </h3>
        {insights.waiting.rows.length > 0 ? (
          <>
            <TableFrame>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Unit / Booking</TableHead>
                  <TableHead>Stage And Time</TableHead>
                  <TableHead>Waiting For</TableHead>
                  <TableHead>Assigned To</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRows.map((row) => (
                  <TableRow key={row.bookingId}>
                    <TableCell>
                      <BookingReference bookingId={row.bookingId} unit={row.unit} />
                    </TableCell>
                    <TableCell>
                      {STAGE_LABELS[row.stage]} ·{' '}
                      {row.daysInStage === null
                        ? 'No recorded progress date'
                        : `${formatDaysLong(row.daysInStage)} in stage`}
                    </TableCell>
                    <TableCell>
                      {row.nextMove === 'review_release' ? 'Release Review' : row.waitingFor || '—'}
                    </TableCell>
                    <TableCell>{row.assigneeName ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRm(row.priceRm)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </TableFrame>
            {control}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No open unsigned bookings are waiting.</p>
        )}
      </section>
    </div>
  )
}

/**
 * The cohort result: the bookings made between two dates and where each stands,
 * read as the 30-day verified SPA rate, the one number a pilot reports. Exits
 * stay in the count, and the estimate stays out of it. It opens on the four
 * weeks that ended 30 days ago, the latest intake whose result is final.
 */
function CohortSection({ dataset, asOf, reach }: { dataset: Dataset; asOf: string; reach: HistoryReach }) {
  const [from, setFrom] = useState(() => defaultCohortDates(asOf).from)
  const [to, setTo] = useState(() => defaultCohortDates(asOf).to)
  const result = useMemo(() => cohortResult(dataset, from, to, asOf), [dataset, from, to, asOf])
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

  return (
    <section aria-labelledby="cohort-heading" className="space-y-3">
      <h3 id="cohort-heading" className="text-base font-semibold text-foreground">
        Cohort Result
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cohort-from">Booked From</Label>
          <DateField id="cohort-from" label="Booked From" value={from} onChange={setFrom} max={to} today={asOf} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cohort-to">Booked To</Label>
          <DateField id="cohort-to" label="Booked To" value={to} onChange={setTo} min={from} max={asOf} today={asOf} />
        </div>
      </div>
      {result.enrolled === 0 ? (
        <p className="text-sm text-muted-foreground">No accessible bookings were made between these dates.</p>
      ) : (
        <>
          <p className="text-sm font-medium text-foreground">
            {result.signedByDay30} of {result.enrolled}
            {reach === 'own' ? ' of your bookings' : ''} signed by booking day 30 ({formatPercent(result.rate ?? 0)}).
          </p>
          <dl className="divide-y divide-border">
            <Definition label="Enrolled">
              {plural(result.enrolled, 'booking', 'bookings')} made in these dates.
            </Definition>
            <Definition label="Signed By Day 30">
              {plural(result.signedByDay30, 'confirmed SPA signing', 'confirmed SPA signings')} by booking day 30.
            </Definition>
            <Definition label="Signed Later">
              {plural(result.signedLater, 'booking', 'bookings')} signed after day 30: a later conversion, outside this
              rate.
            </Definition>
            <Definition label="Exited">
              {plural(result.exited, 'cancellation or lapse', 'cancellations and lapses')}, kept in the count.
            </Definition>
            <Definition label="Still Unsigned">
              {plural(result.unsigned, 'booking', 'bookings')}
              {result.maturing > 0 ? `, ${result.maturing} not yet 30 days from booking` : ''}.
            </Definition>
          </dl>
          <p className="text-sm leading-5 text-muted-foreground">
            {result.maturing > 0
              ? 'Some bookings have not reached day 30, so this result is not final. '
              : 'Every booking here has had its full 30 days, so this result is final. '}
            Recorded, confirmed signings as of {formatDate(asOf)}; the booking-day-30 estimate is not part of it.
          </p>
        </>
      )}
    </section>
  )
}

function ConversionReport({
  insights,
  dataset,
  reach
}: {
  insights: ForecastInsights
  dataset: Dataset | null
  reach: HistoryReach
}) {
  const { visibleRows, control } = useVisibleRows(insights.turnaround.rows)
  const bookingMedian = insights.turnaround.bookingToSigning.medianDays
  const approvalMedian = insights.turnaround.approvalToSigning.medianDays

  return (
    <div className="min-w-0 space-y-6">
      {reach === 'assigned' ? (
        <section aria-labelledby="cohort-heading" className="space-y-3">
          <h3 id="cohort-heading" className="text-base font-semibold text-foreground">
            Cohort Result
          </h3>
          <p className="text-sm leading-5 text-muted-foreground">Not shown here. {ASSIGNED_REACH_NOTE}</p>
        </section>
      ) : dataset ? (
        <CohortSection dataset={dataset} asOf={insights.asOf} reach={reach} />
      ) : null}

      <StageRatesCard
        stageRates={insights.forecast.stageRates}
        scope={insights.history.scope}
        asOf={insights.history.asOf}
      />

      <section aria-labelledby="turnaround-heading" className="space-y-3">
        <h3 id="turnaround-heading" className="text-base font-semibold text-foreground">
          Completed Signing Times
        </h3>
        <dl className="divide-y divide-border">
          <Definition label="Median Booking-To-SPA">
            {bookingMedian === null
              ? 'No completed sample.'
              : `${formatDaysLong(bookingMedian)} · ${insights.turnaround.bookingToSigning.sample} signed booking${insights.turnaround.bookingToSigning.sample === 1 ? '' : 's'}.`}
          </Definition>
          <Definition label="Median Approval-To-SPA">
            {approvalMedian === null
              ? 'No completed sample.'
              : `${formatDaysLong(approvalMedian)} · ${insights.turnaround.approvalToSigning.sample} signed booking${insights.turnaround.approvalToSigning.sample === 1 ? '' : 's'}.`}
          </Definition>
        </dl>
        <p className="text-sm leading-5 text-muted-foreground">
          These timings cover accessible confirmed completed cases only. They do not use project-wide aggregate rates or
          the ages of bookings still open.
        </p>
      </section>

      <section aria-labelledby="turnaround-cases-heading" className="space-y-3">
        <h3 id="turnaround-cases-heading" className="text-base font-semibold text-foreground">
          Contributing Signed Bookings
        </h3>
        {insights.turnaround.rows.length > 0 ? (
          <>
            <TableFrame>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Unit / Booking</TableHead>
                  <TableHead>Booked</TableHead>
                  <TableHead>Approved</TableHead>
                  <TableHead>Signed</TableHead>
                  <TableHead>Booking-To-SPA</TableHead>
                  <TableHead>Approval-To-SPA</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRows.map((row) => (
                  <TableRow key={row.bookingId}>
                    <TableCell>
                      <BookingReference bookingId={row.bookingId} unit={row.unit} />
                    </TableCell>
                    <TableCell>{formatDate(row.bookedOn)}</TableCell>
                    <TableCell>{formatDate(row.approvedOn)}</TableCell>
                    <TableCell>{formatDate(row.signedOn)}</TableCell>
                    <TableCell>{formatDaysLong(row.bookingToSigningDays)}</TableCell>
                    <TableCell>{formatDaysLong(row.approvalToSigningDays)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </TableFrame>
            {control}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No accessible confirmed signed bookings have complete dates.</p>
        )}
      </section>
    </div>
  )
}

function LostReport({ insights }: { insights: ForecastInsights }) {
  const exitList = useVisibleRows(insights.exits.rows)
  const retryList = useVisibleRows(insights.secondBank.rows)
  const reviewList = useVisibleRows(insights.secondBank.followUp)

  return (
    <div className="min-w-0 space-y-6">
      <section aria-labelledby="exit-summary-heading" className="space-y-3">
        <h3 id="exit-summary-heading" className="text-base font-semibold text-foreground">
          Recorded Cancellations And Lapses
        </h3>
        <p className="text-sm leading-5 text-muted-foreground">
          {insights.exits.cancelledCount} cancellation{insights.exits.cancelledCount === 1 ? '' : 's'} and{' '}
          {insights.exits.lapsedCount} lapse{insights.exits.lapsedCount === 1 ? '' : 's'};{' '}
          {formatRm(insights.exits.valueRm)} in booked value. This is not recognized revenue lost or permanent stock
          loss.
        </p>
        {insights.exits.rows.length > 0 ? (
          <>
            <dl className="flex flex-wrap gap-x-8 gap-y-3">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Unit-Days Held Off Market
                </dt>{' '}
                <dd className="text-3xl font-semibold tabular-nums text-foreground">
                  {insights.exits.unitDaysHeld}
                </dd>{' '}
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Median Days To Exit
                </dt>{' '}
                <dd className="text-3xl font-semibold tabular-nums text-foreground">
                  {insights.exits.medianDaysToExit ?? '—'}
                </dd>{' '}
              </div>
            </dl>
            <TableFrame>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Confirmed Cause</TableHead>
                  <TableHead>Count</TableHead>
                  <TableHead className="text-right">Booked Value</TableHead>
                  <TableHead className="text-right">Days Held</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {insights.exits.causes.map((cause) => (
                  <TableRow key={cause.cause}>
                    <TableCell>{cause.cause}</TableCell>
                    <TableCell className="tabular-nums">{cause.count}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRm(cause.valueRm)}</TableCell>
                    <TableCell className="text-right tabular-nums">{cause.unitDaysHeld}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </TableFrame>
            <p className="text-sm leading-5 text-muted-foreground">
              Causes use confirmed events only. A booking is counted under the first that applies: Loan Rejected, Buyer
              Withdrew, Valuation Shortfall, Buyer Went Hesitant, Documents Never Returned, Approved Then Stalled, No
              Bank Decision. No recoverable money or units are forecast.
            </p>
            <TableFrame minWidth="min-w-[720px] [&_td]:px-3 [&_th]:px-3">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Unit / Booking</TableHead>
                  <TableHead>Recorded Outcome</TableHead>
                  <TableHead>Cause</TableHead>
                  <TableHead>Exit Date</TableHead>
                  <TableHead>Days To Exit</TableHead>
                  <TableHead className="text-right">Booking Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {exitList.visibleRows.map((row) => (
                  <TableRow key={row.bookingId}>
                    <TableCell>
                      <BookingReference bookingId={row.bookingId} unit={row.unit} />
                    </TableCell>
                    <TableCell>{STAGE_LABELS[row.outcome]}</TableCell>
                    <TableCell className="max-w-[7rem] whitespace-normal">{row.cause}</TableCell>
                    <TableCell>{formatDate(row.closedOn)}</TableCell>
                    <TableCell>{formatDaysLong(row.daysToExit)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRm(row.priceRm)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </TableFrame>
            {exitList.control}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            No recorded cancellations or lapses are in this accessible history.
          </p>
        )}
      </section>

      <section aria-labelledby="second-bank-heading" className="space-y-3">
        <h3 id="second-bank-heading" className="text-base font-semibold text-foreground">
          Second-Bank Outcomes
        </h3>
        <p className="text-sm leading-5 text-muted-foreground">
          {insights.secondBank.attemptedCount} bookings that went to another bank after a rejection,{' '}
          {insights.secondBank.resolvedCount} completed booking{insights.secondBank.resolvedCount === 1 ? '' : 's'},{' '}
          {insights.secondBank.signedCount} signed, and {insights.secondBank.pendingCount} still open.
        </p>
        {insights.secondBank.resolvedCount > 0 ? (
          <p className="text-sm leading-5 text-muted-foreground">
            {insights.secondBank.signedCount} of {insights.secondBank.resolvedCount} completed booking
            {insights.secondBank.resolvedCount === 1 ? '' : 's'} signed. This is an observed sample and may be small; it
            does not guarantee another booking will sign.
          </p>
        ) : (
          <p className="text-sm leading-5 text-muted-foreground">
            No completed bookings that went to another bank after a rejection are recorded.
          </p>
        )}
        <p className="text-sm leading-5 text-muted-foreground">
          No recoverable money or units are forecast from these outcomes. They do not establish an uplift or cause a
          future signing.
        </p>
        {insights.secondBank.rows.length > 0 ? (
          <>
            <TableFrame>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Unit / Booking</TableHead>
                  <TableHead>Second-Bank Attempt</TableHead>
                  <TableHead>Recorded Outcome</TableHead>
                  <TableHead className="text-right">Booking Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {retryList.visibleRows.map((row) => (
                  <TableRow key={row.bookingId}>
                    <TableCell>
                      <BookingReference bookingId={row.bookingId} unit={row.unit} />
                    </TableCell>
                    <TableCell>{formatDate(row.resubmittedOn)}</TableCell>
                    <TableCell>
                      {row.outcome === 'open'
                        ? 'Still Open'
                        : row.outcome === 'signed'
                          ? 'Signed'
                          : STAGE_LABELS[row.outcome]}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatRm(row.priceRm)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </TableFrame>
            {retryList.control}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            No bookings are recorded as going to another bank after a rejection.
          </p>
        )}
      </section>

      <section aria-labelledby="financing-reviews-heading" className="space-y-3">
        <h3 id="financing-reviews-heading" className="text-base font-semibold text-foreground">
          Financing Reviews
        </h3>
        {insights.secondBank.followUp.length > 0 ? (
          <>
            <TableFrame>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Unit / Booking</TableHead>
                  <TableHead>Currently Waiting For</TableHead>
                  <TableHead>Assigned To</TableHead>
                  <TableHead className="text-right">Booking Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reviewList.visibleRows.map((row) => (
                  <TableRow key={row.bookingId}>
                    <TableCell>
                      <BookingReference bookingId={row.bookingId} unit={row.unit} />
                    </TableCell>
                    <TableCell>{row.waitingFor || '—'}</TableCell>
                    <TableCell>{row.assigneeName ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRm(row.priceRm)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </TableFrame>
            {reviewList.control}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No open rejected bookings are waiting for a financing review.</p>
        )}
      </section>
    </div>
  )
}

type Report = {
  title: string
  summary: string
  value: string | number
  caption: string
  method?: string
  body?: ReactNode
}

export function ForecastReports({
  insights,
  dataset = null,
  reach = 'all'
}: {
  insights: ForecastInsights
  dataset?: Dataset | null
  reach?: HistoryReach
}) {
  const [params, setParams] = useSearchParams()
  const selected = forecastReport(params.get('report'))
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const { forecast, approved, open, exits } = insights
  const largestGroup = insights.waiting.groups[0]
  const conversionMedian = insights.turnaround.bookingToSigning.medianDays
  const rate = useMemo(() => {
    if (!dataset || reach === 'assigned') return null
    const { from, to } = defaultCohortDates(insights.asOf)
    return cohortResult(dataset, from, to, insights.asOf).rate
  }, [dataset, reach, insights.asOf])
  const showCohort = dataset !== null && reach !== 'assigned'

  const reports: Record<ReportId, Report> = {
    outlook: {
      title: 'Signing Outlook',
      summary: 'Signings expected before each booking reaches day 30.',
      value: forecast.support === 'supported' ? Math.round(forecast.expectedSignings) : '—',
      caption:
        forecast.support === 'supported'
          ? `SPAs By Day 30 · ${forecast.rangeLow} To ${forecast.rangeHigh}`
          : 'Not Enough History For An Estimate'
    },
    approved: {
      title: 'Approved, Awaiting SPA',
      summary: 'Approved loans still waiting for an SPA, longest wait first.',
      value: formatRmCompact(approved.valueRm),
      caption: `${approved.count} Bookings · ${approved.withoutAppointmentCount} No Appointment`,
      method:
        'Time is counted from the recorded loan approval. Loan approval does not verify legal readiness or an LO signature.',
      body: <ApprovedReport insights={insights} />
    },
    waiting: {
      title: 'Where Bookings Are Waiting',
      summary: 'Every unsigned booking, by who holds the next move.',
      value: open.count,
      caption: largestGroup
        ? `Unsigned · ${largestGroup.count} With The ${BALL_HOLDER_LABELS[largestGroup.holder]}`
        : 'Unsigned',
      method:
        'Ages measure time in the recorded stage. A later bank submission does not reset the clock for the same stage.',
      body: <WaitingReport insights={insights} />
    },
    conversion: {
      title: 'Conversion And Turnaround',
      summary: 'How an intake converted, and how long signing took.',
      value: showCohort ? formatPercent(rate) : formatDays(conversionMedian),
      caption: showCohort
        ? conversionMedian === null
          ? 'Signed By Day 30'
          : `Signed By Day 30 · ${formatDays(conversionMedian)} Median`
        : 'Median Booking To SPA',
      method:
        reach === 'assigned'
          ? `Cohort result: Not shown here. ${ASSIGNED_REACH_NOTE}`
          : 'The day-30 share uses confirmed signings from the selected intake. Turnaround times use completed bookings with recorded dates.',
      body: <ConversionReport insights={insights} dataset={dataset} reach={reach} />
    },
    lost: {
      title: 'Lost Bookings',
      summary: 'Cancellations and lapses, and rejections still open.',
      value: exits.count,
      caption: `Exits · ${formatRmCompact(exits.valueRm)}`,
      method: 'Causes use confirmed events only. Booked value describes the recorded bookings at exit.',
      body: <LostReport insights={insights} />
    }
  }

  const active = reports[selected]
  const scope = <p>Records as of {formatDate(insights.asOf)}. Case rows are limited to your permitted bookings.</p>

  function select(id: ReportId) {
    const next = new URLSearchParams(params)
    next.set('report', id)
    setParams(next, { replace: true })
  }

  return (
    <div className="mt-4 grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[264px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      <nav aria-label="Reports" className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto">
        <div className={cn(REPORT_CARD, 'shrink-0 divide-y divide-border overflow-hidden')}>
          {REPORT_IDS.map((id, index) => {
            const report = reports[id]
            return (
              <Button
                ref={(button) => {
                  buttons.current[index] = button
                }}
                key={id}
                type="button"
                variant="ghost"
                aria-current={selected === id || undefined}
                onClick={() => select(id)}
                onKeyDown={(event) => {
                  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                  event.preventDefault()
                  const offset = event.key === 'ArrowUp' ? -1 : 1
                  const target = (index + offset + REPORT_IDS.length) % REPORT_IDS.length
                  const next = REPORT_IDS[target]
                  if (next) select(next)
                  buttons.current[target]?.focus()
                }}
                className={cn(
                  'relative flex h-auto w-full flex-col items-start gap-0.5 rounded-none px-4 py-3.5 text-left whitespace-normal focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
                  selected === id
                    ? 'bg-muted before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-foreground'
                    : 'text-muted-foreground'
                )}
              >
                <span className="leading-5">{report.title}</span>
                <span className="text-2xl leading-7 font-semibold text-foreground tabular-nums">{report.value}</span>
                <span className="text-[13px] leading-[18px] font-normal text-muted-foreground">{report.caption}</span>
              </Button>
            )
          })}
        </div>
        {insights.history.scope === 'project' ? (
          <p className="mt-auto text-[13px] leading-[18px] text-muted-foreground">
            Rates use project-wide history to {formatDate(insights.history.asOf)}. Case rows show your bookings only.
          </p>
        ) : null}
      </nav>
      {selected === 'outlook' ? (
        <OutlookReport
          title={active.title}
          summary={active.summary}
          insights={insights}
          dataset={dataset}
          reach={reach}
          scope={scope}
        />
      ) : (
        <ReportPane
          key={selected}
          title={active.title}
          summary={active.summary}
          method={
            <>
              <p>{active.method}</p>
              {scope}
            </>
          }
        >
          <div className="min-h-0 flex-1 border-t border-border p-6 lg:overflow-y-auto">{active.body}</div>
        </ReportPane>
      )}
    </div>
  )
}
