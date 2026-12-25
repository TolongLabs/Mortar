import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { cohortResult, type Dataset, type ForecastInsights } from '@mortar/core'
import { BALL_HOLDER_LABELS, formatDate, formatDays, formatPercent, formatRmCompact } from '@/components/case'
import { Swap } from '@/components/ui/arrive'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ApprovedReport } from './ApprovedReport'
import { ConversionReport } from './ConversionReport'
import { LostReport } from './LostReport'
import { OutlookReport } from './OutlookReport'
import { REPORT_CARD } from './ReportPane'
import { WaitingReport } from './WaitingReport'
import { REPORT_IDS, defaultCohortDates, forecastReport, type HistoryReach, type ReportId } from './forecast'

export type { HistoryReach } from './forecast'

type Report = {
  title: string
  summary: string
  value: string | number
  caption: string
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
  const [intake, setIntake] = useState<ReturnType<typeof defaultCohortDates> | null>(null)
  if (selected !== 'conversion' && intake) setIntake(null)
  const { from, to } = intake ?? defaultCohortDates(insights.asOf)
  const { forecast, approved, open, exits } = insights
  const largestGroup = insights.waiting.groups[0]
  const conversionMedian = insights.turnaround.bookingToSigning.medianDays
  const cohort = useMemo(
    () => (dataset && reach !== 'assigned' ? cohortResult(dataset, from, to, insights.asOf) : null),
    [dataset, reach, from, to, insights.asOf]
  )

  const reports: Record<ReportId, Report> = {
    outlook: {
      title: 'Signing Outlook',
      summary: 'Signings expected before each booking reaches day 30.',
      value: forecast.support === 'supported' ? Math.round(forecast.expectedSignings) : '\u2014',
      caption:
        forecast.support === 'supported'
          ? `SPAs By Day 30 · ${forecast.rangeLow} To ${forecast.rangeHigh}`
          : 'Not Enough History For An Estimate'
    },
    approved: {
      title: 'Approved, Awaiting SPA',
      summary: 'Approved loans still waiting for an SPA, longest wait first.',
      value: formatRmCompact(approved.valueRm),
      caption: `${approved.count} Bookings · ${approved.withoutAppointmentCount} No Appointment`
    },
    waiting: {
      title: 'Where Bookings Are Waiting',
      summary: 'Every unsigned booking, by who holds the next move.',
      value: open.count,
      caption: largestGroup
        ? `Unsigned · ${largestGroup.count} With The ${BALL_HOLDER_LABELS[largestGroup.holder]}`
        : 'Unsigned'
    },
    conversion: {
      title: 'Conversion And Turnaround',
      summary: 'How an intake converted, and how long signing took.',
      value: cohort ? formatPercent(cohort.rate) : formatDays(conversionMedian),
      caption: cohort
        ? conversionMedian === null
          ? 'Signed By Day 30'
          : `Signed By Day 30 · ${formatDays(conversionMedian)} Median`
        : 'Median Booking To SPA'
    },
    lost: {
      title: 'Lost Bookings',
      summary: 'Cancellations and lapses, and rejections still open.',
      value: exits.count,
      caption: `Exits · ${formatRmCompact(exits.valueRm)}`
    }
  }

  const { title, summary } = reports[selected]
  const scope = <p>Records as of {formatDate(insights.asOf)}. Case rows are limited to your permitted bookings.</p>
  const props = { title, summary, insights, scope }
  const panes = {
    outlook: <OutlookReport {...props} dataset={dataset} reach={reach} />,
    approved: <ApprovedReport {...props} />,
    waiting: <WaitingReport {...props} />,
    conversion: <ConversionReport {...props} reach={reach} from={from} to={to} setDates={setIntake} result={cohort} />,
    lost: <LostReport {...props} reach={reach} />
  }

  function select(id: ReportId) {
    const next = new URLSearchParams(params)
    next.set('report', id)
    setParams(next, { replace: true })
  }

  return (
    <div
      data-tour="forecast-reports"
      className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[232px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]"
    >
      <nav aria-label="Reports" className="flex min-h-0 flex-col gap-3 font-v2-sans lg:overflow-y-auto">
        <div className={cn(REPORT_CARD, 'shrink-0 divide-y divide-v2-hairline overflow-hidden')}>
          {REPORT_IDS.map((id, index) => {
            const report = reports[id]
            return (
              <Button
                ref={(button) => {
                  buttons.current[index] = button
                }}
                key={id}
                type="button"
                variant="bare"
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
                  'relative flex h-auto w-full flex-col items-start gap-0.5 rounded-none px-4 py-3.5 text-left text-[14px] font-medium whitespace-normal text-v2-text ring-v2-focus outline-hidden hover:bg-v2-hover focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset',
                  selected === id && 'bg-v2-tint-lavender'
                )}
              >
                <span className="leading-5">{report.title}</span>
                <span className="text-[24px] leading-7 font-normal text-v2-text tabular-nums">{report.value}</span>
                <span className="text-[13px] leading-[18px] font-normal text-v2-text-muted">{report.caption}</span>
              </Button>
            )
          })}
        </div>
        {insights.history.scope === 'project' ? (
          <p className="mt-auto text-[13px] leading-[18px] text-v2-text-muted">
            Rates use project-wide history to {formatDate(insights.history.asOf)}. Case rows show your bookings only.
          </p>
        ) : null}
      </nav>
      <Swap id={selected} still className="grid min-h-0 min-w-0 grid-cols-1 lg:grid-rows-[minmax(0,1fr)]">
        {panes[selected]}
      </Swap>
    </div>
  )
}
