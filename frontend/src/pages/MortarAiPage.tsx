/**
 * Mortar AI, where every persona lands, on Today: the person's one thread, with
 * one thread for each booking they started one for under it. Until the first
 * question a chat opens on a heading over a drawn skyline, the composer and the
 * questions to press, with Today's cards under them; after it the composer is
 * pinned under the thread and those cards are in a panel. It runs the same
 * request, answer and approve flow as the Ask Mortar AI modal. Threads are saved
 * by the server, one Today for each day, and an earlier day is read only.
 */
import { useEffect, useMemo, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronRight } from 'lucide-react'
import { bookingOpening, QUEUE_QUESTION, todayInMalaysia, type Booking } from '@mortar/core'
import { ChatThread, ThreadStatus } from '@/components/brain/ChatThread'
import { Composer } from '@/components/brain/Composer'
import { OpeningScene } from '@/components/brain/OpeningScene'
import { QuestionCards } from '@/components/brain/QuestionCards'
import { QueueCards } from '@/components/brain/QueueCards'
import { SuggestionChips } from '@/components/brain/SuggestionChips'
import { ThreadName } from '@/components/brain/ThreadName'
import { useThreads, type Thread } from '@/components/brain/ThreadRail'
import { ThreadRows } from '@/components/brain/ThreadRows'
import { ThreadScroller } from '@/components/brain/ThreadScroller'
import { TodayPanel } from '@/components/brain/TodayPanel'
import type { Chat, ChatSessions } from '@/components/brain/chatSessions'
import { useAsk } from '@/components/brain/useAsk'
import { useBrief } from '@/components/brain/useBrief'
import { useQueue } from '@/components/brain/useQueue'
import { dayName } from '@/components/brain/dayName'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'

/** Suggested questions on the page, `What Needs Me Today?` first. */
const QUESTIONS = 3
/** One column for the heading, the composer and the cards, so their edges line up. */
const COLUMN = 'mx-auto w-full max-w-[720px]'
const OPENING_TITLE =
  'text-[34px] leading-10 tracking-[-0.04em] text-v2-text [overflow-wrap:anywhere] sm:text-[48px] sm:leading-[52px]'

/**
 * One chat. Until its first question it opens on a heading, the composer and what to ask; after it the composer is
 * under the thread. An earlier day has no composer.
 */
