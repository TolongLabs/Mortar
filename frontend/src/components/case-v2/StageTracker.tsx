import { useId, useState } from 'react'
import type { BookingJourneyModel, JourneyStopId } from '@/components/bookings/bookingJourney'
import { journeyDetails } from '@/components/bookings/journey/details'
import { Button } from '@/components/ui/button'
import { StatusPill, WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

export function StageTracker({ model, onLoanHistory }: { model: BookingJourneyModel; onLoanHistory: () => void }) {
  const id = useId()
  const [selected, setSelected] = useState<JourneyStopId | null>(null)
  // The last opened stop stays rendered while the drawer closes, so the close
  // transition has content to shrink; switching stages updates it at once.
  const [displayed, setDisplayed] = useState<JourneyStopId | null>(null)
  const awaited = model.stops.find((entry) => entry.current)
  const recent = [...model.stops].reverse().find((entry) => entry.confirmedAt)
  // Highlight the stage in progress while the next confirmed milestone is still due.
  const preceding =
    awaited?.id === 'loan_approved' ? model.stops[2] : awaited?.id === 'spa_signed' ? model.stops[3] : null
  const current =
    model.resolution === 'open' && !model.releaseReview
      ? preceding?.confirmedAt && !awaited?.confirmedAt
        ? preceding
        : (awaited ?? recent)
      : null
  const currentFrom = current?.confirmedAt ?? awaited?.duration?.from
  const days = currentFrom
    ? (Date.parse(model.referenceDate) - Date.parse(currentFrom.slice(0, 10))) / 86_400_000
    : null
  const stop = model.stops.find((entry) => entry.id === displayed)
  const detail = stop ? journeyDetails(stop, model) : null
  const open = selected !== null
  const toggle = (entryId: JourneyStopId) => {
    if (selected === entryId) {
      setSelected(null)
    } else {
      setSelected(entryId)
      setDisplayed(entryId)
    }
  }
  const meta = model.closure ? (
    <StatusPill tone="danger">{model.closure.kind === 'cancelled' ? 'Cancelled' : 'Lapsed'}</StatusPill>
  ) : (
    `${model.ageDays} ${model.ageDays === 1 ? 'Day' : 'Days'} Since Booking`
  )
  return (
    <div>
      <WidgetCard
        title="Booking Journey"
        data-tour="case-journey"
        meta={meta}
        index={2}
        className="gap-1.5 px-4 py-2 sm:px-6"
      >
        <ol aria-label="Booking Journey" className="grid grid-cols-5 gap-2">
          {model.stops.map((entry) => {
            const isCurrent = entry === current
            return (
              <li key={entry.id} className="min-w-0">
                <button
                  id={`${id}-${entry.id}`}
                  type="button"
                  aria-expanded={selected === entry.id}
                  aria-controls={`${id}-detail`}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={cn(
                    'flex w-full flex-col gap-0.5 rounded-v2-xs text-left text-[12px] leading-[14px] outline-none hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus',
                    isCurrent || entry.state === 'done' ? 'text-v2-text' : 'text-v2-text-muted'
                  )}
                  onClick={() => toggle(entry.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && selected === entry.id) setSelected(null)
                  }}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mb-1 h-1.5 w-full rounded-full',
                      isCurrent ? 'bg-v2-data-coral' : entry.confirmedAt ? 'bg-v2-inverse' : 'bg-v2-surface-muted'
                    )}
                  />
                  <span>{entry.label}</span>
                  {isCurrent && days !== null && (
                    <span className="text-v2-text-muted">
                      {days} {days === 1 ? 'Day' : 'Days'} In Stage
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ol>
      </WidgetCard>
      <div
        id={`${id}-detail`}
        role="region"
        aria-labelledby={stop ? `${id}-${stop.id}` : undefined}
        inert={!open}
        aria-hidden={!open}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-[var(--motion-base)] ease-[var(--ease-out)] motion-reduce:transition-none',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        )}
      >
        <div className="min-h-0 overflow-hidden pb-1">
          <div className="mt-2 rounded-v2-lg border border-v2-hairline bg-v2-surface px-6 py-4 shadow-v2-card">
            <div className="space-y-1 text-[13px] text-v2-text-secondary">
              {detail && (
                <>
                  <p className="font-medium text-v2-text">{detail.title}</p>
                  {detail.lines.map((line) => (
                    <p key={line}>{line.replace(/\u2014/g, 'Not Recorded')}</p>
                  ))}
                  {detail.rule && <p>{detail.rule.replace(/\u2014/g, ',')}</p>}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      {model.detour && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-1"
          aria-label={`${model.detour.flag}. View Loan History`}
          onClick={onLoanHistory}
        >
          {model.detour.flag}
        </Button>
      )}
    </div>
  )
}
