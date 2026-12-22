/**
 * Waiting On: who holds the ball on a case and the move that unblocks it,
 * from `ballInCourt` in `@mortar/core`. Three pieces share it:
 *
 * - `WaitingOnCell`: the ledger cell. Plain text while the case is moving; a
 *   danger pill with the days since the last update once a stall rule fires
 *   (DESIGN.md Chip economy). Opens the quick view, not the case page.
 * - `CaseJourney`: the five milestones with the one being waited on marked.
 * - `WaitingOnPanel`: holder, what they owe, why it is stuck, the one next
 *   step and who on the developer's side makes it, with one button to put it on
 *   the task list. Jev's differing move, where he has one, gets a single muted
 *   line and its own small button. The quick view and the case page both show
 *   it.
 */

import { useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { BookOpen, Plus } from 'lucide-react'
import {
  ballInCourt,
  currentCaseAssignee,
  type BallInCourt,
  type Booking,
  type CaseSummary,
  type EventKind
} from '@mortar/core'
import type { NextActionSuggestion } from '@mortar/core'
import { BALL_HOLDER_ICONS, BALL_HOLDER_LABELS } from '@/components/case/ball'
import { OwnerBadge } from '@/components/case/OwnerBadge'
import { formatDaysLong } from '@/components/case/format'
import { LearnedByMortar } from '@/components/case/LearnedByMortar'
import { nextStepFor, stepToTask } from '@/components/case/nextStep'
import { NEXT_ACTION_ICONS, NEXT_ACTION_LABELS, documentStepLabel } from '@/components/chase/chase'
import { Button } from '@/components/ui/button'
import { StatusPill } from '@/components/ui/status-pill'
import { StatusPill as V2StatusPill, SuggestionCard } from '@/components/v2/Card'
import { notify } from '@/components/ui/toastConfig'
import { ApiError, postTask } from '@/lib/api'
import { usePersonaSafe } from '@/lib/persona'
import { recipientRole } from '@/components/manager/managerQueue'
import { cn } from '@/lib/utils'
import { SEGMENTS, STAGE_PROGRESS, progressFromKinds } from './StageTracker'

export function WaitingOnCell({
  ball,
  daysSinceEvidence,
  unit,
  onInspect
}: {
  ball: BallInCourt
  daysSinceEvidence: number
  unit: string
  /** Opens the quick view; without it the cell is plain content. */
  onInspect?: () => void
}) {
  if (ball.holder === null) return <span className="text-[13px] text-v2-text-muted">None</span>
  const label = BALL_HOLDER_LABELS[ball.holder]
  const Icon = BALL_HOLDER_ICONS[ball.holder]
  const content = ball.stalled ? (
    <StatusPill tone="danger" className="tabular-nums">
      {label} · {daysSinceEvidence} d
    </StatusPill>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-v2-text-muted">
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {label}
    </span>
  )
  if (!onInspect) return content
  // The row itself opens the case page; this cell opens the quick view instead.
  const open = (e: MouseEvent | KeyboardEvent) => {
    e.stopPropagation()
    onInspect()
  }
  return (
    <button
      type="button"
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          open(e)
        }
      }}
      aria-label={`Quick View ${unit}: Waiting On ${label}${ball.stalled ? `, No Update For ${formatDaysLong(daysSinceEvidence)}` : ''}`}
      className="-mx-1 inline-flex items-center rounded-v2-xs px-1 py-0.5 transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus"
    >
      {content}
    </button>
  )
}

/** A panel's small label: v2/Label/S in the muted text colour, never an all-caps eyebrow. */
const PANEL_LABEL = 'text-[12px] font-medium leading-4 text-v2-text-muted'

