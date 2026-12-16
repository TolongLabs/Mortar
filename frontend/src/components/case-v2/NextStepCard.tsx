import { motion, useReducedMotion } from 'framer-motion'
import type { Ref } from 'react'
import { offersComparison, type Booking, type CaseSummary } from '@mortar/core'
import { ChevronDown } from 'lucide-react'
import { BALL_HOLDER_LABELS } from '@/components/case/ball'
import { LearnedByMortar } from '@/components/case/LearnedByMortar'
import { documentStepLabel } from '@/components/chase/chase'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import type { useWaitingOnTask } from '@/components/bookings/WaitingOn'
import { DESK_OF_PERSONA, DESK_OF_ROLE } from '@/components/people/RoleLabel'
import { RoleBadge } from '@/components/people/StaffIdentity'
import { Button } from '@/components/ui/button'
import { CARD, StatusPill, SuggestionCard } from '@/components/v2/Card'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { PersonInitials, StaffAvatar } from './AssignedTeam'
import { CompareNearbyDialog } from './CompareNearbyDialog'

export type CaseHolder = { title: string; detail: string; name?: string }

export function NextStepCard({
  booking,
  summary,
  task,
  holder,
  onGuidance,
  comparing,
  onComparingChange,
  readings = 0,
  ref
}: {
  booking: Booking
  summary: CaseSummary
  task: ReturnType<typeof useWaitingOnTask>
  holder?: CaseHolder
  onGuidance: () => void
  /** Compare Nearby Projects, which the hero opens too when it is the step. */
  comparing?: boolean
  onComparingChange?: (open: boolean) => void
  /** Readings that wait for this person's check. */
  readings?: number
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
  const waiting = ball.holder ? `Waiting For ${ball.waitingFor}.` : `${ball.waitingFor}.`
  const reasons = ball.stalled ? summary.stallReasons : []
  // Nothing that could block the case is folded away, so what the card does not already say gets its own line.
  const open = (said: string[]) => (ball.holder ? openItems(summary, said) : [])
  const actions = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {offersComparison(summary) && (
          <CompareNearbyDialog booking={booking} open={comparing} onOpenChange={onComparingChange} />
        )}
        {!next.waitingOnNobody && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={task.addDefault}
            disabled={task.added || task.adding !== null}
          >
            {task.primaryLabel}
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
        </div>
      </div>
    </>
  )

  if (mine) {
    const pills = [...reasons, ...open([waiting, ...reasons])]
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
          <p className="text-[15px] leading-[22px]">{waiting}</p>
          {(pills.length > 0 || readings > 0) && (
            <ul className="flex flex-wrap gap-2">
              {pills.map((pill) => (
                <li key={pill}>
                  <StatusPill tone="warning">{pill}</StatusPill>
                </li>
              ))}
              {readings > 0 && (
                <li>
                  <StatusPill tone="info">
                    {readings} {readings === 1 ? 'Reading' : 'Readings'} To Review
                  </StatusPill>
                </li>
              )}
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

  const lines = ball.stalled ? reasons : [waiting]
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
            {[...lines, ...open([holder?.title ?? '', holder?.detail ?? '', ...lines])].map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        </div>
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

/** The papers still missing and the banks still deciding that the card has not said yet. */
function openItems(summary: CaseSummary, said: string[]) {
  const papers = summary.outstandingDocuments.map((document) => DOCUMENT_LABELS[document])
  const deciding = summary.applications
    .filter((entry) => entry.status === 'submitted' || entry.status === 'documents_pending')
    .map((entry) => entry.bank)
  const banks = summary.applications.map((entry) => entry.bank)
  return [
    ...unsaid(papers, papers, said).map((paper) => `${paper} Not Received`),
    ...unsaid(deciding, banks, said).map((bank) => `${bank} Still Deciding`)
  ]
}

/** The names no line carries. A longer name is taken out first, so North Apex Bank does not count as Apex Bank. */
function unsaid(names: string[], known: string[], said: string[]) {
  let text = said.join('\n')
  const found = new Set<string>()
  for (const name of [...known].sort((a, b) => b.length - a.length)) {
    if (!text.includes(name)) continue
    found.add(name)
    text = text.split(name).join('\n')
  }
  return [...new Set(names)].filter((name) => !found.has(name))
}
