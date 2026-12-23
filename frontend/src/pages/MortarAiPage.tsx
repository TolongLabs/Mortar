/**
 * Mortar AI, where every persona lands, on Today: the person's one thread, with
 * one thread for each booking they started one for under it. Until the first
 * question a chat opens on a heading over a drawn skyline, the composer and the
 * questions to press, with Today's cards under them; after it the composer is
 * pinned under the thread and those cards are in a panel. It runs the same
 * request, answer and approve flow as the Ask Mortar AI modal. Threads are saved
 * by the server, one Today for each day, and an earlier day is read only.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronRight, Menu } from 'lucide-react'
import { bookingOpening, QUEUE_QUESTION, todayInMalaysia, type Booking } from '@mortar/core'
import { ChatThread, ThreadStatus } from '@/components/brain/ChatThread'
import { Composer } from '@/components/brain/Composer'
import { OpeningScene } from '@/components/brain/OpeningScene'
import { QuestionCards } from '@/components/brain/QuestionCards'
import { TodayCards } from '@/components/brain/QueueCards'
import { SuggestionChips } from '@/components/brain/SuggestionChips'
import { ThreadName } from '@/components/brain/ThreadName'
import { ThreadRail, type Thread } from '@/components/brain/ThreadRail'
import { ThreadRows } from '@/components/brain/ThreadRows'
import { ThreadScroller } from '@/components/brain/ThreadScroller'
import { TodayPanel, useTodayPanel } from '@/components/brain/TodayPanel'
import type { Chat, ChatSessions } from '@/components/brain/chatSessions'
import { useChatStore } from '@/components/brain/chatStore'
import { askContext, useAsk } from '@/components/brain/useAsk'
import { useBrief } from '@/components/brain/useBrief'
import { useFit } from '@/components/brain/useFit'
import { useQueue } from '@/components/brain/useQueue'
import { useToday, type TodayRow } from '@/components/brain/useToday'
import { dayName } from '@/components/brain/dayName'
import { BrandRow, Collapsible, SidebarShell, useIsDesktop, useSidebarCollapsed } from '@/components/layout/AppSidebar'
import { ModeSwitch } from '@/components/layout/ModeSwitch'
import { ProfileMenu } from '@/components/layout/ProfileMenu'
import { SidebarSearch } from '@/components/layout/SidebarSearch'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { useWorkspaceSync } from '@/components/layout/useWorkspaceSync'
import { NotificationPopover } from '@/components/ui/NotificationPopover'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { TourButton } from '@/tour/TourButton'

/** Suggested questions on the page, `What Needs Me Today?` first. */
const QUESTIONS = 3
/** One column for the heading, the composer and the cards, so their edges line up. */
const COLUMN = 'mx-auto w-full max-w-[720px]'
const OPENING_TITLE =
  'mx-auto w-fit text-center text-[34px] leading-10 tracking-[-0.04em] text-balance text-v2-text [overflow-wrap:anywhere] sm:text-[48px] sm:leading-[52px] group-data-[gone~=title]/pane:text-[24px] group-data-[gone~=title]/pane:leading-7'
/**
 * The room over the heading, from the pane's height alone, so nothing that arrives or gives way moves it. The least of
 * it holds the button that stands in for the cards, or a thread's top line.
 */
