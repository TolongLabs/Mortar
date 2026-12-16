import { motion, useReducedMotion } from 'framer-motion'
import type { Ref } from 'react'
import {
  followUpRecipient,
  offersComparison,
  papersRequestDraft,
  type BuyerSignals,
  type FollowUpInput,
  type UsualPaper
} from '@mortar/core'
import { ChevronDown } from 'lucide-react'
import { BALL_HOLDER_LABELS } from '@/components/case/ball'
import { formatRm } from '@/components/case/format'
import { LearnedByMortar } from '@/components/case/LearnedByMortar'
import { doubtChip } from '@/components/case/SignalChips'
import { documentStepLabel } from '@/components/chase/chase'
import type { useWaitingOnTask } from '@/components/bookings/WaitingOn'
import { DESK_OF_PERSONA, DESK_OF_ROLE } from '@/components/people/RoleLabel'
import { RoleBadge } from '@/components/people/StaffIdentity'
import { Button } from '@/components/ui/button'
import { CARD, StatusPill, SuggestionCard } from '@/components/v2/Card'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { PersonInitials, StaffAvatar } from './AssignedTeam'
import { CompareNearbyDialog } from './CompareNearbyDialog'
import { CopyMessageDialog } from './CopyMessageDialog'

export type CaseHolder = { title: string; detail: string; name?: string }