export function CaseJourney({
  summary,
  confirmedKinds,
  stalled,
  compact = false
}: {
  summary: Pick<CaseSummary, 'stage'>
  confirmedKinds: ReadonlySet<EventKind>
  stalled: boolean
  compact?: boolean
}) {
  const progress = confirmedKinds.size > 0 ? progressFromKinds(confirmedKinds) : STAGE_PROGRESS[summary.stage]
  const closed = summary.stage === 'cancelled' || summary.stage === 'lapsed'
  return (
    <ol className="grid grid-cols-5 gap-1" aria-label="Case Journey">
      {SEGMENTS.map((label, i) => {
        const done = i < progress
        const current = !closed && i === progress
        const state = done ? 'Done' : current ? (stalled ? 'Stuck' : 'Next') : 'To Come'
        return (
          <li key={label} aria-current={current ? 'step' : undefined} className="flex min-w-0 flex-col gap-1.5">
            <span
              aria-hidden="true"
              className={cn(
                'h-1 rounded-full',
                // The step being waited on is the accent (red when stuck), so it never reads as one more done step.
                done ? 'bg-v2-text' : current ? (stalled ? 'bg-v2-danger-fg' : 'bg-v2-accent') : 'bg-v2-strong'
              )}
            />
            <span
              className={cn(
                compact
                  ? 'text-[11px] leading-3.5 [overflow-wrap:anywhere] sm:text-[12px] sm:leading-4'
                  : 'text-[12px] leading-4',
                done
                  ? 'text-v2-text'
                  : current
                    ? cn('font-medium', stalled ? 'text-v2-danger-fg' : 'text-v2-text')
                    : 'text-v2-text-muted'
              )}
            >
              {label}
              <span className="sr-only">: {state}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/**
 * The task Waiting On proposes: its next step, owned by whoever on the
 * developer's side makes it, due today once the case is stuck and in two days
 * otherwise. `null` when the case waits on nobody.
 *
 * Built from `nextStepFor` so the rule-based move, its owner and its title are
 * the same on this panel, on the chase card and in the table's Task column.
 */
export function waitingOnTask(booking: Booking, summary: CaseSummary, referenceDate: string) {
  const { defaultStep, waitingOnNobody } = nextStepFor(booking, summary, NEXT_ACTION_LABELS)
  if (waitingOnNobody) return null
  return stepToTask(defaultStep, booking, referenceDate, { daysUntilDue: ballInCourt(summary).stalled ? 0 : 2 })
}

export function useWaitingOnTask(
  booking: Booking,
  summary: CaseSummary,
  referenceDate: string,
  onChanged: () => Promise<void>,
  suggestion?: NextActionSuggestion
) {
  const ball = ballInCourt(summary)
  const { persona, profile } = usePersonaSafe()
  const next = nextStepFor(booking, summary, NEXT_ACTION_LABELS, suggestion)
  const [adding, setAdding] = useState<'default' | 'alternative' | null>(null)
  // Keyed on the task itself, not a plain flag: the panel is keyed by booking
  // id, so recording an update that changes the next move must re-enable Add
  // Task rather than leaving it stuck on "Task Added" for a task that no
  // longer matches what is on screen.
  const [addedTaskKey, setAddedTaskKey] = useState<string | null>(null)

  const defaultTask = stepToTask(next.defaultStep, booking, referenceDate, {
    daysUntilDue: ball.stalled ? 0 : 2
  })
  const alternative = next.alternativeStep
  const alternativeTask = alternative
    ? stepToTask(alternative, booking, referenceDate, { daysUntilDue: ball.stalled ? 0 : 2, origin: 'jev' })
    : null
  // A Manager with someone to send it to flags the task; Jev's alternative stays unflagged (the server refuses it).
  const flagTo = persona === 'manager' ? currentCaseAssignee(booking, summary) : null
  const flaggedTask = flagTo
    ? {
        ...stepToTask(next.defaultStep, booking, referenceDate, { daysUntilDue: 0 }),
        ownerRole: recipientRole(flagTo),
        ownerName: flagTo.name,
        managerFlaggedBy: profile.name
      }
    : defaultTask
  const ownerRole = flaggedTask.ownerRole
  const owner = flaggedTask.ownerName
  const taskKey = `${flaggedTask.action}:${flaggedTask.title}`
  const added = addedTaskKey === taskKey
  const addingDefault = adding === 'default'
  const addingAlternative = adding === 'alternative'
  // The alternative's own added state, keyed on its task like the default's: adding it must not leave its button live.
  const alternativeAdded =
    alternativeTask !== null && addedTaskKey === `${alternativeTask.action}:${alternativeTask.title}`

  const addTask = async (payload: typeof defaultTask, which: 'default' | 'alternative') => {
    if (adding !== null) return
    if (addedTaskKey === `${payload.action}:${payload.title}`) return
    setAdding(which)
    try {
      await postTask(payload)
      setAddedTaskKey(`${payload.action}:${payload.title}`)
      notify.success(`Task added for ${payload.ownerName}.`, { href: `/bookings/${booking.id}` })
      await onChanged()
    } catch (e) {
      // A 409 means the case moved on under us: refresh so the panel shows the current state.
      notify.error(e instanceof ApiError ? e.message : 'Could not add the task. Try again.')
      if (e instanceof ApiError && e.status === 409) await onChanged()
    } finally {
      setAdding(null)
    }
  }

  return {
    ball,
    next,
    ownerRole,
    owner,
    adding,
    added,
    addingDefault,
    addingAlternative,
    alternativeAdded,
    primaryLabel: added ? 'Task Added' : addingDefault ? 'Adding…' : flagTo ? 'Request Follow-Up' : 'Add Task',
    // The alternative is never a Manager flag, so its label never reads Request Follow-Up.
    alternativeLabel: alternativeAdded ? 'Task Added' : addingAlternative ? 'Adding…' : 'Add Task',
    addDefault: next.waitingOnNobody || added ? undefined : () => void addTask(flaggedTask, 'default'),
    addAlternative: alternativeTask ? () => void addTask(alternativeTask, 'alternative') : undefined
  }
}

export function WaitingOnPanel({
  booking,
  summary,
  referenceDate,
  onChanged,
  suggestion,
  wide = false,
  onWhatToDo,
  holderDetail,
  className
}: {
  booking: Booking
  summary: CaseSummary
  /** The desks' today; a new task falls due from it. */
  referenceDate: string
  onChanged: () => Promise<void>
  /** Jev's cached answer for this case, when the page has one. */
  suggestion?: NextActionSuggestion
  /** Sets the next move beside the holder on large screens, for the case page banner. */
  wide?: boolean
  /** Opens the reviewed guidance for this case's blocker, where the page offers it. */
  onWhatToDo?: () => void
  /** Names the party more exactly than the holder's role, e.g. "Crestline Bank’s Decision" and its banker. */
  holderDetail?: { title: string; detail: string }
  className?: string
}) {
  const {
    ball,
    next,
    owner,
    ownerRole,
    added,
    adding,
    addingAlternative,
    alternativeAdded,
    primaryLabel,
    addDefault,
    addAlternative
  } = useWaitingOnTask(booking, summary, referenceDate, onChanged, suggestion)

  if (ball.holder === null || ball.nextMove === null) {
    return (
      <div className={cn('flex flex-col gap-1', className)}>
        <h2 className={PANEL_LABEL}>Waiting On</h2>
        <p className="text-[13px] leading-[18px] text-v2-text-secondary">{ball.waitingFor}.</p>
        {/* A closed case still has guidance: refunds, forfeiture, a post-SPA rejection. */}
        {onWhatToDo ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 self-start px-2 text-[13px]"
            onClick={onWhatToDo}
          >
            <BookOpen aria-hidden="true" />
            What To Do
          </Button>
        ) : null}
      </div>
    )
  }

  const HolderIcon = BALL_HOLDER_ICONS[ball.holder]
  const MoveIcon = NEXT_ACTION_ICONS[next.defaultStep.action]
  const alternative = next.alternativeStep

  return (
    <div className={cn('grid grid-cols-1 gap-5', wide ? 'lg:grid-cols-2' : 'sm:grid-cols-2', className)}>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className={PANEL_LABEL}>Waiting On</h2>
          <p className="flex items-center gap-2 text-[17px] font-medium leading-6 tracking-[-0.01em]">
            <HolderIcon aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
            {holderDetail?.title ?? BALL_HOLDER_LABELS[ball.holder]}
          </p>
          <p className="text-[13px] leading-[18px] text-v2-text-secondary">
            {holderDetail ? holderDetail.detail : `Waiting For ${ball.waitingFor}.`}
          </p>
        </div>
        {ball.stalled ? (
          <div className="flex flex-wrap gap-1.5">
            {summary.stallReasons.map((reason) => (
              <V2StatusPill key={reason} tone="danger">
                {reason}
              </V2StatusPill>
            ))}
          </div>
        ) : (
          <p className="text-[13px] leading-[18px] text-v2-text-muted">
            {summary.daysSinceEvidence === 0
              ? 'Updated Today. Nothing Is Stuck.'
              : `Last Update ${formatDaysLong(summary.daysSinceEvidence)} Ago. Nothing Is Stuck Yet.`}
          </p>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h3 className={PANEL_LABEL}>Next Step</h3>
          <span className="inline-flex items-center gap-2 text-[17px] font-medium leading-6 tracking-[-0.01em]">
            <MoveIcon aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
            {documentStepLabel(next.defaultStep.label, next.defaultStep.document)}
          </span>
          {next.defaultStep.learned && <LearnedByMortar />}
          <OwnerBadge role={ownerRole} name={owner} className="self-start" />
        </div>
        {alternative && addAlternative ? (
          <SuggestionCard suggestion={documentStepLabel(alternative.label, alternative.document)} />
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" onClick={addDefault} disabled={adding !== null || added}>
            <Plus aria-hidden="true" />
            {primaryLabel}
          </Button>
          {alternative && addAlternative ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-8 px-3 text-[13px]"
              onClick={addAlternative}
              disabled={adding !== null || alternativeAdded}
            >
              {alternativeAdded ? 'Task Added' : addingAlternative ? 'Adding…' : 'Use This Action'}
            </Button>
          ) : null}
          {onWhatToDo ? (
            <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-[13px]" onClick={onWhatToDo}>
              <BookOpen aria-hidden="true" />
              What To Do
            </Button>
          ) : null}
          {summary.openTasks > 0 && !added ? (
            <span className="text-[13px] leading-[18px] text-v2-text-muted">
              {summary.openTasks} Open {summary.openTasks === 1 ? 'Task' : 'Tasks'} On This Case
            </span>
          ) : null}
        </div>
      </div>
    </div>
  )
}
