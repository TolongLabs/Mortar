import { motion, useReducedMotion } from 'framer-motion'
import type { Booking, CaseSummary } from '@mortar/core'
import { ChevronDown } from 'lucide-react'
import { BALL_HOLDER_LABELS } from '@/components/case/ball'
import { documentStepLabel } from '@/components/chase/chase'
import type { useWaitingOnTask } from '@/components/bookings/WaitingOn'
import { DESK_OF_ROLE } from '@/components/people/RoleLabel'
import { RoleBadge } from '@/components/people/StaffIdentity'
import { CARD, SMALL_GHOST, SMALL_SECONDARY, SuggestionCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { PersonInitials, StaffAvatar } from './AssignedTeam'

export type CaseHolder = { title: string; detail: string; name?: string }

export function NextStepCard({
  booking,
  summary,
  task,
  holder,
  onRecord,
  onGuidance
}: {
  booking: Booking
  summary: CaseSummary
  task: ReturnType<typeof useWaitingOnTask>
  holder?: CaseHolder
  onRecord?: () => void
  onGuidance: () => void
}) {
  const reduce = useReducedMotion()
  const { ball, next, owner, ownerRole } = task
  const desk = DESK_OF_ROLE[ownerRole]
  const alternative = next.alternativeStep
  const person = holder?.name ?? (ball.holder === 'buyer' ? booking.buyer.name : undefined)

  return (
    <motion.section
      data-tour="case-status"
      aria-label="Case Next Step"
      initial={{ opacity: 0, y: reduce ? 0 : 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] }}
      className={cn(CARD, 'flex min-w-0 flex-col justify-between gap-5 p-6')}
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-8">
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
        </div>
        {!next.waitingOnNobody && (
          <div className="space-y-2">
            <h2 className="text-[13px] leading-[18px] text-v2-text-muted">Next Step</h2>
            <p className="text-[17px] font-medium leading-6">
              {documentStepLabel(next.defaultStep.label, next.defaultStep.document)}
            </p>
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
      <div className="flex flex-wrap items-center gap-2">
        {!next.waitingOnNobody && (
          <button
            type="button"
            className={SMALL_SECONDARY}
            onClick={task.addDefault}
            disabled={task.added || task.adding !== null}
          >
            {task.primaryLabel}
          </button>
        )}
        <div role="group" aria-label="Secondary Actions" className="flex flex-wrap gap-1">
          {!next.waitingOnNobody && task.addAlternative && (
            <button type="button" className={SMALL_GHOST} onClick={task.addAlternative} disabled={task.adding !== null}>
              {task.addingAlternative ? 'Adding…' : 'Use This Action'}
            </button>
          )}
          <button type="button" className={SMALL_GHOST} onClick={onGuidance} aria-haspopup="dialog">
            What To Do <ChevronDown aria-hidden="true" className="size-4" />
          </button>
          {onRecord && (
            <button type="button" className={SMALL_GHOST} onClick={onRecord} aria-haspopup="dialog">
              Record An Update
            </button>
          )}
        </div>
      </div>
    </motion.section>
  )
}
