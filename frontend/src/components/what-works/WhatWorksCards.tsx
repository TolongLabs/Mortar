import { useRef, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { EyeOff, Scale, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { NextStepTried, SignedCount, TrialResult, WhatWorksResult } from '@mortar/core'
import { nextStepFor } from '@/components/case/nextStep'
import { NEXT_ACTION_LABELS } from '@/components/chase/chase'
import { BarTrack } from '@/components/forecast/ReportCharts'
import { ALL_ACTIONS } from '@/components/overview/Overview'
import { Button } from '@/components/ui/button'
import { CARD, StatusPill } from '@/components/v2/Card'
import { useCases, useSnapshot } from '@/lib/data'
import { cn } from '@/lib/utils'
import { STEP_WORDING, count } from './wording'

/** How many cards a run fills, left to right. */
export const CARDS = 4

/**
 * The four cards, in the order the reasoning goes. Each says what it will hold
 * until the run reaches it. `filled` is how many hold their result.
 */
export function WhatWorksCards({
  last,
  filled,
  onUndo,
  stands = null
}: {
  last: { result: WhatWorksResult; before: NextStepTried | null } | null
  filled: number
  onUndo: () => void
  /** A step an earlier press kept, while the cards show a run that changed nothing. */
  stands?: NextStepTried | null
}) {
  const row = useRef<HTMLElement>(null)
  const result = last?.result
  const undo = () => {
    onUndo()
    // The button pressed leaves the screen, so focus moves to the row it was in.
    row.current?.focus()
  }
  return (
    <section
      ref={row}
      tabIndex={-1}
      aria-label="Result"
      aria-live="polite"
      data-tour="what-works-result"
      data-outcome={result && filled === CARDS ? result.outcome : undefined}
      className="@container rounded-v2-lg outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
    >
      <div className="grid grid-cols-1 gap-4 @[560px]:grid-cols-2 @[880px]:min-h-[324px] @[880px]:grid-cols-4">
        <Card
          title="The Hunch"
          holds="The step that looked best in past bookings, for buyers who found a cheaper project."
          empty={
            <Groups
              rows={[
                { label: 'With It', counts: '' },
                { label: 'Without It', counts: '' }
              ]}
            />
          }
          filling={!!result && filled === 0}
        >
          {result && filled > 0 && <Hunch result={result} />}
        </Card>
        <Card
          title="The Fair Test"
          holds="New bookings, split by chance into two groups. Staff try the step in only one."
          empty={
            <Groups
              rows={[
                { label: 'Asked To Try It', counts: '' },
                { label: 'Carried On As Usual', counts: '' }
              ]}
            />
          }
          filling={filled === 1}
        >
          {result && filled > 1 && <FairTest result={result} />}
        </Card>
        <Card
          title="The Verdict"
          tour="what-works-verdict"
          holds="Kept or dropped, and what changes for your team."
          empty={<Closed icon={Scale} />}
          filling={filled === 2}
        >
          {last && filled > 2 && <Verdict {...last} stands={stands} onUndo={undo} />}
        </Card>
        <Card
          title="What Was Hidden"
          holds="What was built into the scenario, and whether Mortar found it."
          empty={<Closed icon={EyeOff} />}
          filling={filled === 3}
        >
          {result && filled > 3 && <Hidden result={result} />}
        </Card>
      </div>
    </section>
  )
}

function Card({
  title,
  holds,
  empty,
  filling,
  tour,
  children
}: {
  title: string
  tour?: string
  /** What the card will hold, shown until it does. */
  holds: string
  empty?: ReactNode
  filling: boolean
  children: ReactNode
}) {
  const reduce = useReducedMotion()
  return (
    <article
      aria-atomic="true"
      data-tour={tour}
      data-filled={!!children}
      className={cn(CARD, 'flex min-w-0 flex-col gap-3 p-4')}
    >
      <h2 className="text-[17px] font-medium leading-6 tracking-[-0.01em]">{title}</h2>
      {children ? (
        <motion.div
          initial={{ opacity: 0, y: reduce ? 0 : 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduce ? 0.12 : 0.2 }}
          className="flex flex-1 flex-col gap-3"
        >
          {children}
        </motion.div>
      ) : (
        <div className={cn('flex flex-1 flex-col gap-3', filling && 'motion-safe:animate-pulse')}>
          <p className={TEXT}>{holds}</p>
          {empty}
        </div>
      )}
    </article>
  )
}

const TEXT = 'v2-body text-pretty text-v2-text-secondary'

/** The one phrase in a sentence that carries its meaning. */
const Phrase = ({ children }: { children: ReactNode }) => <span className="font-medium text-v2-text">{children}</span>

/** Stands where a card's result will be, for the two that hold words. */
function Closed({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span
      aria-hidden="true"
      className="mt-auto flex h-[132px] items-center justify-center rounded-v2-md bg-v2-surface-muted text-v2-text-muted"
    >
      <Icon className="size-5" />
    </span>
  )
}

type Group = { label: string; percent?: number; counts?: string }

const signedIn = (label: string, { signed, total }: SignedCount): Group => ({
  label,
  percent: (100 * signed) / total,
  counts: `${count(signed)} of ${count(total)} signed`
})

/** Two shares, one under the other. Before there are figures, a blank `counts` keeps their place. */
function Groups({ rows }: { rows: [Group, Group] }) {
  return (
    <dl className="mt-auto flex flex-col gap-4">
      {rows.map(({ label, percent, counts }, i) => (
        <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1.5">
          <dt className="text-[13px] leading-6">{label}</dt>
          {percent !== undefined && <dd className="text-[17px] leading-6 tabular-nums">{Math.round(percent)}%</dd>}
          <dd className="col-span-2">
            <BarTrack share={(percent ?? 0) / 100} fill={i === 0 ? 'foreground' : 'muted'} />
          </dd>
          {counts !== undefined && (
            <dd className="col-span-2 h-4 text-[12px] leading-4 text-v2-text-secondary tabular-nums">{counts}</dd>
          )}
        </div>
      ))}
    </dl>
  )
}

function Hunch({ result: { step, past } }: { result: WhatWorksResult }) {
  const bookings = `${count(past[0].with.total + past[0].without.total)} past bookings`
  const row = past.find((p) => p.step === step)
  if (!row) {
    return (
      <p className={TEXT}>
        <Phrase>No step stood out.</Phrase> Mortar looked at {past.length} in {bookings}.
      </p>
    )
  }
  return (
    <>
      <p className={TEXT}>
        <Phrase>{STEP_WORDING[row.step].name}</Phrase> looked best in {bookings}. Or were those buyers just keener?
      </p>
      <Groups rows={[signedIn('With It', row.with), signedIn('Without It', row.without)]} />
    </>
  )
}

function FairTest({ result: { step, trial } }: { result: WhatWorksResult }) {
  if (!step || !trial) {
    return (
      <p className={TEXT}>
        <Phrase>No test.</Phrase> There was no step to try on new bookings.
      </p>
    )
  }
  return (
    <>
      <p className={TEXT}>
        {count(trial.asked.total + trial.usual.total)} new bookings, <Phrase>split by chance</Phrase> so keen buyers
        fall in both groups. Staff were asked to try it in only one.
      </p>
      <Groups rows={[signedIn(STEP_WORDING[step].asked, trial.asked), signedIn('Carried On As Usual', trial.usual)]} />
    </>
  )
}

/** What the test found, said after the step's name. */
const FINDING: Record<TrialResult['finding'], string> = {
  better: 'did clearly better: a larger share signed.',
  worse: 'did clearly worse: a smaller share signed.',
  no_clear_difference: 'made no clear difference. A gap this small can be luck.'
}

function Verdict({
  result: { outcome, step, trial },
  before,
  stands,
  onUndo
}: {
  result: WhatWorksResult
  before: NextStepTried | null
  stands: NextStepTried | null
  onUndo: () => void
}) {
  const kept = outcome === 'kept'
  return (
    <>
      <div className="flex h-6 items-center justify-between">
        <StatusPill tone={kept ? 'positive' : 'neutral'}>
          {kept ? 'Kept' : trial ? 'Dropped' : 'Nothing Kept'}
        </StatusPill>
        {kept && (
          <Button type="button" variant="secondary" size="sm" onClick={onUndo}>
            Undo
          </Button>
        )}
      </div>
      {step && trial && (
        <p className={TEXT}>
          <Phrase>{STEP_WORDING[step].name}</Phrase> {FINDING[trial.finding]}
        </p>
      )}
      {stands ? (
        <>
          <p className={TEXT}>
            <Phrase>{STEP_WORDING[stands].name}</Phrase> still comes first, as your earlier run kept it.
          </p>
          <Button type="button" variant="secondary" size="sm" className="self-start" onClick={onUndo}>
            Undo Kept Step
          </Button>
        </>
      ) : kept ? (
        <NowFirst />
      ) : (
        <p className={TEXT}>
          {before === 'compare_nearby' ? (
            <>
              <Phrase>{NEXT_ACTION_LABELS.call_buyer}</Phrase> comes first again, in place of{' '}
              {STEP_WORDING.compare_nearby.name}.
            </>
          ) : (
            <>
              <Phrase>Nothing changes.</Phrase> {NEXT_ACTION_LABELS.call_buyer} still comes first.
            </>
          )}
        </p>
      )}
    </>
  )
}

/** How many open bookings the kept step now leads, counted by the rule every screen reads. */
function NowFirst() {
  const { snapshot } = useSnapshot()
  const cases = useCases()
  if (!snapshot) return null
  const bookings = new Map(snapshot.bookings.map((booking) => [booking.id, booking]))
  const changed = cases.filter((summary) => {
    const booking = bookings.get(summary.bookingId)
    return booking && nextStepFor(booking, summary, NEXT_ACTION_LABELS).defaultStep.learned
  }).length
  if (changed === 0) return <p className={TEXT}>None of your open bookings changes today.</p>
  return (
    <p className={TEXT}>
      It now comes first on <Phrase>{count(changed)} of your open bookings</Phrase>, in place of{' '}
      {NEXT_ACTION_LABELS.call_buyer}.{' '}
      <Link
        to={ALL_ACTIONS}
        className="rounded-v2-xs font-medium text-v2-link underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-v2-focus"
      >
        See All Actions
      </Link>
    </p>
  )
}

function Hidden({ result: { outcome, step, hidden } }: { result: WhatWorksResult }) {
  const { compared, comparisonAdds } = hidden
  const helps = comparisonAdds > 0
  const right = helps ? outcome === 'kept' && step === 'compare_nearby' : outcome !== 'kept'
  return (
    <>
      <StatusPill tone={right ? 'positive' : 'warning'} className="self-start">
        {right ? 'Mortar Was Right' : 'Mortar Was Wrong'}
      </StatusPill>
      <p className={TEXT}>
        {helps ? (
          <>
            <Phrase>Comparing was built to help:</Phrase> it adds {Math.round(comparisonAdds * 100)} points to a buyer’s
            chance of signing.
          </>
        ) : (
          <>
            <Phrase>Comparing was built to change nothing.</Phrase>
            {right && ' It went mostly to keen buyers, who sign more anyway.'}
          </>
        )}
        {!right && ' Chance misled Mortar this time.'}
      </p>
      <div className="mt-auto flex flex-col gap-1">
        <h3 className="text-[13px] font-medium leading-[18px]">Chance Of A Comparison</h3>
        <Groups
          rows={[
            { label: 'Keen Buyers', percent: compared.keen * 100 },
            { label: 'Unsure Buyers', percent: compared.unsure * 100 }
          ]}
        />
      </div>
    </>
  )
}
