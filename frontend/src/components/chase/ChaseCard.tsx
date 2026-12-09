/**
 * Chase row: one stalled live booking in Today's worklist.
 *
 * Read across, it answers three questions in order: which booking (unit, buyer
 * and ID, which open the case panel), what blocks it (the first specific
 * reason, with the generic "No Update For N Days" set quietly when it is the
 * only one), and what to do next (the rule-based step from `ballInCourt` and
 * the desk that owns it). Every fact, every blocker, Mortar AI's alternative
 * when it differs, Ask Mortar AI Again and Open Case sit one click away under
 * Details.
 *
 * Create Tasks and Ask Mortar AI Again run from the bulk-action island rather
 * than inside the row. When Mortar AI's cached answer names a different move,
 * it stays inside Details as one muted line with Use This Action, a per-case
 * choice.
 */

import { useState } from 'react'
import type { Booking, CaseSummary, Task } from '@mortar/core'
import { RiskChip, STAGE_LABELS, formatDate, formatRm } from '@/components/case'
import { DESK_LABELS, DESK_OF_ROLE, RoleLabel } from '@/components/people/RoleLabel'
import type { NextStep } from '@/components/case/nextStep'
import { StatusPill } from '@/components/ui/status-pill'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { ReadingsToReviewLink } from '@/components/bookings/MessagesPanel'
import { blockerIcon, documentStepLabel } from './chase'
import { headlineBlocker } from './today'
import { ClockPill, RowBlocker, RowDetails, RowIdentity, WorklistRow, daysTitle } from './worklist'

/** Days without a confirmed update before a row calls itself overdue. */
const OVERDUE_DAYS = 10

const TEXT_LINK_BUTTON =
  'relative rounded-sm font-medium text-foreground underline underline-offset-4 outline-none after:absolute after:-inset-y-[3px] after:inset-x-0 hover:text-link focus-visible:ring-2 focus-visible:ring-ring disabled:text-disabled-foreground'

