/** One change Mortar AI proposes: what, for whom, on which booking, and the person's answer to it. */
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { formatDate } from '@/components/case/format'
import { DateField } from '@/components/bookings/DateField'
import { Button } from '@/components/ui/button'
import type { AssistantAction } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { Decision, DueState } from './chatSessions'
import { useExpired } from './useExpired'

const OUTCOME = { approved: 'Approved', dismissed: 'Dismissed', expired: 'Expired', failed: 'Failed' }

/** One entry of the line under the title; the labels are read out, and the layout shows the rest. */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    // The dot follows its entry, so a wrapped line never starts with one.
    <div className="flex [&:not(:last-child)]:after:px-1.5 [&:not(:last-child)]:after:content-['·']">
      <dt className="sr-only">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

export function ProposalCard({
  action,
  unit,
  today,
  decision,
  due,
  stale,
  onChangeDue,
  onDecide,
  onNavigate
}: {
  action: AssistantAction
  unit?: string
  today?: string
  decision?: Decision
  due?: DueState
  /** A later question replaced this proposal. */
  stale: boolean
  onChangeDue?: (dueOn: string) => void
  onDecide: (decision: 'approve' | 'cancel') => void
  onNavigate?: () => void
}) {
  const expired = useExpired(action.expiresAt) || stale
  const state = decision?.state ?? (expired ? 'expired' : 'open')
  const reason = decision?.reason ?? (state === 'expired' ? 'This action expired. Ask again.' : undefined)
  const waiting = state === 'open' || state === 'saving'
  const savingDue = !!due?.saving
  const canEditDue =
    state === 'open' && action.kind === 'propose_add_task' && !!action.dueOn && !!today && !!onChangeDue
  // The clicked button goes away, so the keyboard lands on the outcome instead of the top of the page.
  const clicked = useRef(false)
  const outcome = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!clicked.current || !outcome.current) return
    clicked.current = false
    outcome.current.focus()
  }, [state])
  const decide = (choice: 'approve' | 'cancel') => {
    clicked.current = true
    onDecide(choice)
  }
  return (
    <div
      data-proposal=""
      data-tour="proposal-card"
      className={cn(
        'flex flex-col gap-3.5 rounded-v2-lg px-5 py-[18px] text-[14px] leading-5 text-v2-text',
        // Lavender says a person is still being waited for.
        waiting ? 'bg-v2-tint-lavender' : 'border border-v2-hairline bg-v2-surface'
      )}
    >
      <div className="flex flex-col gap-1">
        <p className="text-[17px] font-medium leading-6 tracking-[-0.01em] [overflow-wrap:anywhere]">{action.title}</p>
        <dl className="flex flex-wrap gap-y-1.5 text-[13px] leading-[18px] text-v2-text-secondary">
          {action.owner && <Fact label="For">{action.owner}</Fact>}
          <Fact label="Booking">
            <Link
              to={`/bookings/${action.bookingId}`}
              onClick={onNavigate}
              className="rounded-v2-sm font-v2-mono underline outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
            >
              {action.bookingId}
            </Link>
            {unit && ` · ${unit}`}
          </Fact>
          {action.dueOn && (
            <Fact label="Date">
              {canEditDue ? (
                <DateField
                  id={`due-${action.id}`}
                  label="Due"
                  value={action.dueOn}
                  min={today}
                  today={today}
                  inline
                  disabled={savingDue}
                  onChange={(next) => {
                    if (next !== action.dueOn) onChangeDue(next)
                  }}
                />
              ) : (
                `Due ${formatDate(action.dueOn)}`
              )}
            </Fact>
          )}
        </dl>
      </div>
      {state === 'open' && due?.error && (
        <p role="alert" className="text-[13px] leading-[18px] text-v2-danger-fg">
          {due.error}
        </p>
      )}
      {state === 'open' ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            data-tour="proposal-approve"
            className="rounded-full"
            disabled={savingDue}
            aria-busy={savingDue}
            onClick={() => decide('approve')}
          >
            Approve
          </Button>
          <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => decide('cancel')}>
            Dismiss
          </Button>
        </div>
      ) : state === 'saving' ? (
        <p>Saving…</p>
      ) : (
        <div ref={outcome} tabIndex={-1} className="outline-none">
          <p className="font-medium">{OUTCOME[state]}</p>
          {reason && <p className={state === 'failed' ? 'text-v2-danger-fg' : 'text-v2-text-secondary'}>{reason}</p>}
        </div>
      )}
    </div>
  )
}
