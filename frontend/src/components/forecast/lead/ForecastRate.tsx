import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import type { BookedAgainstExpected, CohortResult } from '@mortar/core'
import { formatRm, formatRmCompact } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { SMALL_GHOST, WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

export function ForecastRate({
  cohort,
  rate,
  value,
  supported
}: {
  cohort: CohortResult
  rate: string
  value: BookedAgainstExpected
  supported: boolean
}) {
  return (
    <TooltipProvider>
      <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-3">
        <RateCard
          title="30-Day SPA Rate"
          value={rate}
          recorded
          highlight={`${cohort.signedByDay30} of ${cohort.enrolled}`}
          description="bookings signed by day 30"
          method="Count the confirmed SPA signings made by booking day 30, then divide by the total number of bookings made in the dates above. Cancelled and lapsed bookings stay in the total."
        />
        <RateCard
          title="Booked Value"
          value={<CardMoney value={value.bookedRm} exact={formatRm(value.bookedRm)} />}
          highlight={value.bookings}
          description={`${value.bookings === 1 ? 'booking' : 'bookings'} in the estimate`}
          method="Add up the booking prices for all the bookings in the estimate."
        />
        <RateCard
          title="Expected By Day 30"
          value={supported ? <CardMoney value={value.expectedRm} exact={formatRm(value.expectedRm)} /> : 'No Data'}
          highlight={supported ? `${Math.round(value.expectedUnits)} SPAs` : undefined}
          description={supported ? `likely ${value.unitsLow} to ${value.unitsHigh}` : 'More booking history is needed.'}
          method="Multiply each booking price by its chance of signing by day 30, then add up those amounts. Only bookings with a signing chance contribute to the sum. The difference from booked value includes bookings that sign after day 30."
        />
      </div>
    </TooltipProvider>
  )
}

function CardMoney({ value, exact }: { value: number; exact: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="h-auto rounded-v2-xs p-0 text-[length:inherit] font-normal text-inherit leading-[inherit] tracking-[inherit] hover:bg-transparent focus-visible:ring-2 focus-visible:ring-v2-focus"
        >
          {formatRmCompact(value)}
        </Button>
      </TooltipTrigger>
      <TooltipContent className="bg-v2-inverse text-v2-shell motion-reduce:[animation-duration:120ms]">
        {exact}
      </TooltipContent>
    </Tooltip>
  )
}

function RateCard({
  title,
  value,
  highlight,
  description,
  method,
  recorded
}: {
  title: string
  value: ReactNode
  highlight?: ReactNode
  description: string
  method: string
  recorded?: boolean
}) {
  return (
    <WidgetCard
      title={title}
      aria-label={title}
      meta={recorded ? 'Recorded' : undefined}
      className={cn(
        'gap-2',
        recorded &&
          'bg-v2-tint-lavender [&>header>span:first-of-type]:order-last [&>header>span:first-of-type]:bg-v2-tint-warm [&>header>span:first-of-type]:text-v2-text-accent'
      )}
    >
      <div className="space-y-2">
        <div className="text-[clamp(2.5rem,5.6cqw,4rem)] leading-[1.125] tracking-[-0.05em] tabular-nums">{value}</div>
        <p className="text-[13px] leading-[18px] text-v2-text-muted">
          {highlight === undefined ? null : (
            <>
              <span className="text-[12px] font-medium text-v2-positive-fg tabular-nums">{highlight}</span>{' '}
            </>
          )}
          {description}
        </p>
        <HowThisIsCounted method={method} />
      </div>
    </WidgetCard>
  )
}

/** A real button with `aria-expanded` that reveals how a figure is counted, in plain words. */
export function HowThisIsCounted({ method }: { method: ReactNode }) {
  const [open, setOpen] = useState(false)
  const contentId = useId()
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen(!open)}
        className={cn(SMALL_GHOST, '-ml-2 h-6 px-2 text-v2-text-secondary motion-reduce:active:scale-100')}
      >
        How This Is Counted
        <ChevronDown aria-hidden="true" className={cn(open && 'rotate-180')} />
      </Button>
      <p id={contentId} hidden={!open} className="text-[13px] leading-[18px] text-v2-text-secondary">
        {method}
      </p>
    </>
  )
}
