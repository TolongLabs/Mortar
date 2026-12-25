/** The plain instruction as Do This Now: who to reach and why, the ways to reach them, and where to record the answer. */
import type { ComponentProps } from 'react'
import { MessageCircle, Phone } from 'lucide-react'
import type { OwnerRole } from '@mortar/core'
import { asHeadline } from '@/components/flow/stepWords'
import { Button } from '@/components/ui/button'
import { StepCard } from './StepCard'
import type { WhatToDoAction } from './WhatToDo'
import { WhatToSay } from './WhatToSay'

/** "Call Kelvin at Apex Bank: no answer for 10 days. Ask for a date." is a headline and the line under it. */
export function splitInstruction(sentence: string, why: string): { headline: string; sub: string } {
  const at = sentence.indexOf(': ')
  if (at < 0) return { headline: asHeadline(sentence), sub: `${why}.` }
  const rest = sentence.slice(at + 2)
  return { headline: asHeadline(sentence.slice(0, at)), sub: rest.charAt(0).toUpperCase() + rest.slice(1) }
}

export function TellStep({
  bookingId,
  action,
  owner,
  firstName,
  said,
  saidBy,
  ready,
  hint,
  onRecordCall,
  onRecordUpdate,
  task,
  frame
}: {
  bookingId: string
  action: WhatToDoAction
  owner: { name: string; role: OwnerRole; mine: boolean } | null
  firstName: string
  /** What the buyer said that raised a doubt. */
  said?: string
  saidBy: string
  /** The case's offers and bankers are read, so the wording will not change again. */
  ready: boolean
  hint?: string
  onRecordCall?: () => void
  onRecordUpdate?: () => void
  /** Add Task, or a Manager's Request Follow-Up. */
  task: { label: string; onClick?: () => void; busy: boolean } | null
  frame: Pick<ComponentProps<typeof StepCard>, 'more' | 'ref' | 'className'>
}) {
  const { headline, sub } = splitInstruction(action.sentence, action.why)
  const main = owner?.mine ? 'accent' : 'primary'
  const toBuyer = action.channel !== null && action.kind !== 'bank'
  const base = `/api/bookings/${encodeURIComponent(bookingId)}`
  const link = (channel: 'call' | 'whatsapp', lead: boolean) => (
    <Button key={channel} asChild variant={lead ? main : 'secondary'}>
      <a
        href={channel === 'call' ? `${base}/call` : `${base}/whatsapp?kind=say`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {channel === 'call' ? <Phone aria-hidden="true" /> : <MessageCircle aria-hidden="true" />}
        {channel === 'call' ? 'Call' : 'WhatsApp'} {firstName}
      </a>
    </Button>
  )
  // Mortar AI's own move carries no wording, so its WhatsApp link would open empty.
  const ways = toBuyer
    ? action.channel === 'whatsapp'
      ? [link('whatsapp', true), link('call', false)]
      : [link('call', true), ...(action.kind === 'ai' ? [] : [link('whatsapp', false)])]
    : []
  const record =
    toBuyer && action.channel === 'call' && onRecordCall
      ? { label: 'Record The Call', onClick: onRecordCall }
      : onRecordUpdate && {
          label: action.kind === 'bank' ? 'Record The Answer' : 'Record An Update',
          onClick: onRecordUpdate
        }
  return (
    <StepCard
      {...frame}
      owner={owner}
      headline={headline}
      sub={sub}
      hint={hint}
      actions={
        <>
          {ways}
          {record && (
            <Button
              type="button"
              variant={ways.length ? 'secondary' : main}
              onClick={record.onClick}
              aria-haspopup="dialog"
            >
              {record.label}
            </Button>
          )}
          {action.say && ready && (
            <WhatToSay
              key={action.say}
              bookingId={bookingId}
              rule={action.say}
              ask
              sendHref={toBuyer ? `${base}/whatsapp?kind=say` : null}
              lead={false}
            />
          )}
          {task && (
            <Button type="button" variant="ghost" disabled={task.busy || !task.onClick} onClick={task.onClick}>
              {task.label}
            </Button>
          )}
        </>
      }
    >
      {said && (
        <figure className="space-y-1 rounded-v2-md bg-v2-surface-muted px-4 py-3">
          <blockquote className="text-[15px] leading-[22px] wrap-anywhere">{said}</blockquote>
          <figcaption className="text-[12px] leading-4 text-v2-text-secondary">{saidBy}</figcaption>
        </figure>
      )}
    </StepCard>
  )
}
