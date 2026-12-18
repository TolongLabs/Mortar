import { useEffect, useState } from 'react'
import { MessageCircle, Phone } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { fetchSay } from '@/lib/api'
import { cn } from '@/lib/utils'

/** The plain action for this case, from `nextAction`; the fields the card reads. */
export type WhatToDoAction = {
  kind: string
  channel: 'call' | 'whatsapp' | null
  sentence: string
  why: string
  whyKind?: string
  say: string | null
}

/**
 * The plain instruction inside Next Step: why this first, what to do, what to say, and the two ways to record it.
 * The rule line shows at once; Mortar AI's wording replaces it, with its mark, only when the server says it wrote it.
 * A failed read keeps the rule line and shows nothing about the failure.
 */
export function WhatToDo({
  bookingId,
  action,
  onRecordCall,
  onRecordUpdate,
  quiet = false,
  firstName,
  said,
  ready = true
}: {
  bookingId: string
  action: WhatToDoAction
  onRecordCall?: () => void
  onRecordUpdate?: () => void
  /** A reading waits for a check, so its button is the one coral one and the record buttons stay secondary. Otherwise Record The Call is coral for a call, and Record An Update is coral when there is no call to record. */
  quiet?: boolean
  /** The buyer's first name, for the Call and WhatsApp buttons. */
  firstName: string
  /** What the buyer actually said, when the reason is their doubt. */
  said?: string
  /** The case's offers and bankers have been read, so the rule line will not change again on load. */
  ready?: boolean
}) {
  const [ai, setAi] = useState<{ key: string; say: string } | null>(null)
  // One read per rule line: it is asked for once the facts are in, and again only when the rule line itself changes.
  const key = `${bookingId}:${action.say}`
  // The buyer's buttons only when the step reaches the buyer: a silent bank is a call to the banker.
  const toBuyer = action.channel !== null && action.kind !== 'bank'
  const wantsSay = action.say !== null && ready
  useEffect(() => {
    if (!wantsSay) return
    let current = true
    Promise.resolve()
      .then(() => fetchSay(bookingId))
      .then((r) => current && r.source === 'ai' && r.say && setAi({ key, say: r.say }))
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [bookingId, key, wantsSay])
  const aiSay = ai?.key === key ? ai.say : null
  const say = aiSay ?? action.say
  // "Send the papers to a bank" is done on the flow page, so that is the main button; recording comes second.
  const sendsPapers = action.kind === 'documents' && action.whyKind !== 'papers_missing'
  const Channel = action.channel === 'whatsapp' ? MessageCircle : Phone
  return (
    <section aria-label="What To Do" className="mt-1 grid gap-3 border-t border-v2-hairline pt-4">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <p className="text-[11px] font-semibold tracking-[0.08em] text-v2-text-secondary uppercase">What To Do</p>
        <span className="rounded-full bg-v2-warning-bg px-2.5 py-0.5 text-[12px] leading-4 font-medium text-v2-warning-fg">
          {action.why}
        </span>
        {action.channel && (
          <span className="inline-flex items-center gap-1 rounded-full bg-v2-neutral-bg px-2.5 py-0.5 text-[12px] leading-4 font-medium text-v2-neutral-fg">
            <Channel aria-hidden="true" className="size-3.5" />
            {action.channel === 'whatsapp' ? 'WhatsApp' : 'Call'}
          </span>
        )}
      </div>
      <p className="max-w-[46ch] text-[19px] leading-[1.35] font-semibold">{action.sentence}</p>
      {action.whyKind === 'buyer_doubt' && said && (
        <p className="text-[14px] leading-5 text-v2-text-secondary wrap-anywhere">
          <span className="font-medium text-v2-text">What they said:</span> {said}
        </p>
      )}
      {say && (
        <figure className="grid gap-1 rounded-v2-md bg-v2-surface-muted p-3">
          <figcaption className="flex flex-wrap items-center justify-between gap-2 text-[12px] leading-4 text-v2-text-secondary">
            <span>What to say</span>
            {aiSay && <span className={cn('font-medium text-v2-link')}>Mortar AI wrote this</span>}
          </figcaption>
          <blockquote className="text-[14px] leading-5 wrap-anywhere">{say}</blockquote>
        </figure>
      )}
      {(onRecordCall || onRecordUpdate) && (
        <div className="flex flex-wrap items-center gap-2">
          {sendsPapers && (
            <Button asChild variant={quiet ? 'secondary' : 'accent'}>
              <Link to={`/bookings/${encodeURIComponent(bookingId)}/flow`}>Send Papers To Banks</Link>
            </Button>
          )}
          {onRecordCall && toBuyer && action.channel === 'call' && (
            <Button
              type="button"
              variant={quiet ? 'secondary' : 'accent'}
              onClick={onRecordCall}
              aria-haspopup="dialog"
            >
              Record The Call
            </Button>
          )}
          {toBuyer && (
            <>
              <Button asChild variant="secondary">
                <a
                  href={`/api/bookings/${encodeURIComponent(bookingId)}/call`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Call {firstName}
                </a>
              </Button>
              {action.kind !== 'ai' && (
                <Button asChild variant="secondary">
                  <a
                    href={`/api/bookings/${encodeURIComponent(bookingId)}/whatsapp?kind=say`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    WhatsApp {firstName}
                  </a>
                </Button>
              )}
            </>
          )}
          {onRecordUpdate && (
            <Button
              type="button"
              variant={quiet || (toBuyer && action.channel === 'call') || sendsPapers ? 'secondary' : 'accent'}
              onClick={onRecordUpdate}
              aria-haspopup="dialog"
            >
              Record An Update
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
