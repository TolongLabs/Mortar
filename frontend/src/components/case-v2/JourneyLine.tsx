/** Where the booking is, as one line under the hero. A step opens its dates in a popover, so the page never grows. */
import { journeyCurrent, type BookingJourneyModel } from '@mortar/core'
import { Button } from '@/components/ui/button'
import { journeyDetails } from '@/components/bookings/journey/details'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export function JourneyLine({
  model,
  onLoanHistory,
  className
}: {
  model: BookingJourneyModel
  onLoanHistory: () => void
  className?: string
}) {
  const current = journeyCurrent(model)
  const from = current?.confirmedAt ?? model.stops.find((stop) => stop.current)?.duration?.from
  const days = from ? Math.round((Date.parse(model.referenceDate) - Date.parse(from.slice(0, 10))) / 86_400_000) : null
  const note = model.closure
    ? model.closure.kind === 'cancelled'
      ? 'Cancelled'
      : 'Lapsed'
    : days === null
      ? null
      : days <= 0
        ? 'Today'
        : `${days} ${days === 1 ? 'day' : 'days'}`
  return (
    <ol aria-label="Booking Journey" className={cn('grid shrink-0 grid-cols-5 gap-1.5 sm:gap-2', className)}>
      {model.stops.map((stop) => {
        const here = stop === current
        const detail = journeyDetails(stop, model)
        return (
          <li key={stop.id} className="min-w-0">
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-current={here ? 'step' : undefined}
                  className={cn(
                    'group/stop flex w-full flex-col rounded-v2-xs text-left text-[12px] leading-4 outline-none focus-visible:ring-2 focus-visible:ring-v2-focus',
                    here || stop.state === 'done' ? 'text-v2-text' : 'text-v2-text-secondary'
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mb-2 h-1.5 w-full rounded-full [@media(max-height:560px)]:mb-1',
                      here ? 'bg-v2-data-coral' : stop.confirmedAt ? 'bg-v2-inverse' : 'bg-v2-strong'
                    )}
                  />
                  {/* On a phone only the step it is on has words: five would not fit. */}
                  <span className={cn('whitespace-nowrap', here ? 'font-medium' : 'max-sm:sr-only')}>{stop.label}</span>
                  {here && note && (
                    <span className="whitespace-nowrap text-v2-text-secondary max-sm:sr-only [@media(max-height:760px)]:sr-only">
                      {note}
                    </span>
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="grid w-72 gap-1 p-4 text-[13px] leading-5">
                <p className="font-medium text-v2-text">{detail.title}</p>
                {detail.lines.map((line) => (
                  <p key={line}>{line.replace(/\u2014/g, 'Not Recorded')}</p>
                ))}
                {detail.rule && <p>{detail.rule.replace(/\u2014/g, ',')}</p>}
                {model.detour && stop.id.startsWith('loan') && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={`${model.detour.flag}. View Loan History`}
                    className="mt-1 justify-self-start"
                    onClick={onLoanHistory}
                  >
                    {model.detour.flag}
                  </Button>
                )}
              </PopoverContent>
            </Popover>
          </li>
        )
      })}
    </ol>
  )
}
