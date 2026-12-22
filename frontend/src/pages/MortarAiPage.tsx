/**
 * Mortar AI, where every persona lands, on Today: the person's one thread, with
 * one thread for each booking they started one for under it. Until
 * the first question the composer sits in the middle, between a heading and the
 * suggested questions and queue; after it the composer is pinned under the thread
 * and the queue is one scroll up. It runs the same request, answer and approve
 * flow as the Ask Mortar AI modal. Every thread lives in memory only.
 */
import { useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ChevronRight, Menu } from 'lucide-react'
import { QUEUE_QUESTION, type Booking } from '@mortar/core'
import { ChatThread } from '@/components/brain/ChatThread'
import { Composer } from '@/components/brain/Composer'
import { QueueCards } from '@/components/brain/QueueCards'
import { SuggestionChips } from '@/components/brain/SuggestionChips'
import { ThreadName } from '@/components/brain/ThreadName'
import { ThreadRail, type Thread } from '@/components/brain/ThreadRail'
import { ThreadRows } from '@/components/brain/ThreadRows'
import { ThreadScroller } from '@/components/brain/ThreadScroller'
import type { Chat, ChatSessions } from '@/components/brain/chatSessions'
import { useChatStore } from '@/components/brain/chatStore'
import { useAsk } from '@/components/brain/useAsk'
import { useBrief } from '@/components/brain/useBrief'
import { BrandRow, SidebarShell, useIsDesktop, useSidebarCollapsed } from '@/components/layout/AppSidebar'
import { ModeSwitch } from '@/components/layout/ModeSwitch'
import { ProfileMenu } from '@/components/layout/ProfileMenu'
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

/**
 * One chat. Today has its composer in the middle until the first question and under the thread
 * after it. A booking's thread has it under the thread from the start.
 */
function ChatPane({
  chat,
  sessions,
  booking,
  threads,
  brief,
  onToday,
  onThread
}: {
  chat: Chat
  sessions: ChatSessions
  /** The booking a thread is about. Today has none. */
  booking?: Booking
  /** The threads Today links to. */
  threads: Thread[]
  brief: ReturnType<typeof useBrief>
  onToday: () => void
  onThread: (bookingId: string) => void
}) {
  const composer = useAsk(sessions, chat, { bookingId: chat.bookingId })
  const { context, chips, ask, retry } = composer
  const { profile } = usePersona()
  const reduce = useReducedMotion()

  const thinking = chat.pending !== null
  const started = !!booking || chat.turns.length > 0 || thinking
  const last = chat.turns[chat.turns.length - 1]
  const missed = !thinking && !!last && !last.answer && !last.reply
  const suggestions = (
    <SuggestionChips
      questions={[QUEUE_QUESTION, ...chips].slice(0, QUESTIONS)}
      onAsk={(q) => void ask(q)}
      icons={false}
    />
  )

  const rows = !booking && <ThreadRows threads={threads} onThread={onThread} />

  // The composer keeps its place among these children, so it stays the same element before and after.
  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col',
        !started && 'overflow-y-auto pb-[60px] pt-[76px] lg:pb-6 lg:pt-4 lg:[justify-content:safe_center]'
      )}
    >
      {booking && (
        <nav aria-label="Breadcrumb" className="flex shrink-0 items-center gap-2 px-6 pb-2 pt-5 text-[14px] leading-5">
          <button
            type="button"
            onClick={onToday}
            className="-mx-2 -my-2 shrink-0 rounded-v2-xs px-2 py-2 text-v2-text-secondary outline-none hover:text-v2-text focus-visible:ring-2 focus-visible:ring-v2-focus"
          >
            Today
          </button>
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-v2-text-muted" />
          <h2 aria-current="page" className="flex min-w-0 text-v2-text">
            <ThreadName booking={booking} />
          </h2>
        </nav>
      )}
      {started ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* The newest turn is at least as tall as the box, so its question can reach the top. */}
          <ThreadScroller chat={chat} className="scroll-pt-6 px-4 [container-type:size] sm:px-6">
            <div
              // The room above the newest question is its own, so nothing before it shows there.
              className="mx-auto flex w-full max-w-[720px] flex-col gap-6 py-6 [&_[data-turn]:last-child]:min-h-[calc(100cqh-3rem)] [&_[data-turn]:last-child]:pt-4"
            >
              {!booking && <QueueCards brief={brief} />}
              <ChatThread
                chat={chat}
                sessions={sessions}
                context={context}
                onRetry={retry}
                after={
                  <>
                    {missed && suggestions}
                    {rows}
                  </>
                }
              />
            </div>
          </ThreadScroller>
        </div>
      ) : (
        <h2 className="shrink-0 px-4 pb-7 text-center text-[26px] leading-[34px] tracking-[-0.02em] text-v2-text sm:text-[30px] sm:leading-9">
          What do you need, {profile.callName ?? profile.name.split(' ')[0]}?
        </h2>
      )}
      {/* It moves by transform only, from the middle to the bottom, on the first question. */}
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
      {!started && (
        <div className="mx-auto flex w-full max-w-[720px] shrink-0 flex-col gap-6 px-5 pt-5">
          {suggestions}
          {rows}
          <QueueCards brief={brief} />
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
  const bookings = useMemo(() => new Map(snapshot?.bookings.map((b) => [b.id, b])), [snapshot])
  // Only a booking the person may still open has a thread to show.
  const threads = sessions.threads.flatMap((chat) => {
    const booking = bookings.get(chat.bookingId!)
    return booking ? [{ chat, booking }] : []
  })
  const open = threads.find((t) => t.chat.id === sessions.active.id)
  const chat = open?.chat ?? sessions.today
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
      {desktop && (
        <div className="flex shrink-0 flex-col">
          <ModeSwitch compact={!expanded} />
        </div>
      )}
      <ThreadRail
        expanded={expanded}
        threads={threads}
        activeId={chat.id}
        onToday={openToday}
        onThread={openThread}
        onPick={openThread}
        // Below `lg` the drawer closes and keeps focus on its button, so no keyboard opens.
        onPicked={desktop ? () => main.current?.querySelector('textarea')?.focus() : undefined}
        onDelete={(id) => {
          sessions.deleteThread(id)
          sessions.openToday()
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
          threads={threads}
          brief={brief}
          onToday={goTo(sessions.openToday)}
          onThread={(id) => goTo(() => sessions.openThread(id))()}
        />
      </main>
      <TourButton />
    </div>
  )
}
