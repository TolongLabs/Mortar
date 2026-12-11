import { useId, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Info } from 'lucide-react'
import type { ForecastInsights, InsightBooking } from '@mortar/core'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export const REPORT_CARD = 'rounded-v2-lg bg-v2-surface shadow-v2-card'

export type ReportProps = { title: string; summary: string; insights: ForecastInsights; scope: ReactNode }

export function ReportPane({
  title,
  summary,
  method,
  children
}: {
  title: string
  summary: string
  method: ReactNode
  children: ReactNode
}) {
  const heading = useId()

  return (
    <section
      aria-labelledby={heading}
      className={cn(REPORT_CARD, 'flex min-h-0 min-w-0 flex-col overflow-hidden font-v2-sans text-v2-text')}
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-6 py-5">
        <div>
          <h2 id={heading} className="text-[17px] font-medium leading-6 tracking-[-0.01em]">
            {title}
          </h2>
          <p className="mt-0.5 text-[13px] leading-[18px] text-v2-text-secondary">{summary}</p>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="-mr-2 rounded-v2-sm text-v2-text-secondary outline-hidden hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus"
            >
              <Info aria-hidden="true" />
              How This Is Counted
            </Button>
          </PopoverTrigger>
          <PopoverContent
            aria-label="How This Is Counted"
            align="end"
            className="max-h-[min(70vh,var(--radix-popover-content-available-height))] w-[420px] max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto rounded-v2-lg border-v2-hairline bg-v2-surface font-v2-sans text-[13px] leading-5 text-v2-text-secondary shadow-v2-card"
          >
            {method}
          </PopoverContent>
        </Popover>
      </header>
      {children}
    </section>
  )
}

type Figure = {
  label: string
  value: string | number
  tone?: 'warning'
  pill?: ReactNode
}

export function FigureStrip({ figures }: { figures: readonly [Figure, Figure, Figure, Figure] }) {
  return (
    <dl className="grid shrink-0 grid-cols-1 border-y border-v2-hairline min-[360px]:grid-cols-2 sm:grid-cols-4">
      {figures.map(({ label, value, tone, pill }) => (
        <div
          key={label}
          className="flex min-w-0 flex-col-reverse justify-end gap-2 border-v2-hairline px-3 py-4 min-[360px]:even:border-l sm:border-l sm:px-4 sm:first:border-l-0 lg:px-6"
        >
          <dt className="text-[13px] leading-[18px] text-v2-text-muted">{label}</dt>
          <dd className="flex flex-wrap items-center gap-x-2">
            <span
              className={cn(
                'text-[30px] leading-[34px] tracking-[-0.04em] text-v2-text tabular-nums',
                tone === 'warning' && 'text-v2-warning-fg'
              )}
            >
              {value}
            </span>
            {pill}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function ReportBody({ charts, children }: { charts: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 p-5 lg:grid-cols-[min(240px,30%)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      <div className="min-h-0 space-y-5 lg:overflow-y-auto">{charts}</div>
      {children}
    </div>
  )
}

export function BookingReference({ bookingId, unit }: Pick<InsightBooking, 'bookingId' | 'unit'>) {
  return (
    <span className="inline-flex flex-col items-start gap-0.5 whitespace-nowrap text-[13px] leading-4">
      <Link
        to={`/bookings/${encodeURIComponent(bookingId)}`}
        className="rounded-v2-xs font-v2-mono font-medium text-v2-link underline-offset-4 outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-v2-focus"
      >
        {unit}
      </Link>
      <span className="text-v2-text-muted">{bookingId}</span>
    </span>
  )
}
