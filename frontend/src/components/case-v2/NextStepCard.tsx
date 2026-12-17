import { motion, useReducedMotion } from 'framer-motion'
import type { Ref } from 'react'
import {
  nextAction,
  type NextActionFacts,
  type IsoDate,
  type Booking,
  type BuyerSignals,
  type CaseSummary
} from '@mortar/core'
import { BALL_HOLDER_LABELS } from '@/components/case/ball'
import { doubtChip } from '@/components/case/SignalChips'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import type { useWaitingOnTask } from '@/components/bookings/WaitingOn'
import { DESK_OF_PERSONA, DESK_OF_ROLE } from '@/components/people/RoleLabel'
import { RoleBadge } from '@/components/people/StaffIdentity'
import { Button } from '@/components/ui/button'
import { CARD, StatusPill } from '@/components/v2/Card'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { PersonInitials, StaffAvatar } from './AssignedTeam'
import { aiInstruction, chooseInstruction } from './chooseInstruction'
import { WhatToDo, type WhatToDoAction } from './WhatToDo'

export type CaseHolder = { title: string; detail: string; name?: string }

export function NextStepCard({
  booking,
  summary,
  task,
  holder,
  referenceDate,
  facts,
  onRecordCall,
  onRecordUpdate,
  readings = 0,
  reviewing = false,
  said,
  factsReady,
  suggestionConfidence,
  signals,
  ref
}: {
  booking: Booking
  summary: CaseSummary
  task: ReturnType<typeof useWaitingOnTask>
  holder?: CaseHolder
  /** The desks' today, which the plain action is worked out for. */
  referenceDate: string
  /** The loan offer on the table and the bankers, for the plain action. */
  facts?: NextActionFacts
  /** Opens Record An Update already set to a call with the buyer; absent when this person records nothing. */
  onRecordCall?: () => void
  onRecordUpdate?: () => void
  /** Readings that wait for this person's check. */
  readings?: number
  /** A reading is open for review, so its Confirm is the coral button. */
  reviewing?: boolean
  /** What the buyer said that raised a doubt, already shortened. */
  said?: string
  /** The offers and bankers have been read (or could not be), so the plain action is settled. */
  factsReady?: boolean
  /** How sure Mortar AI is of the move it suggests (0 to 1), to weigh against the rule's. */
  suggestionConfidence?: number
  /** Mortar AI's reading of the buyer's messages, for a visible doubt. */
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
  // The viewer's own move gets a chip; the card itself looks the same for everyone.
  const mine = !next.waitingOnNobody && persona !== 'manager' && DESK_OF_PERSONA[persona] === desk
  const waiting = ball.holder ? `Waiting For ${ball.waitingFor}.` : `${ball.waitingFor}.`
  const reasons = ball.stalled ? summary.stallReasons : []
  // Nothing that could block the case is folded away, so what the card does not already say gets its own line.
  const open = (said: string[]) => (ball.holder ? openItems(summary, said) : [])
  const doubt = doubtChip(signals)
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
  const rule = !next.waitingOnNobody ? nextAction(summary, booking, referenceDate as IsoDate, facts) : null
  // One instruction: the rule's, unless Mortar AI names a different move with more confidence.
  const aiWins =
    rule !== null &&
    alternative !== undefined &&
    suggestionConfidence !== undefined &&
    chooseInstruction(rule, { action: alternative.action, confidence: suggestionConfidence }) === 'ai'
  const reach = booking.buyer.phone.trim() !== '' && alternative?.action === 'call_buyer' ? 'call' : null
  const todo: WhatToDoAction | null =
    aiWins && alternative ? aiInstruction(alternative, suggestionConfidence ?? 0, booking, summary, reach) : rule
  const actions = !next.waitingOnNobody && (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={aiWins ? task.addAlternative : task.addDefault}
        disabled={task.added || task.adding !== null || (aiWins && !task.addAlternative)}
      >
        {task.primaryLabel}
      </Button>
    </div>
  )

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
          {(readings > 0 || doubt) && <ul className="flex flex-wrap gap-2 pt-1">{chips}</ul>}
        </div>
        {!next.waitingOnNobody && (
          <div className="space-y-2">
            <h2 className="text-[13px] leading-[18px] text-v2-text-muted">Owner</h2>
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <StaffAvatar name={owner} desk={desk} size={24} />
              <span>{owner}</span>
              <RoleBadge desk={desk} />
              {mine && <StatusPill tone="neutral">Your Step</StatusPill>}
            </div>
          </div>
        )}
      </div>
      {todo && todo.kind !== 'none' && (
        <WhatToDo
          bookingId={booking.id}
          action={todo}
          onRecordCall={onRecordCall}
          onRecordUpdate={onRecordUpdate}
          quiet={readings > 0 || reviewing}
          firstName={booking.buyer.name.trim().split(/\s+/)[0] ?? 'Buyer'}
          said={said}
          ready={factsReady}
        />
      )}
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
