/** Today's one row for each booking thread, with its number of questions. */
import { ChevronRight, MessageSquare } from 'lucide-react'
import type { Thread } from './ThreadRail'
import { ThreadName } from './ThreadName'

export function ThreadRows({ threads, onThread }: { threads: Thread[]; onThread: (bookingId: string) => void }) {
  if (threads.length === 0) return null
  return (
    <ul aria-label="Threads" className="flex shrink-0 flex-col gap-2">
      {threads.map(({ chat, booking }) => {
        const questions = (chat.unread ?? 0) + chat.turns.length + (chat.pending ? 1 : 0)
        return (
          <li key={chat.id}>
            <button
              type="button"
              onClick={() => onThread(booking.id)}
              className="flex h-12 w-full min-w-0 items-center gap-3 rounded-v2-md border border-v2-hairline bg-v2-surface px-4 text-left text-[14px] leading-5 text-v2-text outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus"
            >
              <MessageSquare aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
              <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
                <span className="flex min-w-0 font-medium">
                  <ThreadName booking={booking} />
                </span>
                <span className="shrink-0 text-[13px] text-v2-text-secondary">
                  · {questions} {questions === 1 ? 'Question' : 'Questions'}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
            </button>
          </li>
        )
      })}
    </ul>
  )
}
