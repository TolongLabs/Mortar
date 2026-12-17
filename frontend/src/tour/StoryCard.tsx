/**
 * The tour's full-screen cards: the opening, the person who leads each chapter,
 * and the ending. The page waits, softened, behind them. Lim's journey runs under
 * the words, drawn from the practice copy, so the person always sees how far his
 * booking has come.
 */
import { motion, useReducedMotion } from 'framer-motion'
import type { Snapshot, StaffProfile } from '@mortar/core'
import { summarizeCases } from '@mortar/core'
import { useMemo } from 'react'
import { bookingJourney } from '@/components/bookings/bookingJourney'
import { AvatarPhoto } from '@/components/people/StaffIdentity'
import { Button } from '@/components/ui/button'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { STORY_BOOKING, dayOf } from './story/practiceCopy'
import type { TourStep } from './story/script'

/** What a colleague calls them: Nurul, Mei Ling. */
export const firstName = (profile: StaffProfile) => profile.callName ?? profile.name.split(' ')[0]

function LimsJourney({ snapshot }: { snapshot: Snapshot }) {
  const stops = useMemo(() => {
    const booking = snapshot.bookings.find((entry) => entry.id === STORY_BOOKING)!
    const { referenceDate } = snapshot.meta
    const events = snapshot.events.filter((entry) => entry.bookingId === STORY_BOOKING)
    const applications = snapshot.applications.filter((entry) => entry.bookingId === STORY_BOOKING)
    const [summary] = summarizeCases({ bookings: [booking], applications, events, tasks: [] }, referenceDate)
    const { stops } = bookingJourney({ booking, summary, events, applications, referenceDate })
    // How far Lim has come: a paper still missing must not read as a step he skipped.
    const furthest = stops.reduce((last, stop, i) => (stop.confirmedAt ? i : last), -1)
    return stops.map((stop, i) => ({ ...stop, reached: i <= furthest }))
  }, [snapshot])
  const reduce = useReducedMotion()
  return (
    <div className="mt-6 border-t border-v2-hairline pt-4">
      <p className="text-[12px] leading-4 text-v2-text-muted">Lim’s Booking</p>
      <ol aria-label="Lim’s Booking" className="mt-2 grid grid-cols-5 gap-2">
        {stops.map(({ id, label, reached }, i) => (
          <li
            key={id}
            className={cn(
              'min-w-0 text-[12px] leading-[14px] [overflow-wrap:anywhere] max-sm:text-[10px] max-sm:leading-3',
              reached ? 'text-v2-text' : 'text-v2-text-muted'
            )}
          >
            <span aria-hidden="true" className="mb-1.5 block h-1.5 overflow-hidden rounded-full bg-v2-surface-muted">
              {reached && (
                <motion.span
                  className="block h-full origin-left rounded-full bg-v2-inverse"
                  initial={{ scaleX: reduce ? 1 : 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.25, delay: 0.15 + i * 0.1, ease: [0.2, 0.7, 0.3, 1] }}
                />
              )}
            </span>
            {label}
            {reached && <span className="sr-only">, Done</span>}
          </li>
        ))}
      </ol>
    </div>
  )
}

export function StoryCard({
  step,
  snapshot,
  onBack,
  onNext,
  onRestart,
  canBack,
  last
}: {
  step: TourStep
  snapshot: Snapshot
  onBack: () => void
  onNext: () => void
  onRestart: () => void
  canBack: boolean
  last: boolean
}) {
  const reduce = useReducedMotion()
  return (
    <>
      <div
        data-tour-overlay
        data-tour-veil=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[80] bg-v2-overlay-modal backdrop-blur-[6px] animate-in fade-in-0 [animation-duration:var(--motion-base)] motion-reduce:[animation-duration:var(--motion-fast)]"
      />
      <div className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center p-4 pb-14">
        <motion.section
          key={step.title}
          data-tour-overlay
          data-tour-card=""
          role="alert"
          aria-live="polite"
          initial={{ opacity: 0, y: reduce ? 0 : 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduce ? 0.12 : 0.25, ease: [0.2, 0.7, 0.3, 1] }}
          className={cn(
            CARD,
            'pointer-events-auto max-h-full w-full max-w-[34rem] overflow-y-auto p-6 font-v2-sans text-v2-text shadow-v2-overlay sm:p-8'
          )}
        >
          {step.card === 'person' && (
            <div className="mb-5 flex items-center gap-4">
              <AvatarPhoto profile={step.who} size={64} />
              <p className="text-[13px] leading-[18px] text-v2-text-muted">Day {dayOf(step.beat)}</p>
            </div>
          )}
          <h2 className="text-[30px] leading-[34px] tracking-[-0.04em]">{step.title}</h2>
          <p className="mt-3 v2-lead text-v2-text-secondary">{step.body}</p>
          <LimsJourney snapshot={snapshot} />
          <div className="mt-6 flex items-center justify-between gap-2">
            <Button type="button" variant="secondary" disabled={!canBack} onClick={onBack}>
              Back
            </Button>
            <div className="flex gap-2">
              {last && (
                <Button type="button" variant="ghost" onClick={onRestart}>
                  Start Again
                </Button>
              )}
              <Button type="button" variant="accent" data-tour-next="" onClick={onNext}>
                {last ? 'Finish' : 'Next'}
              </Button>
            </div>
          </div>
        </motion.section>
      </div>
    </>
  )
}
