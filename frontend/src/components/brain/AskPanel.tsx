/**
 * Ask MortarAI: the panel that answers a question about today's bookings, from
 * any app screen. It shares the Mortar AI page's saved chats through
 * `useChatStore()`: on a booking page it opens that booking's thread, and
 * anywhere else it opens Today. The server runs a model grounded in Mortar's
 * own data: it asks for facts through read-only tools, proposes changes for
 * approval, and cites every booking it names. When no model is configured, or
 * a call fails, the panel falls back to the scripted `askBrain` answers, which
 * count the same snapshot.
 *
 * Answers are frozen when asked. Raising a task refreshes the snapshot, and an
 * answer rewriting itself under someone mid-read is worse than a stale one.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowUpRight, X } from 'lucide-react'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { formatDate } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { DialogClose, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { assistantPage } from './assistantPage'
import { ChatThread, ThreadStatus } from './ChatThread'
import { Composer } from './Composer'
import { MascotTile } from './Mascot'
import { SuggestionChips } from './SuggestionChips'
import { ThreadScroller } from './ThreadScroller'
import type { Chat, ChatSessions } from './chatSessions'
import { useChatStore } from './chatStore'
import { useAsk } from './useAsk'

function AskPanelBody({
  chat,
  sessions,
  onNavigate,
  bookingId,
  initialQuestion,
  onAsked,
  offer
}: {
  chat: Chat
  sessions: ChatSessions
  onNavigate: () => void
  bookingId?: string
  initialQuestion?: string
  onAsked?: () => void
  offer?: readonly string[]
}) {
  const { snapshot, loading } = useSnapshot()
  const { profile } = usePersona()
  // A question pressed leaves the offer, so its answer has the room.
  const [pressed, setPressed] = useState<string[]>([])
  const left = offer?.filter((question) => !pressed.includes(question)) ?? []
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const page = useMemo(() => assistantPage(pathname), [pathname])
  const pageLabel = page?.name === 'Case' && page.bookingId ? `Case ${page.bookingId}` : page?.name
  const composer = useAsk(sessions, chat, { bookingId, page })
  const { context, chips, ask, pass, retry, fieldRef } = composer
  const { turns } = chat
  const { load, closed } = sessions
  // Typing starts in the field, not on the header's first button.
  useEffect(() => fieldRef.current?.focus(), [fieldRef])
  const thinking = chat.pending !== null
  const retrying = chat.history === 'retrying'
  const failed = chat.history === 'failed' || retrying
  const threadLoading = !closed && chat.history === undefined

  useEffect(() => {
    if (threadLoading) void load(chat)
  }, [chat, threadLoading, load])

  // A page's question is sent once, after the thread's saved turns are read (or failed to load).
  const ready = !closed && (chat.history === 'loaded' || chat.history === 'failed')
  const initialSent = useRef(false)
  useEffect(() => {
    if (!initialQuestion || initialSent.current || !context || !ready || thinking) return
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled || initialSent.current) return
      initialSent.current = true
      pass(initialQuestion)
      onAsked?.()
    })
    return () => {
      cancelled = true
    }
  }, [initialQuestion, context, ready, thinking, pass, onAsked])

  const lastMissed = turns.length > 0 && !turns[turns.length - 1].answer && !turns[turns.length - 1].reply

  const firstName = profile?.name?.split(' ')[0]
  const hour = new Date().getHours()
  const dayPart = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  const greeting = `Good ${dayPart}${firstName ? `, ${firstName}` : ''}. What do you want to know about your bookings?`
  const empty = turns.length === 0 && !thinking && !threadLoading && !failed

  return (
    <>
      {loading && !snapshot ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-6">
          <div className="mx-auto w-full max-w-[640px] pt-6">
            <Skeleton className="h-40 rounded-v2-lg bg-v2-hover" />
          </div>
        </div>
      ) : (
        <ThreadScroller chat={chat} className="scroll-pt-6 px-6">
          <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 pb-4 pt-6">
            <ThreadStatus
              loading={threadLoading}
              failed={failed}
              retrying={retrying}
              busy={thinking}
              onRetry={() => void sessions.load(chat)}
            />
            <ChatThread
              // Nothing said about one chat carries into the next.
              key={chat.id}
              chat={chat}
              sessions={sessions}
              context={context}
              onAsk={pass}
              onRetry={retry}
              onThread={(id) => {
                sessions.openThread(id)
                onNavigate()
                navigate('/ai')
              }}
              onNavigate={onNavigate}
            />

            {empty && (
              <>
                <div className="flex flex-col items-center gap-3 pt-6 text-center">
                  <MascotTile tile={48} image={36} />
                  <p className="v2-lead max-w-[440px] text-v2-text">{greeting}</p>
                  <p className="text-[13px] leading-[18px] text-v2-text-muted">
                    Answers come from Mortar&apos;s own data. You approve each proposed change.
                  </p>
                </div>
                {!offer && <SuggestionChips questions={chips} onAsk={(q) => void ask(q)} />}
              </>
            )}

            {!offer && lastMissed && !thinking && !threadLoading && !failed && (
              <SuggestionChips questions={chips} onAsk={(q) => void ask(q)} />
            )}
          </div>
        </ThreadScroller>
      )}

      {initialQuestion && thinking && (
        <p role="status" className="shrink-0 px-6 pb-2 text-[13px] leading-[18px] text-v2-text-secondary">
          <span className="mx-auto block w-full max-w-[640px]">Asking Next: {initialQuestion}</span>
        </p>
      )}
      {left.length > 0 && (
        <div className="mx-auto w-full max-w-[688px] shrink-0 px-6 pb-2">
          <SuggestionChips
            icons={false}
            disabled={thinking || !context}
            questions={left.map((question) => ({ id: question, question }))}
            // Sent as a page's question is: what is typed or attached stays.
            onAsk={(question) => {
              setPressed((before) => [...before, question])
              pass(question)
            }}
          />
        </div>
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

export function AskPanel({
  onNavigate,
  bookingId,
  initialQuestion,
  onAsked,
  offer
}: {
  onNavigate: () => void
  bookingId?: string
  /** Sent as soon as the panel is ready, when a page opened it with a question. */
  initialQuestion?: string
  /** `initialQuestion` was sent. */
  onAsked?: () => void
  /** Questions to press, above the box, when a page opened the window with them. */
  offer?: readonly string[]
}) {
  const { snapshot } = useSnapshot()
  const { persona, profile } = usePersona()
  const navigate = useNavigate()
  const sessions = useChatStore()!
  const { reopen, startThread, lost } = sessions
  useEffect(() => reopen(), [reopen])

  // A booking handed to another desk closes its thread, so none is started for it again.
  const openable =
    !bookingId || !snapshot || (!lost.includes(bookingId) && snapshot.bookings.some((b) => b.id === bookingId))
  const chat = !openable
    ? undefined
    : bookingId
      ? sessions.threads.find((c) => c.bookingId === bookingId)
      : sessions.today
  const missing = !!bookingId && !!snapshot && openable && !chat
  useEffect(() => {
    if (missing) startThread(bookingId)
  }, [missing, bookingId, startThread])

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
            // A page's question goes first, or leaving would lose it.
            disabled={!chat || !!initialQuestion}
            onClick={() => {
              if (!chat) return
              sessions.openChat(chat.id)
              onNavigate()
              navigate('/ai')
            }}
            className="h-9 shrink-0 rounded-full px-3 text-[14px] font-medium leading-5 text-v2-text hover:bg-v2-hover"
          >
            <ArrowUpRight aria-hidden="true" className="size-4" />
            <span className="max-sm:sr-only">Open In Mortar AI</span>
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

      {chat ? (
        <AskPanelBody
          // What is typed or attached for one thread never goes to another.
          key={chat.id}
          chat={chat}
          sessions={sessions}
          onNavigate={onNavigate}
          bookingId={bookingId}
          initialQuestion={initialQuestion}
          onAsked={onAsked}
          offer={offer}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-6">
          <div className="mx-auto w-full max-w-[640px] pt-6">
            {openable ? (
              <ThreadStatus loading failed={false} retrying={false} busy={false} onRetry={() => {}} />
            ) : (
              <p role="status" className="text-[14px] leading-5 text-v2-text">
                You can no longer open this booking.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  )
}
