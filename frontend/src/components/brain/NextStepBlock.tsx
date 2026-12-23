/**
 * What to do next on a booking, as the dashboard had it when it was asked: whom to reach and why, where the booking
 * stands with how long it has waited, and what to say. The person's own open tasks on it are read as they are now.
 */
import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Copy } from 'lucide-react'
import { callName, type JourneyStep } from '@mortar/core'
import { copyMessageText } from '@/components/case-v2/CopyMessageDialog'
import { formatDate } from '@/components/case/format'
import { assignedTasksFor } from '@/components/chase/today'
import { Chips } from '@/components/chase/TodayHome'
import { Button } from '@/components/ui/button'
import { StatusPill } from '@/components/v2/Card'
import type { NextStepBlock as NextStepBlockData } from '@/lib/api'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { BlockFooter, BlockFrame, STEP_STATE } from './DrawingBlock'

const HEIGHT = 56
const MIDDLE = HEIGHT / 2
const RING = 21

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

/**
 * The five stages on one line. The booking stands at the ring, which fills as its days without an update use up what
 * the rule allows, and is whole and red once they are over it.
 */
function Track({ steps, waited, draws }: Pick<NextStepBlockData, 'steps' | 'waited'> & { draws: boolean }) {
  const at = (i: number) => `${((i + 0.5) / steps.length) * 100}%`
  const here = steps.findIndex((s) => s.state === 'current')
  const reached = here >= 0 ? here : steps.map((s) => s.state).lastIndexOf('done')
  const over = !!waited && waited.days > waited.limit
  const line = (from: number, to: number, className: string, drawn = false) => (
    <motion.line
      x1={at(from)}
      x2={at(to)}
      y1={MIDDLE}
      y2={MIDDLE}
      strokeWidth="2"
      strokeLinecap="round"
      className={className}
      initial={draws && drawn && { pathLength: 0 }}
      animate={drawn ? { pathLength: 1 } : undefined}
      transition={{ duration: 0.35, ease: 'easeOut' }}
    />
  )
  return (
    <div className="@container">
      <svg aria-hidden="true" width="100%" height={HEIGHT} className="block">
        {line(0, steps.length - 1, 'stroke-v2-hairline')}
        {reached > 0 && line(0, reached, 'stroke-v2-inverse', true)}
        {steps.map(({ label, state }, i) => (
          <svg key={label} x={at(i)} y={MIDDLE} overflow="visible">
            {state === 'current' && waited ? (
              <>
                <circle r={RING} strokeWidth="4" className="fill-v2-surface stroke-v2-hairline" />
                <motion.circle
                  r={RING}
                  fill="none"
                  strokeWidth="4"
                  strokeLinecap="round"
                  transform="rotate(-90)"
                  className={over ? 'stroke-v2-danger-fg' : 'stroke-v2-data-coral'}
                  initial={draws && { pathLength: 0 }}
                  animate={{ pathLength: Math.min(1, waited.days / waited.limit) }}
                  transition={{ duration: 0.4, delay: draws ? 0.3 : 0, ease: 'easeOut' }}
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  className={cn('text-[15px] tabular-nums', over ? 'fill-v2-danger-fg' : 'fill-v2-text')}
                >
                  {waited.days}
                </text>
              </>
            ) : state === 'done' ? (
              <>
                <circle r="9" className="fill-v2-inverse" />
                <path
                  d="M-3.5 .2 -1 2.7 3.7 -2.4"
                  fill="none"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="stroke-v2-surface"
                />
              </>
            ) : (
              <circle
                r="8"
                strokeWidth="2"
                className={
                  state === 'current' ? 'fill-v2-data-coral stroke-v2-surface' : 'fill-v2-surface stroke-v2-strong'
                }
              />
            )}
          </svg>
        ))}
      </svg>
      <ol aria-label="Booking Journey" className="grid auto-cols-fr grid-flow-col">
        {steps.map(({ label, state }: JourneyStep, i) => (
          <li
            key={label}
            aria-current={state === 'current' ? 'step' : undefined}
            className="flex min-w-0 justify-center text-[12px] leading-4"
          >
            {/* Five labels do not fit a phone, so there only the stage it has reached is named. */}
            <span
              className={cn(
                'whitespace-nowrap',
                i !== reached && 'sr-only @md:not-sr-only',
                i === reached ? 'font-medium text-v2-text' : 'text-v2-text-secondary'
              )}
            >
              {label}
              <span className="sr-only">: {STEP_STATE[state]}</span>
            </span>
          </li>
        ))}
      </ol>
      {waited && (
        <p className="mt-2 text-center text-[13px] leading-[18px] text-v2-text-secondary">
          <span className={cn('font-medium', over ? 'text-v2-danger-fg' : 'text-v2-text')}>
            {waited.days === 0 ? 'Updated today' : `No update for ${days(waited.days)}`}
          </span>
          . The limit is {days(waited.limit)}.
        </p>
      )}
    </div>
  )
}