const OVER_TITLE = {
  today: 'pt-[clamp(3.5rem,36cqh-10.8rem,34rem)]',
  thread: 'pt-[clamp(0.5rem,36cqh-13.8rem,31rem)]'
}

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
  const { persona, profile } = usePersona()
  const { snapshot } = useSnapshot()
  const lists = useToday(brief, queue)
  const panel = useTodayPanel()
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
  useFit(pane, fresh)
  const last = chat.turns[chat.turns.length - 1]
  const missed = !thinking && !!last && !last.restored && !last.answer && !last.reply
  const today = !booking && !earlierDay
  const opening = useMemo(() => booking && context && bookingOpening(context, booking.id), [booking, context])
  const questions = booking ? (opening?.questions ?? []) : [QUEUE_QUESTION, ...chips].slice(0, QUESTIONS)
  const rows = today && threads.length > 0 && <ThreadRows threads={threads} onThread={onThread} />
  const askRow = ({ bookingId, question, about }: TodayRow) =>
    sessions.askAbout(bookingId, { question, about, persona, context: askContext(snapshot!, bookingId) })
  // A pane that opens on a question was opened by a row of the last one, which took the focus away with it.
  const fromRow = useRef(thinking)
  useEffect(() => {
    if (fromRow.current) pane.current!.closest('main')!.focus()
  }, [])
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
        'group/pane relative isolate flex min-h-0 flex-1 flex-col [container-type:size]',
        // It holds everything (`useFit`), so there is nothing to scroll to.
        !started && 'overflow-clip'
      )}
    >
      <AnimatePresence>{fresh && <OpeningScene />}</AnimatePresence>
      {today ? (
        (started || fresh) && (
          <TodayPanel
            panel={panel}
            today={lists}
            onRow={askRow}
            className={
              started
                ? 'flex shrink-0 justify-end px-4 pb-1 pt-3 lg:px-6'
                : 'absolute right-4 top-3 hidden group-data-[gone~=cards]/pane:flex lg:right-6'
            }
          />
        )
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
                onAsk={pass}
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
          data-fit=""
          className={cn(
            'shrink-0 px-4 pb-[clamp(0.5rem,3cqh,1.5rem)] lg:px-16',
            OVER_TITLE[today ? 'today' : 'thread']
          )}
        >
          {/* As tall as one line of the heading, so the composer stays put when it arrives. */}
          <div
            className={cn(
              COLUMN,
              'flex min-h-10 flex-col items-center justify-end group-data-[gone~=title]/pane:min-h-0 sm:min-h-[52px]'
            )}
          >
            {!fresh ? (
              status
            ) : today ? (
              <h2 data-over-scene="" className={OPENING_TITLE}>
                What do you need, {profile.callName ?? profile.name.split(' ')[0]}?
              </h2>
            ) : (
              <h3 data-over-scene="" data-tour="ai-thread-opening" className={OPENING_TITLE}>
                {opening?.stands}
              </h3>
            )}
          </div>
        </div>
      )}
      {/* It moves by transform only, from under the heading to the bottom, on the first question. */}
      {!earlierDay && (
        <motion.div
          data-fit=""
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
        // Where the column reaches under the Guided Tour button, the foot leaves that button its corner.
        <div className="shrink-0 px-4 pb-16 pt-3 group-data-[gone~=cards]/pane:pb-14 group-data-[gone~=cards]/pane:pt-0 sm:pt-4 @min-[832px]:pb-4 lg:px-16 lg:pb-4">
          <div className={cn(COLUMN, 'flex flex-col gap-3 sm:gap-4')}>
            <div
              data-tour={booking ? 'ai-thread-opening' : undefined}
              className="group-data-[gone~=questions]/pane:hidden"
            >
              <QuestionCards questions={questions} onAsk={pass} />
            </div>
            {today && <TodayCards today={lists} panel={panel} onRow={askRow} />}
            {rows && <div className="group-data-[gone~=threads]/pane:hidden">{rows}</div>}
          </div>
        </div>
      )}
    </div>
  )
}

