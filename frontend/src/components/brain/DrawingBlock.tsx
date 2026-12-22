/** Shared frame and drawn-from-record blocks inside a streamed Mortar AI answer. */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { progressFromKinds, STAGE_PROGRESS, STAGE_SEGMENTS } from '@mortar/core'
import { CaseJourney } from '@/components/bookings/WaitingOn'
import { PapersStatusBar } from '@/components/case-v2/PapersStatusBar'
import { paperItems } from '@/components/case-v2/UsualPapersCard'
import { VerticalBars } from '@/components/forecast/ReportCharts'
import type {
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

export function BlockFrame({ kind, label, children }: { kind: string; label: string; children: ReactNode }) {
  return (
    <div
      data-block={kind}
      role="region"
      aria-label={label}
      className="flex flex-col gap-3 rounded-v2-lg border border-v2-hairline bg-v2-surface px-5 py-[18px] text-v2-text"
    >
      {children}
    </div>
  )
}

function BlockFooter({
  drawnAt,
  to,
  linkLabel,
  onNavigate
}: {
  drawnAt: string
  to: string
  linkLabel: string
  onNavigate?: () => void
}) {
  const stamp = formatDrawnAt(drawnAt)
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-v2-hairline pt-2.5 text-[12px] leading-4 text-v2-text-muted">
      <span className="tabular-nums">{stamp}</span>
      <Link
        to={to}
        onClick={onNavigate}
        className="font-medium text-v2-link underline-offset-4 outline-hidden hover:underline focus-visible:rounded-v2-xs focus-visible:ring-2 focus-visible:ring-v2-focus"
      >
        {linkLabel}
      </Link>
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
  const confirmed = new Set(block.confirmedKinds)
  const progress = confirmed.size > 0 ? progressFromKinds(confirmed) : STAGE_PROGRESS[block.stage]
  const stepName = progress > 0 ? STAGE_SEGMENTS[progress - 1]! : 'No Step Recorded'
  const have = block.papers.filter((p) => p.state !== 'needed').length
  const summaryText =
    block.papers.length > 0
      ? `${block.bookingId}: step ${progress} of 5, ${stepName}. ${have} of ${block.papers.length} usual papers on file.`
      : `${block.bookingId}: step ${progress} of 5, ${stepName}.`

  return (
    <BlockFrame kind="booking_progress" label={`Progress For ${block.bookingId}`}>
      <p className="sr-only">{summaryText}</p>
      <CaseJourney summary={{ stage: block.stage }} confirmedKinds={confirmed} stalled={block.stalled} compact />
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
