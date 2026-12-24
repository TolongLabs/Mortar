import { useId, useState, type ReactNode } from 'react'
import type { BookedAgainstExpected, CohortResult } from '@mortar/core'
import { formatDate, formatRm, formatRmCompact } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Fold, FoldChevron } from '@/components/ui/fold'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { AskButton } from '../AskButton'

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
      <div data-tour="forecast-rate" className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-3">
        <RateCard
          title="30-Day SPA Rate"
          ask="rate"
          value={rate}
          recorded
          highlight={cohort.enrolled > 0 ? `${cohort.signedByDay30} of ${cohort.enrolled}` : undefined}
          description={
            cohort.enrolled > 0
              ? 'bookings signed by day 30'
              : `No bookings were made from ${formatDate(cohort.from)} to ${formatDate(cohort.to)}.`
          }
          method={
            <Method
              formula="Signed By Day 30 ÷ All Bookings Made"
              worked={cohort.rate === null ? undefined : `${cohort.signedByDay30} ÷ ${cohort.enrolled} = ${rate}`}
              points={[
                `We take every booking made from ${formatDate(cohort.from)} to ${formatDate(cohort.to)}.`,
                'We count the ones with a confirmed SPA signing within 30 days of booking.',
                ...(cohort.enrolled > 0
                  ? [
                      `Of the rest, ${cohort.signedLater} signed later, ${cohort.exited} cancelled or lapsed, and ${cohort.unsigned} have not signed.`
                    ]
                  : []),
                'Cancelled and lapsed bookings stay in the total, so leaving out failures cannot raise the rate.',
                'This is what already happened, not an estimate.'
              ]}
            />
          }
        />
        <RateCard
          title="Booked Value"
          value={<CardMoney value={value.bookedRm} exact={formatRm(value.bookedRm)} />}
          highlight={value.bookings}
          description={`${value.bookings === 1 ? 'booking' : 'bookings'} in the estimate`}
          method={
            <Method
              formula="Sum Of Booking Prices"
              worked={`${value.bookings} ${value.bookings === 1 ? 'booking adds' : 'bookings add'} up to ${formatRm(value.bookedRm)}`}
              points={[
                'We add up the price of every open booking made less than 30 days ago.',
                'Open means not signed, cancelled or lapsed.',
                'This is the total if every one of them signs. Some will not, so read it next to Expected By Day 30.'
              ]}
            />
          }
        />
        <RateCard
          title="Expected By Day 30"
          ask="expected"
          value={supported ? <CardMoney value={value.expectedRm} exact={formatRm(value.expectedRm)} /> : 'No Data'}
          highlight={supported ? `${Math.round(value.expectedUnits)} SPAs` : undefined}
          description={supported ? `likely ${value.unitsLow} to ${value.unitsHigh}` : 'More booking history is needed.'}
          method={
            <Method
              formula="Sum Of (Booking Price × Chance Of Signing By Day 30)"
              worked={
                supported
                  ? `${formatRm(value.expectedRm)} from ${value.bookings} ${value.bookings === 1 ? 'booking' : 'bookings'}`
                  : undefined
              }
              points={[
                'For example, a RM 500,000 booking with a 40% chance adds RM 200,000.',
                'The chance comes from past bookings at the same stage and a similar age: the share that signed by day 30.',
                'With fewer than 8 such bookings, we use all past bookings at that stage, then all past bookings.',
                'Adding up the chances gives the expected number of SPAs. The likely range leaves out the lowest and highest 10% of outcomes.',
                'It is lower than Booked Value because some bookings sign after day 30 or never sign. No AI is used.'
              ]}
            />
          }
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
  recorded,
  ask
}: {
  title: string
  value: ReactNode
  highlight?: ReactNode
  description: string
  method: ReactNode
  recorded?: boolean
  ask?: 'rate' | 'expected'
}) {
  return (
    <WidgetCard
      title={title}
      aria-label={title}
      meta={recorded ? 'Recorded' : undefined}
      className={cn(
        'gap-2 @4xl:[@media(max-height:859px)]:gap-0 @4xl:[@media(max-height:859px)]:p-4',
        recorded &&
          'bg-v2-tint-lavender [&>header>span:first-of-type]:order-last [&>header>span:first-of-type]:bg-v2-tint-warm [&>header>span:first-of-type]:text-v2-text-accent'
      )}
    >
      <div className="flex flex-col gap-2 @4xl:[@media(max-height:859px)]:gap-0.5">
        <div className="flex text-[clamp(2.5rem,5.6cqw,4rem)] leading-[1.125] tracking-[-0.05em] tabular-nums">
          {value}
        </div>
        <p className="text-[13px] leading-[18px] text-v2-text-muted">
          {highlight === undefined ? null : (
            <>
              <span className="text-[12px] font-medium text-v2-positive-fg tabular-nums">{highlight}</span>{' '}
            </>
          )}
          {description}
        </p>
        <HowThisIsCounted method={method} action={ask && <AskButton card={ask} about={title} />} />
      </div>
    </WidgetCard>
  )
}

/** The formula, the same formula with the card's own figures, then the method in short points. */
function Method({ formula, worked, points }: { formula: string; worked?: string; points: string[] }) {
  return (
    <div className="space-y-2 pt-1">
      <div className="rounded-v2-sm bg-v2-hover px-3 py-2 text-v2-text">
        <p className="font-medium">{formula}</p>
        {worked ? <p className="tabular-nums">{worked}</p> : null}
      </div>
      <ul className="list-disc space-y-1 pl-4">
        {points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </div>
  )
}

/** A real button with `aria-expanded` that reveals how a figure is counted, in plain words. */
export function HowThisIsCounted({ method, action }: { method: ReactNode; action?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const contentId = useId()
  return (
    <>
      <span className="flex h-6 items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen(!open)}
          className="-ml-2 flex h-6 w-fit px-2"
        >
          How This Is Counted
          <FoldChevron open={open} />
        </Button>
        {action}
      </span>
      <Fold
        open={open}
        keep
        id={contentId}
        className="-mt-2 text-[13px] leading-[18px] text-v2-text-secondary @4xl:[@media(max-height:859px)]:mt-0"
      >
        <div className="pt-2 @4xl:[@media(max-height:859px)]:pt-0">{method}</div>
      </Fold>
    </>
  )
}