export function MortarAiPage() {
  const sessions = useChatStore()!
  const { snapshot } = useSnapshot()
  // Read here, so one opening of the page is one visit however often its pane changes.
  const brief = useBrief()
  const queue = useQueue()
  const bookings = useMemo(() => new Map(snapshot?.bookings.map((b) => [b.id, b])), [snapshot])
  // Only a booking the person may still open has a thread to show, and one Ask opened but never used is not listed.
  const threads = sessions.threads.flatMap((chat) => {
    const booking = bookings.get(chat.bookingId!)
    const used = !chat.askOnly || chat.turns.length > 0 || chat.pending || chat.savedId
    return booking && used ? [{ chat, booking }] : []
  })
  const open = threads.find((t) => t.chat.id === sessions.active.id)
  const earlier = sessions.days.find((c) => c.id === sessions.active.id)
  const chat = open?.chat ?? earlier ?? sessions.today
  // A thread's turns are read when it is opened; the first read brings the rail's list with it.
  const { load, reopen, closed } = sessions
  // Opening the page again after a sign-out reads the threads again.
  useEffect(() => reopen(), [reopen])
  const unread = !closed && chat.history === undefined
  useEffect(() => {
    if (unread) void load(chat)
  }, [chat, unread, load])
  const usedToday = threads.filter((t) => todayInMalaysia(new Date(t.chat.at)) === todayInMalaysia())
  const main = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const desktop = useIsDesktop()
  const [railOpen, setRailOpen] = useState(false)
  const [collapsed, toggle] = useSidebarCollapsed()
  useWorkspaceSync()

  // A pick in the rail also closes the drawer.
  const openToday = () => {
    sessions.openToday()
    setRailOpen(false)
  }
  const openThread = (bookingId: string) => {
    sessions.openThread(bookingId)
    setRailOpen(false)
  }
  /** From inside the page: the control pressed goes away with its pane, so focus moves to the new one. */
  const goTo = (move: () => void) => () => {
    move()
    main.current?.focus()
  }

  // The drawer never collapses, and leaves the bell and the switch to the top bar.
  const rail = (expanded: boolean) => (
    <div className="flex h-full flex-col gap-1 p-3">
      <BrandRow expanded={expanded} onToggle={desktop ? toggle : undefined} bell={desktop} />
      <div className="flex shrink-0 flex-col">
        {desktop && <ModeSwitch compact={!expanded} />}
        <Collapsible show={expanded}>
          {/* As far down as the dashboard's, so it stays put when the view changes. */}
          <div className="pt-2.5 lg:pt-3.5">
            <SidebarSearch onNavigate={() => setRailOpen(false)} />
          </div>
        </Collapsible>
      </div>
      <ThreadRail
        expanded={expanded}
        threads={threads}
        days={sessions.days}
        activeId={chat.id}
        onToday={openToday}
        onThread={openThread}
        onDay={(id) => {
          sessions.openChat(id)
          setRailOpen(false)
        }}
        onPick={openThread}
        // Below `lg` the drawer closes and keeps focus on its button, so no keyboard opens.
        onPicked={desktop ? () => main.current?.querySelector('textarea')?.focus() : undefined}
        onDelete={async (thread) => {
          const deleted = await sessions.deleteThread(thread)
          if (deleted) sessions.openToday()
          return deleted
        }}
      />
      <ProfileMenu compact={!expanded} />
      <div className="mt-1 flex w-full shrink-0 justify-center">
        <ThemeToggle compact={!expanded} />
      </div>
    </div>
  )

  return (
    <div
      data-app-shell=""
      className="flex h-dvh flex-col overflow-hidden bg-v2-canvas font-v2-sans lg:flex-row lg:gap-4 lg:p-4"
    >
      {desktop ? (
        <SidebarShell collapsed={collapsed}>{rail(!collapsed)}</SidebarShell>
      ) : (
        <>
          <div className="flex h-14 shrink-0 items-center gap-2 border-b border-v2-hairline bg-v2-sidebar px-3 sm:px-6">
            <button
              ref={menuButton}
              type="button"
              aria-label="Open menu"
              onClick={() => setRailOpen(true)}
              className="flex size-9 shrink-0 items-center justify-center rounded-v2-sm text-v2-text-secondary hover:bg-v2-hover hover:text-v2-text"
            >
              <Menu aria-hidden="true" className="size-5" />
            </button>
            <ModeSwitch />
            <span className="flex-1" />
            <NotificationPopover />
          </div>
          <SidebarSearch keyOnly />
          <Sheet open={railOpen} onOpenChange={setRailOpen}>
            <SheetContent
              side="left"
              aria-describedby={undefined}
              className="w-[264px] max-w-[85vw] gap-0 bg-v2-sidebar p-0"
              // The sheet has no trigger of its own to hand focus back to.
              onCloseAutoFocus={(e) => {
                e.preventDefault()
                menuButton.current?.focus()
              }}
            >
              <SheetTitle className="sr-only">Menu</SheetTitle>
              {rail(true)}
            </SheetContent>
          </Sheet>
        </>
      )}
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
      <TourButton />
    </div>
  )
}