export function NextStepBlock({
  block,
  live,
  onNavigate
}: {
  block: NextStepBlockData
  /** The answer is being written, so the drawing arrives now rather than being read back. */
  live?: boolean
  onNavigate?: () => void
}) {
  const { snapshot } = useSnapshot()
  const { profile } = usePersona()
  const reduce = useReducedMotion()
  const [draws] = useState(!!live && !reduce)
  const { bookingId, channel, sentence, say, closed } = block
  const booking = snapshot?.bookings.find((b) => b.id === bookingId)
  const tasks = assignedTasksFor(
    (snapshot?.tasks ?? []).filter((t) => t.bookingId === bookingId && t.status === 'open'),
    profile
  )
  // A silent bank is a call to its banker, whose number Mortar does not hold.
  const buyer = channel && block.whyKind !== 'bank_silent' && booking ? callName(booking.buyer.name) : null
  const path = encodeURIComponent(bookingId)
  return (
    <BlockFrame kind="next_step" label={`Next Step For ${bookingId}`}>
      <p className="flex flex-wrap items-center gap-2">
        {closed ? (
          <StatusPill tone="danger">{closed === 'cancelled' ? 'Cancelled' : 'Lapsed'}</StatusPill>
        ) : (
          <Chips action={block} first />
        )}
      </p>
      <p className="text-[17px] font-medium leading-6 tracking-[-0.01em] text-pretty [overflow-wrap:anywhere]">
        {sentence}
      </p>
      <Track steps={block.steps} waited={block.waited} draws={draws} />
      {say && (
        <figure className="flex flex-col gap-1 rounded-v2-md bg-v2-surface-muted py-2 pl-4 pr-2">
          <figcaption className="flex items-center justify-between gap-2 text-[12px] font-medium leading-4 text-v2-text-secondary">
            What To Say
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Copy What To Say"
              onClick={() => void copyMessageText(say, bookingId)}
            >
              <Copy aria-hidden="true" className="size-3.5" />
              Copy
            </Button>
          </figcaption>
          <blockquote className="pb-1.5 pr-2 text-[15px] leading-6 [overflow-wrap:anywhere]">{say}</blockquote>
        </figure>
      )}
      {buyer && (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary" size="sm">
            <a href={`/api/bookings/${path}/call`} target="_blank" rel="noopener noreferrer">
              Call {buyer}
            </a>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <a href={`/api/bookings/${path}/whatsapp?kind=say`} target="_blank" rel="noopener noreferrer">
              WhatsApp {buyer}
            </a>
          </Button>
        </div>
      )}
      {tasks.length > 0 && (
        <ul aria-label="Your Open Tasks" className="flex flex-col gap-1.5 text-[14px] leading-5">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 [overflow-wrap:anywhere]">{task.title}</span>
              <span className="shrink-0 text-[13px] text-v2-text-secondary">Due {formatDate(task.dueOn)}</span>
            </li>
          ))}
        </ul>
      )}
      <BlockFooter drawnAt={block.drawnAt} to={`/bookings/${path}`} linkLabel="Open Booking" onNavigate={onNavigate} />
    </BlockFrame>
  )
}