export function NextStepCard({
  booking,
  summary,
  applications,
  task,
  holder,
  onRecord,
  onGuidance,
  readings = 0,
  papers = [],
  signals = null,
  ref
}: FollowUpInput & {
  task: ReturnType<typeof useWaitingOnTask>
  holder?: CaseHolder
  onRecord?: () => void
  onGuidance: () => void
  /** Readings that wait for this person's check. */
  readings?: number
  /** The usual papers: what is still needed decides whether Ask For All Missing shows. */
  papers?: UsualPaper[]
  /** The buyer's reading, for a visible doubt. */
  signals?: BuyerSignals | null
  /** Takes focus after a reading is confirmed, so the new step is the next thing seen. */
  ref?: Ref<HTMLElement>
}) {
  const reduce = useReducedMotion()
  const { ball, next, owner, ownerRole } = task
  const desk = DESK_OF_ROLE[ownerRole]
  const alternative = next.alternativeStep
  const person = holder?.name ?? (ball.holder === 'buyer' ? booking.buyer.name : undefined)
  const { persona } = usePersona()
  // The viewer's own move: the lavender, single-column card the Case frames draw for the person who owns the step.
  const mine = !next.waitingOnNobody && persona !== 'manager' && DESK_OF_PERSONA[persona] === desk
  const step = documentStepLabel(next.defaultStep.label, next.defaultStep.document)
  const manager = persona === 'manager'
  const doubt = persona === 'legal-admin' ? null : doubtChip(signals)
  const needed = papers.filter((paper) => paper.state === 'needed').map((paper) => paper.document)
  const canAsk = (persona === 'sales-admin' || persona === 'loan-admin') && needed.length > 0
  const followUp = followUpRecipient({ booking, summary, applications })
  const askFirst = needed.length > 0 ? papersRequestDraft(booking, needed, 'en') : null
  const askDrafts =
    canAsk && askFirst ? { en: askFirst.text, ms: papersRequestDraft(booking, needed, 'ms')?.text ?? '' } : null
  const buyer = { to: 'buyer', name: booking.buyer.name.trim().split(/\s+/)[0] } as const
  // One main button: Ask For All Missing, else Request Follow-Up for a Manager, else Add Task.
  const primary = askDrafts ? 'ask' : manager && followUp ? 'follow-up' : 'task'
  const taskLabel = task.added ? 'Task Added' : task.addingDefault ? 'Adding…' : 'Add Task'
  const chips = (
    <>
      {readings > 0 && (
        <li>
          <StatusPill tone="info">
            {readings} {readings === 1 ? 'Reading' : 'Readings'} To Review
          </StatusPill>
        </li>
      )}
      {doubt && (
        <li>
          <StatusPill tone={doubt.tone}>{doubt.label}</StatusPill>
        </li>
      )}
    </>
  )
  const actions = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {offersComparison(summary) && <CompareNearbyDialog booking={booking} />}
        {askDrafts && (
          <CopyMessageDialog
            booking={booking}
            summary={summary}
            applications={applications}
            drafts={askDrafts}
            recipient={buyer}
            triggerLabel="Ask For All Missing"
            whatsApp={{ bookingId: booking.id, kind: 'papers', maskedPhone: booking.buyer.phone }}
            primary
            tour={!followUp}
          />
        )}
        {primary === 'follow-up' && (
          <CopyMessageDialog
            booking={booking}
            summary={summary}
            applications={applications}
            triggerLabel="Request Follow-Up"
            whatsApp={{ bookingId: booking.id, kind: 'followup', maskedPhone: booking.buyer.phone }}
            primary
          />
        )}
        {!next.waitingOnNobody && (
          <Button
            type="button"
            variant={primary === 'task' ? 'default' : 'secondary'}
            size="sm"
            className={primary === 'task' ? 'bg-v2-accent text-v2-on-accent hover:bg-v2-accent-hover' : undefined}
            onClick={task.addDefault}
            disabled={task.added || task.adding !== null}
          >
            {taskLabel}
          </Button>
        )}
        <div role="group" aria-label="Secondary Actions" className="flex flex-wrap gap-1">
          {!next.waitingOnNobody && task.addAlternative && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={task.addAlternative}
              disabled={task.adding !== null}
            >
              {task.addingAlternative ? 'Adding…' : 'Use This Action'}
            </Button>
          )}
          <Button type="button" variant="ghost" size="sm" onClick={onGuidance} aria-haspopup="dialog">
            What To Do <ChevronDown aria-hidden="true" className="size-4" />
          </Button>
          {onRecord && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-tour="case-record-update"
              onClick={onRecord}
              aria-haspopup="dialog"
            >
              Record An Update
            </Button>
          )}
          {primary !== 'follow-up' && (
            <CopyMessageDialog
              booking={booking}
              summary={summary}
              applications={applications}
              whatsApp={{ bookingId: booking.id, kind: 'followup', maskedPhone: booking.buyer.phone }}
            />
          )}
        </div>
      </div>
    </>
  )

  if (mine) {
    return (
      <motion.section
        ref={ref}
        tabIndex={-1}
        data-tour="case-status"
        aria-label="Case Next Step"
        initial={{ opacity: 0, y: reduce ? 0 : 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] }}
        className={cn(CARD, 'flex min-w-0 flex-col outline-none gap-5 border-transparent bg-v2-tint-lavender p-6')}
      >
        <h2 className="text-[17px] font-medium leading-6 tracking-[-0.01em]">Next Step</h2>
        <div className="space-y-2">
          <p className="text-[12px] leading-4 text-v2-text-muted">Waiting On</p>
          <p className="text-[15px] leading-[22px]">
            {ball.holder ? `Waiting For ${ball.waitingFor}.` : `${ball.waitingFor}.`}
          </p>
          {(ball.stalled || readings > 0 || doubt) && (
            <ul className="flex flex-wrap gap-2">
              {ball.stalled &&
                summary.stallReasons.map((reason) => (
                  <li key={reason}>
                    <StatusPill tone="warning">{reason}</StatusPill>
                  </li>
                ))}
              {chips}
            </ul>
          )}
        </div>
        <span aria-hidden="true" className="h-px w-full bg-v2-hairline" />
        <div className="space-y-3">
          <p className="text-[12px] leading-4 text-v2-text-muted">Next Step</p>
          <p className="text-[30px] leading-[34px] tracking-[-0.04em]">{step}</p>
          {next.defaultStep.learned && <LearnedByMortar />}
          <div className="flex flex-wrap items-center gap-2 text-[14px] font-medium">
            <StaffAvatar name={owner} desk={desk} size={32} />
            <span>{owner}</span>
            <RoleBadge desk={desk} className="bg-transparent" />
          </div>
          {alternative && (
            <SuggestionCard
              suggestion={documentStepLabel(alternative.label, alternative.document)}
              className="gap-1 bg-transparent p-0 [&_span]:inline-flex [&_span]:text-v2-text-secondary"
            />
          )}
        </div>
        {actions}
      </motion.section>
    )
  }

  return (
    <motion.section
      ref={ref}
      tabIndex={-1}
      data-tour="case-status"
      aria-label="Case Next Step"
      initial={{ opacity: 0, y: reduce ? 0 : 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] }}
      className={cn(CARD, 'flex min-w-0 flex-col outline-none justify-between gap-5 p-6')}
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-8">
        {manager ? (
          <div className="space-y-2">
            <dl className="space-y-2 text-[13px] leading-[18px]">
              {[
                ['Stuck On', ball.stalled ? summary.stallReasons.join(', ') : `${ball.waitingFor}.`],
                ['Held By', holder?.title ?? (ball.holder ? BALL_HOLDER_LABELS[ball.holder] : 'Nobody')],
                ['Days', summary.daysSinceEvidence],
                ['Price', formatRm(booking.priceRm)]
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="shrink-0 whitespace-nowrap text-v2-text-muted">{label}</dt>
                  <dd className="min-w-0 text-right">{value}</dd>
                </div>
              ))}
            </dl>
            {(readings > 0 || doubt) && <ul className="flex flex-wrap justify-end gap-2 pt-1">{chips}</ul>}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[13px] leading-[18px] text-v2-text-muted">Waiting On</p>
            <p className="text-[17px] font-medium leading-6">
              {holder?.title ?? (ball.holder ? BALL_HOLDER_LABELS[ball.holder] : 'Nobody')}
            </p>
            {holder?.detail || person ? (
              <div className="flex items-center gap-2 text-[13px] text-v2-text-secondary">
                {person && <PersonInitials name={person} size={24} />}
                <span>{holder?.detail ?? person}</span>
              </div>
            ) : null}
            <div className="space-y-1 text-[13px] leading-[18px] text-v2-text-secondary">
              {(ball.stalled
                ? summary.stallReasons
                : [ball.holder ? `Waiting For ${ball.waitingFor}.` : `${ball.waitingFor}.`]
              ).map((reason) => (
                <p key={reason}>{reason}</p>
              ))}
            </div>
            {(readings > 0 || doubt) && <ul className="flex flex-wrap gap-2 pt-1">{chips}</ul>}
          </div>
        )}
        {!next.waitingOnNobody && (
          <div className="space-y-2">
            <h2 className="text-[13px] leading-[18px] text-v2-text-muted">Next Step</h2>
            <p className="text-[17px] font-medium leading-6">{step}</p>
            {next.defaultStep.learned && <LearnedByMortar />}
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <StaffAvatar name={owner} desk={desk} size={24} />
              <span>{owner}</span>
              <RoleBadge desk={desk} />
            </div>
            {alternative && (
              <SuggestionCard
                suggestion={documentStepLabel(alternative.label, alternative.document)}
                className="gap-1 bg-transparent p-0 [&_span]:inline-flex [&_span]:text-v2-text-secondary"
              />
            )}
          </div>
        )}
      </div>
      {actions}
    </motion.section>
  )
}
