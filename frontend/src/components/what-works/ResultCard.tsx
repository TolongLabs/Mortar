import { useMemo, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { offersComparison, type SignedCount, type WhatWorksResult } from '@mortar/core'
import { BarTrack } from '@/components/forecast/ReportCharts'
import { Button } from '@/components/ui/button'
import { CARD, StatusPill } from '@/components/v2/Card'
import { useCases, useSnapshot } from '@/lib/data'
import { cn } from '@/lib/utils'
import { STEP_WORDING, resultSentence, signedOf, signedShare } from './wording'

export const RUN_STEPS = ['Study Past Bookings', 'Try It On New Bookings', 'Keep Or Drop'] as const

/** Bookings named in the line after Kept, before the rest fold behind a button. */
const NAMED = 3

/** Before a run, during it and after it. `ticked` is how many of `RUN_STEPS` are done, or null when none is running. */
export function ResultCard({
  result,
  ticked,
  onRunAgain,
  onUndo
}: {
  result: WhatWorksResult | null
  ticked: number | null
  onRunAgain: () => void
  onUndo: () => void
}) {
  const card = useRef<HTMLElement>(null)
  // The button pressed leaves the screen, so focus moves to the card it was on.
  const andFocusCard = (act: () => void) => () => {
    act()
    card.current?.focus()
  }
  return (
    <section
      ref={card}
      tabIndex={-1}
      aria-label="Result"
      data-tour="what-works-result"
      data-outcome={ticked === null && result ? result.outcome : undefined}
      aria-live="polite"
      className={cn(
        CARD,
        'flex min-h-[244px] flex-col justify-center p-6 outline-none focus-visible:ring-2 focus-visible:ring-v2-focus'
      )}
    >
      {ticked !== null ? (
        <RunSteps ticked={ticked} />
      ) : result ? (
        <Outcome result={result} onRunAgain={andFocusCard(onRunAgain)} onUndo={andFocusCard(onUndo)} />
      ) : (
        <p className="text-center text-[17px] leading-6 tracking-[-0.01em] text-v2-text-secondary">
          Pick a sample. Mortar finds what works.
        </p>
      )}
    </section>
  )
}

function RunSteps({ ticked }: { ticked: number }) {
  return (
    <ol className="mx-auto flex flex-col gap-4">
      {RUN_STEPS.map((step, i) => (
        <li
          key={step}
          aria-atomic="true"
          className={cn(
            'flex items-center gap-3 text-[15px] leading-[22px] transition-colors duration-[var(--motion-base)]',
            i <= ticked ? 'text-v2-text' : 'text-v2-text-muted'
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'inline-flex size-6 shrink-0 items-center justify-center rounded-full',
              i < ticked ? 'bg-v2-positive-bg text-v2-positive-fg' : 'bg-v2-surface-muted'
            )}
          >
            {i < ticked && <Check className="size-4" />}
          </span>
          {step}
          {i < ticked && <span className="sr-only">Done</span>}
        </li>
      ))}
    </ol>
  )
}

function Outcome({
  result,
  onRunAgain,
  onUndo
}: {
  result: WhatWorksResult
  onRunAgain: () => void
  onUndo: () => void
}) {
  const reduce = useReducedMotion()
  const { outcome, step, trial } = result
  return (
    <motion.div
      initial={{ opacity: 0, y: reduce ? 0 : 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0.12 : 0.2 }}
      className="flex flex-col gap-5"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {step && (
          <StatusPill tone={outcome === 'kept' ? 'positive' : 'neutral'}>
            {outcome === 'kept' ? 'Kept' : 'Dropped'}
          </StatusPill>
        )}
        <h2 className="text-[17px] font-medium leading-6 tracking-[-0.01em]">
          {step ? STEP_WORDING[step].name : 'Nothing Stood Out'}
        </h2>
        <span className="flex gap-2 sm:ml-auto">
          {outcome === 'kept' && (
            <Button type="button" variant="ghost" size="sm" onClick={onUndo}>
              Undo
            </Button>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={onRunAgain}>
            Run Again
          </Button>
        </span>
      </header>
      {step && trial && (
        <dl className="flex flex-col gap-4">
          <GroupBar label={STEP_WORDING[step].asked} group={trial.asked} fill="foreground" />
          <GroupBar label="Carried On As Usual" group={trial.usual} fill="muted" />
        </dl>
      )}
      <p className="v2-body text-v2-text-secondary">{resultSentence(result)}</p>
      {outcome === 'kept' && (
        <div className="flex flex-wrap gap-x-1 text-[13px] leading-[18px] text-v2-text-secondary">
          {step === 'compare_nearby' && <NowFirstOn />}
          <span>Demo only. Undo reverses it.</span>
        </div>
      )}
    </motion.div>
  )
}

function GroupBar({ label, group, fill }: { label: string; group: SignedCount; fill: 'foreground' | 'muted' }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[160px_minmax(0,1fr)_auto]">
      <dt className="text-[13px] leading-[18px] text-v2-text">{label}</dt>
      <dd className="flex items-baseline justify-end gap-2 text-[13px] leading-[18px] text-v2-text-muted tabular-nums sm:order-last sm:w-[180px]">
        {signedOf(group)}
        <span className="w-11 text-right text-[17px] font-medium leading-6 text-v2-text">{signedShare(group)}</span>
      </dd>
      <dd className="col-span-2 sm:col-span-1">
        <BarTrack share={group.signed / group.total} fill={fill} />
      </dd>
    </div>
  )
}

const TEXT_LINK =
  'rounded-v2-xs font-medium text-v2-link underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-v2-focus'

/** The open bookings this viewer may open that the kept step now leads, the newest concern first. */
function NowFirstOn() {
  const { snapshot } = useSnapshot()
  const cases = useCases()
  const [all, setAll] = useState(false)
  const list = useRef<HTMLParagraphElement>(null)
  const bookings = useMemo(() => {
    const raised = new Map<string, string>()
    for (const event of snapshot?.events ?? []) {
      if (event.kind !== 'buyer_hesitant' || event.status !== 'confirmed') continue
      if (event.occurredAt > (raised.get(event.bookingId) ?? '')) raised.set(event.bookingId, event.occurredAt)
    }
    const led = new Set(cases.filter(offersComparison).map((c) => c.bookingId))
    return (snapshot?.bookings ?? [])
      .filter((b) => led.has(b.id))
      .sort((a, b) => (raised.get(b.id) ?? '').localeCompare(raised.get(a.id) ?? ''))
  }, [snapshot, cases])
  if (!snapshot) return null
  if (bookings.length === 0) {
    return <p className="text-[13px] leading-[18px] text-v2-text">No open booking needs it right now.</p>
  }
  const named = all ? bookings : bookings.slice(0, NAMED)
  return (
    <p
      ref={list}
      tabIndex={-1}
      className="rounded-v2-xs text-[13px] leading-[18px] text-v2-text outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
    >
      Now first on {bookings.length} open {bookings.length === 1 ? 'booking' : 'bookings'}:{' '}
      {named.map((booking, i) => (
        <span key={booking.id}>
          {i > 0 && ', '}
          <Link to={`/bookings/${booking.id}`} className={TEXT_LINK}>
            {booking.buyer.name} (<span className="font-v2-mono">{booking.unit}</span>)
          </Link>
        </span>
      ))}
      {named.length < bookings.length && (
        <>
          {' and '}
          <button
            type="button"
            className={TEXT_LINK}
            onClick={() => {
              setAll(true)
              list.current?.focus()
            }}
          >
            {bookings.length - named.length} more
          </button>
        </>
      )}
      .
    </p>
  )
}
