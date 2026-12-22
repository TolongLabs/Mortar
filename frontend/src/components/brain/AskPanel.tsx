/**
 * Ask MortarAI: the panel that answers a question about today's bookings, from
 * any app screen. The server runs a model grounded in Mortar's own data: it
 * asks for facts through read-only tools, proposes changes for approval, and cites every booking
 * it names. When no model is configured, or a call fails, the panel falls back
 * to the scripted `askBrain` answers, which count the same snapshot.
 *
 * Answers are frozen when asked. Raising a task refreshes the snapshot, and an
 * answer rewriting itself under someone mid-read is worse than a stale one.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { RefreshCw, X } from 'lucide-react'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { formatDate } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { DialogClose, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { assistantPage } from './assistantPage'
import { ChatThread } from './ChatThread'
import { Composer } from './Composer'
import { MascotTile } from './Mascot'
import { SuggestionChips } from './SuggestionChips'
import { ThreadScroller } from './ThreadScroller'
import { useChatSessions } from './chatSessions'
import { useAsk } from './useAsk'

export function AskPanel({
  onNavigate,
  bookingId,
  initialQuestion
}: {
  onNavigate: () => void
  bookingId?: string
  /** Sent as soon as the panel is ready, when a page opened it with a question. */
  initialQuestion?: string
}) {
  const { snapshot, loading } = useSnapshot()
  const { persona, profile } = usePersona()
  // The modal's own chat, gone when it closes; the page's chats are separate.
  const sessions = useChatSessions()
  const chat = sessions.active
  const { pathname } = useLocation()
  const page = useMemo(() => assistantPage(pathname), [pathname])
  const pageLabel = page?.name === 'Case' && page.bookingId ? `Case ${page.bookingId}` : page?.name
  const composer = useAsk(sessions, chat, { bookingId, page })
  const { context, chips, ask, retry } = composer
  const { turns } = chat
  const thinking = chat.pending !== null

  // A page's question is sent once, as soon as there is a context to answer from.
  const initialSent = useRef(false)
  useEffect(() => {
    if (!initialQuestion || initialSent.current || !context) return
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled || initialSent.current) return
      initialSent.current = true
      void ask(initialQuestion)
    })
    return () => {
      cancelled = true
    }
  }, [initialQuestion, context, ask])

  const lastMissed = turns.length > 0 && !turns[turns.length - 1].answer && !turns[turns.length - 1].reply

  const firstName = profile?.name?.split(' ')[0]
  const hour = new Date().getHours()
  const dayPart = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  const greeting = `Good ${dayPart}${firstName ? `, ${firstName}` : ''}. What do you want to know about your bookings?`
  const contextLine = [
    profile?.name,
    persona === 'manager' ? 'All Departments' : 'Your Permitted Bookings',
    snapshot ? `Data To ${formatDate(snapshot.meta.referenceDate)}` : null
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <>
      <DialogHeader className="shrink-0 border-b border-v2-hairline px-6 py-4">
        <div className="flex items-center gap-3">
          <MascotTile tile={40} image={28} />
          <div className="min-w-0 flex-1">
            <DialogTitle>Ask Mortar AI</DialogTitle>
            <p className="truncate font-v2-mono text-[12px] leading-4 text-v2-text-secondary">{contextLine}</p>
            <DialogDescription className="sr-only">
              Answers from Mortar&apos;s own bookings, on the desk you are working. It changes nothing until you
              approve.
            </DialogDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={sessions.clear}
            className="h-9 shrink-0 rounded-full px-3 text-[14px] font-medium leading-5 text-v2-text hover:bg-v2-hover"
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            New Chat
          </Button>
          <DialogClose asChild>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="Close"
              className="shrink-0 border-v2-hairline"
            >
              <X aria-hidden="true" />
            </Button>
          </DialogClose>
        </div>
      </DialogHeader>

      {loading && !snapshot ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-6">
          <div className="mx-auto w-full max-w-[640px] pt-6">
            <Skeleton className="h-40 rounded-v2-lg bg-v2-hover" />
          </div>
        </div>
      ) : (
        <ThreadScroller chat={chat} className="px-6">
          <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 pb-4 pt-6">
            <ChatThread
              // Nothing said about one chat carries into the next.
              key={chat.id}
              chat={chat}
              sessions={sessions}
              context={context}
              onRetry={retry}
              onNavigate={onNavigate}
            />

            {turns.length === 0 && !thinking && (
              <>
                <div className="flex flex-col items-center gap-3 pt-6 text-center">
                  <MascotTile tile={48} image={36} />
                  <p className="v2-lead max-w-[440px] text-v2-text">{greeting}</p>
                  <p className="text-[13px] leading-[18px] text-v2-text-muted">
                    Answers come from Mortar&apos;s own data. You approve each proposed change.
                  </p>
                </div>
                <SuggestionChips questions={chips} onAsk={(q) => void ask(q)} />
              </>
            )}

            {lastMissed && !thinking && <SuggestionChips questions={chips} onAsk={(q) => void ask(q)} />}
          </div>
        </ThreadScroller>
      )}

      <Composer
        composer={composer}
        busy={thinking}
        onStop={() => sessions.stop(chat.id)}
        pageLabel={pageLabel}
        hint="Enter to send · Shift+Enter for a new line · Esc to close"
      />
    </>
  )
}
