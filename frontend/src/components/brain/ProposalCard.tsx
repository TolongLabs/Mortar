/** One change Mortar AI proposes: what, on which booking, and the person's answer to it. */
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import type { AssistantAction } from '@/lib/api'
import type { Decision } from './chatSessions'
import { useExpired } from './useExpired'

const OUTCOME = { approved: 'Approved', dismissed: 'Dismissed', expired: 'Expired', failed: 'Failed' }

export function ProposalCard({
  action,
  decision,
  stale,
  onDecide,
  onNavigate
}: {
  action: AssistantAction
  decision?: Decision
  /** A later question replaced this proposal. */
  stale: boolean
  onDecide: (decision: 'approve' | 'cancel') => void
  onNavigate?: () => void
}) {
  const expired = useExpired(action.expiresAt) || stale
  const state = decision?.state ?? (expired ? 'expired' : 'open')
  const reason = decision?.reason ?? (state === 'expired' ? 'This action expired. Ask again.' : undefined)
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
    <div className="flex flex-col gap-2 rounded-v2-md border border-v2-hairline bg-v2-surface p-3 text-[14px] leading-5 text-v2-text">
      <p className="break-words">Mortar AI wants to: {action.summary}</p>
      <Link
        to={`/bookings/${action.bookingId}`}
        onClick={onNavigate}
        className="self-start font-v2-mono text-[13px] text-v2-link underline"
      >
        {action.bookingId}
      </Link>
      {state === 'open' ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => decide('approve')}>
            Approve
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => decide('cancel')}>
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
