/** A question Today put to a booking's thread: whose thread, what was asked, what it answered, and the way in. */
import { ChevronRight } from 'lucide-react'
import { useSnapshot } from '@/lib/data'
import type { ThreadAskBlock as ThreadAskBlockData } from '@/lib/api'
import { AnswerText } from './AnswerText'
import { BlockFrame } from './DrawingBlock'
import { ThreadName } from './ThreadName'

/** The server lets an answer name only bookings the person may open, so each one named is a link. */
const named = (answer: string) => [...answer.matchAll(/BK[-\u2010-\u2013](\d{3,})/gi)].map((id) => `BK-${id[1]}`)

export function ThreadAskBlock({
  block,
  onThread,
  onNavigate
}: {
  block: ThreadAskBlockData
  onThread?: (bookingId: string) => void
  onNavigate?: () => void
}) {
  const { snapshot } = useSnapshot()
  const { bookingId, question, answer, status } = block
  const booking = snapshot?.bookings.find((b) => b.id === bookingId)
  return (
    <BlockFrame kind="thread_ask" label={`Thread For ${bookingId}`}>
      <div className="flex flex-col gap-1">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <h3 className="flex min-w-0 text-[14px] font-medium leading-5">
            {booking ? <ThreadName booking={booking} /> : bookingId}
          </h3>
          {booking && onThread && (
            <button
              type="button"
              aria-label={`Open Thread, ${booking.buyer.name}`}
              onClick={() => onThread(bookingId)}
              className="-my-1.5 -mr-2 flex h-8 shrink-0 items-center gap-1 rounded-v2-sm pl-2 pr-1 text-[13px] leading-[18px] text-v2-text-secondary outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover hover:text-v2-text focus-visible:ring-2 focus-visible:ring-v2-focus"
            >
              Open Thread
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          )}
        </div>
        <p className="text-[14px] leading-5 text-v2-text-secondary [overflow-wrap:anywhere]">{question}</p>
      </div>
      {status === 'answered' ? (
        <AnswerText text={answer} linkable={named(answer)} onNavigate={onNavigate} />
      ) : (
        <p className="flex min-h-[26px] items-center gap-2 text-[13px] leading-[18px] text-v2-text-secondary">
          {status === 'waiting' && (
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-full bg-v2-accent motion-safe:animate-pulse"
            />
          )}
          {status === 'waiting' ? 'Answering' : 'Could Not Answer'}
        </p>
      )}
    </BlockFrame>
  )
}