export function ChaseCard({
  tourTarget,
  actionsTarget,
  quickViewTarget,
  selected,
  onToggleSelected,
  booking,
  summary,
  step,
  alternativeStep,
  openTask = null,
  otherOpen = 0,
  suggesting,
  creating,
  readingsToReview,
  onInspect,
  onSuggest,
  onCreateTask
}: {
  booking: Booking
  summary: CaseSummary
  /** The case's one next step, from `nextStepFor`. */
  step: NextStep
  /** Mortar AI's differing move, when there is one. */
  alternativeStep?: NextStep
  /** The open task that already covers `step`. */
  openTask?: Task | null
  /** Open tasks for a different step; they do not cover this one. */
  otherOpen?: number
  selected?: boolean
  onToggleSelected?: () => void
  suggesting?: boolean
  creating?: boolean
  /** Mortar AI readings of this case still waiting for review. */
  readingsToReview?: number
  tourTarget?: string
  actionsTarget?: string
  quickViewTarget?: string
  /** Opens the case's case panel over the worklist. */
  onInspect: () => void
  onSuggest: () => void
  /** Raises the task for the step the person picked. */
  onCreateTask: (step: NextStep) => void
}) {
  const headline = headlineBlocker(summary.stallReasons)
  const overdue = !openTask && summary.daysSinceEvidence >= OVERDUE_DAYS
  const highRisk = summary.risk.level === 'high'
  const [expanded, setExpanded] = useState(false)

  return (
    <WorklistRow
      testId={`chase-card-${booking.id}`}
      label={`${booking.unit} · ${booking.buyer.name}`}
      tourTarget={tourTarget}
      checkboxTourTarget={actionsTarget}
      selected={selected}
      onToggleSelected={onToggleSelected}
      selectable={!openTask}
      expanded={expanded}
      onToggleExpanded={() => setExpanded((v) => !v)}
      identity={<RowIdentity booking={booking} onInspect={onInspect} tourTarget={quickViewTarget} />}
      blocker={
        <RowBlocker
          icon={blockerIcon(summary.stallReasons, step.document)}
          text={headline?.text ?? 'No Stall Recorded'}
          generic={headline?.generic ?? true}
          pills={
            overdue || highRisk || readingsToReview ? (
              <>
                <ReadingsToReviewLink bookingId={booking.id} count={readingsToReview} />
                {overdue ? (
                  <ClockPill
                    tone="danger"
                    label={`Overdue ${daysTitle(summary.daysSinceEvidence)}`}
                    clock={`${summary.daysSinceEvidence} days without an update. This is not a task deadline.`}
                  />
                ) : null}
                {highRisk ? <RiskChip risk={summary.risk} /> : null}
              </>
            ) : null
          }
        />
      }
      action={
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-medium leading-5 text-foreground">
              {documentStepLabel(step.label, step.document)}
            </span>
            <RoleLabel desk={DESK_OF_ROLE[step.ownerRole]} />
          </span>
          {openTask ? (
            <p className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
              <StatusPill tone="info" className="shrink-0">
                Task Open
              </StatusPill>
              <span className="truncate">
                Due {formatDate(openTask.dueOn)} · {openTask.ownerName}
              </span>
            </p>
          ) : otherOpen > 0 ? (
            <span className="text-[13px] text-muted-foreground">
              {otherOpen} Other {otherOpen === 1 ? 'Task' : 'Tasks'} Open
            </span>
          ) : null}
        </div>
      }
      details={
        expanded ? (
          <RowDetails
            facts={[
              { label: 'Stage', value: STAGE_LABELS[summary.stage] },
              { label: 'Booking Age', value: daysTitle(summary.bookingAgeDays), numeric: true },
              { label: 'Last Update', value: `${daysTitle(summary.daysSinceEvidence)} Ago`, numeric: true },
              { label: 'Booking Value', value: formatRm(booking.priceRm), numeric: true },
              { label: 'Financing Risk', value: <RiskChip risk={summary.risk} /> }
            ]}
            blockers={summary.stallReasons}
            step={
              <div className="flex flex-col items-start gap-1.5">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium text-foreground">{documentStepLabel(step.label, step.document)}</span>
                  <RoleLabel desk={DESK_OF_ROLE[step.ownerRole]} />
                </span>
                {openTask ? (
                  <span className="text-muted-foreground">
                    Task Open · Due {formatDate(openTask.dueOn)} · {openTask.ownerName}
                  </span>
                ) : null}
                {alternativeStep ? (
                  <p className="text-[13px] leading-[18px] text-muted-foreground">
                    Mortar AI Suggests {documentStepLabel(alternativeStep.label, alternativeStep.document)} ·{' '}
                    {DESK_LABELS[DESK_OF_ROLE[alternativeStep.ownerRole]]} ·{' '}
                    <button
                      type="button"
                      aria-label={`Use This Action For ${booking.unit}`}
                      disabled={creating}
                      onClick={() => onCreateTask(alternativeStep)}
                      className={TEXT_LINK_BUTTON}
                    >
                      {creating ? 'Creating…' : 'Use This Action'}
                    </button>
                  </p>
                ) : null}
                <TooltipProvider delayDuration={300}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label={`Ask Mortar AI Again For ${booking.unit}`}
                        disabled={suggesting}
                        onClick={onSuggest}
                        className={TEXT_LINK_BUTTON}
                      >
                        {suggesting ? 'Asking Mortar AI…' : 'Ask Mortar AI Again'}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top">
                      {suggesting ? 'Asking Mortar AI…' : 'Ask Mortar AI again. Mortar AI checked earlier.'}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
                <button type="button" onClick={onInspect} className={TEXT_LINK_BUTTON}>
                  Open Case
                </button>
              </div>
            }
          />
        ) : null
      }
    />
  )
}
