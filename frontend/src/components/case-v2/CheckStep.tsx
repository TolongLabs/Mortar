/** A reading or an uploaded paper that waits for a person, checked in place: what came in, what it would record, and the decision. */
import { Check, FileText } from 'lucide-react'
import type { CaseEvent, LoanApplication, Message } from '@mortar/core'
import { ProposalDecision, useMessageReview } from '@/components/bookings/MessagesPanel'
import { checkQuestion } from '@/components/flow/stepWords'
import { formatDate } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { StepCard } from './StepCard'
import type { ComponentProps } from 'react'

export type ToCheck =
  | {
      kind: 'reading'
      /** Mortar AI is not sure of it. */ unsure: boolean
      id: string
      at: string
      message: Message
      proposal: CaseEvent
    }
  | { kind: 'paper'; id: string; at: string; event: CaseEvent }

const CHANNEL: Record<string, string> = { email: 'Email', whatsapp: 'WhatsApp' }

export function CheckStep({
  item,
  others,
  applications,
  reviewer,
  bookingDate,
  referenceDate,
  onChanged,
  onConfirmed,
  frame
}: {
  item: ToCheck
  /** How many more wait behind this one. */
  others: number
  applications: LoanApplication[]
  reviewer: string
  bookingDate: string
  referenceDate: string
  onChanged: () => Promise<void>
  onConfirmed: (eventId: string) => void
  frame: Pick<ComponentProps<typeof StepCard>, 'more' | 'ref' | 'className'>
}) {
  const bookingId = item.kind === 'reading' ? item.message.bookingId : item.event.bookingId
  const { pending, asking, askAgain, onReview } = useMessageReview(
    item.kind === 'reading' ? item.message.id : item.event.id,
    reviewer,
    onChanged,
    onConfirmed,
    bookingId
  )
  const more = others > 0 ? ` ${others} more ${others === 1 ? 'waits' : 'wait'} after this.` : ''
  if (item.kind === 'paper') {
    const { event } = item
    const file = /^Read from (.+?)\.?$/.exec(event.note ?? '')?.[1] ?? 'An Uploaded File'
    const bank = applications.find((a) => a.id === event.applicationId)?.bank
    return (
      <StepCard
        {...frame}
        title="Do This Now"
        headline={checkQuestion(event.kind, event.document, bank ?? 'The Bank')}
        sub={`Mortar AI read this paper. Check it before it is recorded.${more}`}
        actions={
          <>
            <Button
              type="button"
              id={`case-reading-${event.id}`}
              data-tour="case-confirm"
              variant="accent"
              disabled={pending}
              onClick={() => onReview(event.id, 'confirm')}
            >
              <Check /> Confirm
            </Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => onReview(event.id, 'dismiss')}>
              Dismiss
            </Button>
          </>
        }
      >
        <div data-tour="case-paper" className="flex items-center gap-2 rounded-v2-md bg-v2-surface-muted px-4 py-3">
          <FileText aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
          <span className="min-w-0 text-[15px] leading-[22px] wrap-anywhere">{file}</span>
          {bank && <span className="ml-auto shrink-0 text-[13px] text-v2-text-secondary">{bank}</span>}
        </div>
      </StepCard>
    )
  }
  const { message, proposal } = item
  const bank = applications.find((a) => a.id === proposal.applicationId)?.bank
  return (
    <StepCard
      {...frame}
      title="Do This Now"
      headline={checkQuestion(proposal.kind, proposal.document, bank ?? message.senderName)}
      sub={`Mortar AI read this ${message.channel === 'email' ? 'email' : 'message'}${item.unsure ? ', and is not sure' : ''}. Check it before it is recorded.${more}`}
      actions={
        <div id={`case-reading-${message.id}`} data-tour="case-review-reading" className="min-w-0">
          <ProposalDecision
            key={proposal.id}
            body={message.body}
            bookingDate={bookingDate}
            referenceDate={referenceDate}
            proposal={proposal}
            applications={applications}
            pending={pending}
            onReview={onReview}
            accent
          />
        </div>
      }
    >
      <figure className="space-y-1 rounded-v2-md bg-v2-surface-muted px-4 py-3">
        <blockquote className="text-[15px] leading-[22px] wrap-anywhere">{message.body}</blockquote>
        <figcaption className="flex flex-wrap items-center justify-between gap-x-3 text-[12px] leading-4 text-v2-text-secondary">
          {[
            message.senderName,
            CHANNEL[message.channel ?? ''],
            `${formatDate(message.sentAt.slice(0, 10))}, ${message.sentAt.slice(11, 16)}`
          ]
            .filter(Boolean)
            .join(' · ')}
          <Button type="button" variant="ghost" size="sm" className="-mr-3" disabled={pending} onClick={askAgain}>
            {asking ? 'Asking Mortar AI…' : 'Ask Mortar AI Again'}
          </Button>
        </figcaption>
      </figure>
    </StepCard>
  )
}
