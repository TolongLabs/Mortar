/**
 * Mortar AI, where every persona lands, on Today: the person's one thread. Until
 * the first question the composer sits in the middle, between a heading and the
 * suggested questions and queue; after it the composer is pinned under the thread
 * and the queue is one scroll up. It runs the same request, answer and approve
 * flow as the Ask Mortar AI modal. The thread lives in memory only.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { Calendar, Menu } from 'lucide-react'
import { QUEUE_QUESTION } from '@mortar/core'
import { ChatThread } from '@/components/brain/ChatThread'
import { Composer } from '@/components/brain/Composer'
import { QueueCards } from '@/components/brain/QueueCards'
import { SuggestionChips } from '@/components/brain/SuggestionChips'
import { ThreadScroller } from '@/components/brain/ThreadScroller'
import type { Chat, ChatSessions } from '@/components/brain/chatSessions'
import { useChatStore } from '@/components/brain/chatStore'
import { useAsk } from '@/components/brain/useAsk'
import { BrandRow, Reveal, SidebarShell, useIsDesktop, useSidebarCollapsed } from '@/components/layout/AppSidebar'
import { ModeSwitch } from '@/components/layout/ModeSwitch'
import { ProfileMenu } from '@/components/layout/ProfileMenu'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { useWorkspaceSync } from '@/components/layout/useWorkspaceSync'
import { NotificationPopover } from '@/components/ui/NotificationPopover'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { TourButton } from '@/tour/TourButton'

/** Suggested questions on the page, `What Needs Me Today?` first. */
const QUESTIONS = 3

/** The rail's one entry, and the only thread there is. */
function TodayLink({ expanded, onOpen }: { expanded: boolean; onOpen: () => void }) {
  // One tree in both widths, so the link stays mounted and moves with the rail.
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Link
            to="/ai"
            onClick={onOpen}
            aria-current="page"
            aria-label={expanded ? undefined : 'Today'}
            className={cn(
              'mt-2 flex h-9 shrink-0 items-center gap-2 overflow-hidden rounded-v2-sm bg-v2-nav-active px-[9px] text-[14px] leading-5 text-v2-text shadow-v2-raised outline-none transition-[width,margin] duration-[240ms] focus-visible:ring-2 focus-visible:ring-v2-focus motion-reduce:transition-none',
              expanded ? 'w-full' : 'ml-1.5 w-9'
            )}
          >
            <Calendar aria-hidden="true" className="size-[18px] shrink-0" />
            <Reveal show={expanded}>Today</Reveal>
          </Link>
        </TooltipTrigger>
        {!expanded && <TooltipContent side="right">Today</TooltipContent>}
      </Tooltip>
    </TooltipProvider>
  )
}

/** Today: one composer, in the middle until the first question and under the thread after it. */
function ChatPane({ chat, sessions }: { chat: Chat; sessions: ChatSessions }) {
  const composer = useAsk(sessions, chat)
  const { context, chips, ask, retry } = composer
  const { profile } = usePersona()
  const reduce = useReducedMotion()

  const thinking = chat.pending !== null
  const started = chat.turns.length > 0 || thinking
  const last = chat.turns[chat.turns.length - 1]
  const missed = !thinking && !!last && !last.answer && !last.reply
  const suggestions = (
    <SuggestionChips
      questions={[QUEUE_QUESTION, ...chips].slice(0, QUESTIONS)}
      onAsk={(q) => void ask(q)}
      icons={false}
    />
  )

  // The composer keeps its place among these children, so it stays the same element before and after.
  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col',
        !started && 'overflow-y-auto pb-[60px] pt-[76px] lg:pb-6 lg:pt-4 lg:[justify-content:safe_center]'
      )}
    >
      {started ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* The newest turn is at least as tall as the box, so its question can reach the top. */}
          <ThreadScroller chat={chat} className="scroll-pt-6 px-4 [container-type:size] sm:px-6">
            <div
              className={cn(
                // The room above the newest question is its own, so nothing before it shows there.
                'mx-auto flex w-full max-w-[720px] flex-col gap-6 py-6 [&_[data-turn]:last-child]:pt-4',
                // Not after a miss: the questions offered again belong right under the answer.
                !missed && '[&_[data-turn]:last-child]:min-h-[calc(100cqh-3rem)]'
              )}
            >
              <QueueCards />
              <ChatThread chat={chat} sessions={sessions} context={context} onRetry={retry} />
              {missed && suggestions}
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
          <QueueCards />
        </div>
      )}
    </div>
  )
}

export function MortarAiPage() {
  const sessions = useChatStore()!
  const chat = sessions.active
  const desktop = useIsDesktop()
  const [railOpen, setRailOpen] = useState(false)
  const [collapsed, toggle] = useSidebarCollapsed()
  useWorkspaceSync()

  // The drawer never collapses, and leaves the bell and the switch to the top bar.
  const rail = (expanded: boolean) => (
    <div className="flex h-full flex-col gap-1 p-3">
      <BrandRow expanded={expanded} onToggle={desktop ? toggle : undefined} bell={desktop} />
      {desktop && (
        <div className="flex shrink-0 flex-col">
          <ModeSwitch compact={!expanded} />
        </div>
      )}
      <TodayLink expanded={expanded} onOpen={() => setRailOpen(false)} />
      <div className="min-h-0 flex-1" />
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
            >
              <SheetTitle className="sr-only">Menu</SheetTitle>
              {rail(true)}
            </SheetContent>
          </Sheet>
        </>
      )}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-v2-shell lg:rounded-v2-xl lg:shadow-v2-shell">
        <h1 className="sr-only">Mortar AI</h1>
        <ChatPane key={chat.id} chat={chat} sessions={sessions} />
      </main>
      <TourButton />
    </div>
  )
}