function ChatPane({
  chat,
  sessions,
  booking,
  earlierDay,
  threads,
  brief,
  queue,
  onToday,
  onThread
}: {
  chat: Chat
  sessions: ChatSessions
  /** The booking a thread is about. Today has none. */
  booking?: Booking
  /** The day of a Today that is over. */
  earlierDay?: string
  /** The threads Today links to. */
  threads: Thread[]
  brief: ReturnType<typeof useBrief>
  queue: ReturnType<typeof useQueue>
  onToday: () => void
  onThread: (bookingId: string) => void
}) {
  const composer = useAsk(sessions, chat, { bookingId: chat.bookingId })
  const { context, chips, pass, retry } = composer
  const { profile } = usePersona()
  const reduce = useReducedMotion()

  const thinking = chat.pending !== null
  const retrying = chat.history === 'retrying'
  const failed = chat.history === 'failed' || retrying
  // Try Again goes away once the thread is read, so its focus moves on to the newest turn, or to the question box.
  const pane = useRef<HTMLDivElement>(null)
  const retried = useRef(false)
  useEffect(() => {
    if (chat.history !== 'loaded' || !retried.current) return
    retried.current = false
    if (document.activeElement !== document.body) return
    const turns = pane.current!.querySelectorAll<HTMLElement>('[data-turn]')
    const next = turns[turns.length - 1] ?? pane.current!.querySelector('textarea')
    next?.focus({ preventScroll: true })
  }, [chat.history])
  // The list counts turns for it that are not here yet.
  const loading = chat.history === undefined && !!chat.unread
  const started = !!earlierDay || failed || loading || chat.turns.length > 0 || thinking
  // Until its saved turns were looked for, a chat with nothing in it is not known to be new.
  const fresh = !started && chat.history === 'loaded'
  const last = chat.turns[chat.turns.length - 1]
  const missed = !thinking && !!last && !last.restored && !last.answer && !last.reply
  const today = !booking && !earlierDay
  const opening = useMemo(() => booking && context && bookingOpening(context, booking.id), [booking, context])
  const questions = booking ? (opening?.questions ?? []) : [QUEUE_QUESTION, ...chips].slice(0, QUESTIONS)
  const rows = today && <ThreadRows threads={threads} onThread={onThread} />
  const status = (
    <ThreadStatus
      loading={loading || (!started && !fresh)}
      failed={failed}
      retrying={retrying}
      busy={thinking}
      onRetry={() => {
        retried.current = true
        void sessions.load(chat)
      }}
    />
  )

  // The composer keeps its place among these children, so it stays the same element before and after.
  return (
    <div
      ref={pane}
      className={cn(
        '@container relative isolate flex min-h-0 flex-1 flex-col',
        !started && 'overflow-y-auto overflow-x-hidden pb-[76px] lg:pb-10'
      )}
    >
      <AnimatePresence>{fresh && <OpeningScene />}</AnimatePresence>
      {today ? (
        started && <TodayPanel brief={brief} queue={queue} />
      ) : (
        <nav
          aria-label="Breadcrumb"
          data-over-scene=""
          className="flex max-w-full shrink-0 items-center gap-2 self-start px-4 pb-2 pt-5 text-[14px] leading-5 sm:px-6"
        >
          <button
            type="button"
            onClick={onToday}
            className="-mx-2 -my-2 shrink-0 rounded-v2-xs px-2 py-2 text-v2-text-secondary outline-none hover:text-v2-text focus-visible:ring-2 focus-visible:ring-v2-focus"
          >
            Today
          </button>
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-v2-text-muted" />
          <h2 aria-current="page" className="flex min-w-0 text-v2-text">
            {booking ? <ThreadName booking={booking} /> : dayName(earlierDay!)}
          </h2>
        </nav>
      )}
      {started ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* The newest turn is at least as tall as the box, so its question can reach the top. */}
          <ThreadScroller chat={chat} className="scroll-pt-6 px-4 [container-type:size] sm:px-6">
            <div
              // The room above the newest question is its own, so nothing before it shows there.
              className={cn(
                COLUMN,
                'flex flex-col gap-6 py-6 [&_[data-turn]:last-child]:min-h-[calc(100cqh-3rem)] [&_[data-turn]:last-child]:pt-4'
              )}
            >
              {status}
              <ChatThread
                readOnly={!!earlierDay}
                chat={chat}
                sessions={sessions}
                context={context}
                onRetry={retry}
                after={
                  <>
                    {missed && <SuggestionChips questions={questions} onAsk={pass} icons={false} />}
                    {rows}
                  </>
                }
              />
            </div>
          </ThreadScroller>
        </div>
      ) : (
        <div
          className={cn('shrink-0 px-4 pb-6 lg:px-16', today ? 'pt-28 @min-[944px]:pt-24' : 'pt-24 @min-[944px]:pt-16')}
        >
          {/* As tall as one line of the heading, so the composer stays put when it arrives. */}
          <div data-over-scene="" className={cn(COLUMN, 'flex min-h-10 flex-col justify-end sm:min-h-[52px]')}>
            {!fresh ? (
              status
            ) : today ? (
              <h2 className={OPENING_TITLE}>What do you need, {profile.callName ?? profile.name.split(' ')[0]}?</h2>
            ) : (
              <h3 data-tour="ai-thread-opening" className={OPENING_TITLE}>
                {opening?.stands}
              </h3>
            )}
          </div>
        </div>
      )}
      {/* It moves by transform only, from under the heading to the bottom, on the first question. */}
      {!earlierDay && (
        <motion.div
          layout={reduce ? false : 'position'}
          layoutDependency={started}
          transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
          className="shrink-0"
        >
          <Composer
            composer={composer}
            busy={thinking}
            onStop={() => sessions.stop(chat.id)}
            multiline
            // The sides leave the Guided Tour button its corner.
            className={cn(
              'transition-[padding-right] duration-300 motion-reduce:transition-none lg:px-16',
              started ? 'pb-4 pl-4 pr-[60px] pt-3 lg:pb-6' : 'px-4'
            )}
          />
        </motion.div>
      )}
      {fresh && (
        <div className="shrink-0 px-4 pt-4 lg:px-16">
          <div className={cn(COLUMN, 'flex flex-col gap-4')}>
            <div data-tour={booking ? 'ai-thread-opening' : undefined}>
              <QuestionCards questions={questions} onAsk={pass} />
            </div>
            {today && <QueueCards brief={brief} queue={queue} />}
            {rows}
          </div>
        </div>
      )}
    </div>
  )
}

export function MortarAiPage() {
  const { sessions, threads, open, earlier, chat } = useThreads()
  // Read here, so one opening of the page is one visit however often its pane changes.
  const brief = useBrief()
  const queue = useQueue()
  // A thread's turns are read when it is opened; the first read brings the sidebar's list with it.
  const { load, reopen, closed } = sessions
  // Opening the page again after a sign-out reads the threads again.
  useEffect(() => reopen(), [reopen])
  const unread = !closed && chat.history === undefined
  useEffect(() => {
    if (unread) void load(chat)
  }, [chat, unread, load])
  const usedToday = threads.filter((t) => todayInMalaysia(new Date(t.chat.at)) === todayInMalaysia())
  const main = useRef<HTMLElement>(null)
  /** From inside the page: the control pressed goes away with its pane, so focus moves to the new one. */
  const goTo = (move: () => void) => () => {
    move()
    main.current?.focus()
  }

  return (
    <main
      ref={main}
      tabIndex={-1}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-v2-shell outline-none lg:rounded-v2-xl lg:shadow-v2-shell"
    >
      <h1 className="sr-only">Mortar AI</h1>
      <ChatPane
        key={chat.id}
        chat={chat}
        sessions={sessions}
        booking={open?.booking}
        earlierDay={open ? undefined : earlier?.day}
        threads={usedToday}
        brief={brief}
        queue={queue}
        onToday={goTo(sessions.openToday)}
        onThread={(id) => goTo(() => sessions.openThread(id))()}
      />
    </main>
  )
}
