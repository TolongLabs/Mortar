/**
 * Mortar AI, where every persona lands: the chats on a left rail, the thread in
 * the middle and the composer pinned under it. It runs the same request, answer
 * and approve flow as the Ask Mortar AI modal. Chats live in memory only.
 */
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Menu } from 'lucide-react'
import { QUEUE_QUESTION } from '@mortar/core'
import { ChatThread } from '@/components/brain/ChatThread'
import { Composer } from '@/components/brain/Composer'
import { QueueCards } from '@/components/brain/QueueCards'
import { SuggestionChips } from '@/components/brain/SuggestionChips'
import type { Chat, ChatSessions } from '@/components/brain/chatSessions'
import { useChatStore } from '@/components/brain/chatStore'
import { CHIP_LIMIT, useAsk } from '@/components/brain/useAsk'
import { useExpired } from '@/components/brain/useExpired'
import { MortarMark } from '@/components/brand/MortarMark'
import { useIsDesktop } from '@/components/layout/AppSidebar'
import { ModeSwitch } from '@/components/layout/ModeSwitch'
import { ProfileMenu } from '@/components/layout/ProfileMenu'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { useWorkspaceSync } from '@/components/layout/useWorkspaceSync'
import { Button } from '@/components/ui/button'
import { NotificationPopover } from '@/components/ui/NotificationPopover'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

/** A past chat, marked while one of its proposals still waits for an answer. */
function ChatLink({ chat, active, onOpen }: { chat: Chat; active: boolean; onOpen: () => void }) {
  const last = chat.pending ? undefined : chat.turns[chat.turns.length - 1]
  // The one that expires last keeps the mark until nothing is left to approve.
  const open = last?.actions
    ?.filter((action) => !chat.decisions[action.id])
    .sort((a, b) => b.expiresAt.localeCompare(a.expiresAt))[0]
  const expired = useExpired(open?.expiresAt)
  const title = chat.turns[0]?.question ?? chat.pending?.question
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? 'true' : undefined}
        className={cn(
          'flex h-9 w-full items-center gap-2 rounded-v2-sm px-2 text-left text-[14px] leading-5 outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-v2-focus',
          active ? 'bg-v2-nav-active text-v2-text shadow-v2-raised' : 'text-v2-text-secondary hover:bg-v2-hover'
        )}
      >
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {open && !expired && (
          <span className="size-2 shrink-0 rounded-full bg-v2-accent">
            <span className="sr-only">Proposal Waiting</span>
          </span>
        )}
      </button>
    </li>
  )
}

/** One chat: its thread, and the composer holding its own draft and photo. */
function ChatPane({ chat, sessions }: { chat: Chat; sessions: ChatSessions }) {
  const composer = useAsk(sessions, chat)
  const { context, chips, ask } = composer
  const thread = useRef<HTMLDivElement>(null)

  const thinking = chat.pending !== null
  const empty = chat.turns.length === 0 && !thinking
  const last = chat.turns[chat.turns.length - 1]
  const missed = !thinking && !!last && !last.answer && !last.reply
  const suggestions = [QUEUE_QUESTION, ...chips].slice(0, CHIP_LIMIT)

  // The newest exchange comes into view; an empty chat starts at its queue.
  useEffect(() => {
    const box = thread.current
    const turns = box?.querySelectorAll('[data-turn], [data-pending]')
    const newest = turns?.[turns.length - 1]
    // Only the thread scrolls: `scrollIntoView` would move the whole window too.
    if (box && newest) box.scrollTop += newest.getBoundingClientRect().top - box.getBoundingClientRect().top
  }, [chat.id, chat.turns.length, thinking])

  return (
    <>
      <div ref={thread} className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4 py-6">
          <QueueCards />
          <ChatThread chat={chat} sessions={sessions} context={context} onAsk={(q) => void ask(q)} bookingCards />
          {(empty || missed) && <SuggestionChips questions={suggestions} onAsk={(q) => void ask(q)} icons={false} />}
        </div>
      </div>
      <Composer composer={composer} busy={thinking} multiline />
    </>
  )
}

export function MortarAiPage() {
  const sessions = useChatStore()!
  const chat = sessions.active
  const desktop = useIsDesktop()
  const [railOpen, setRailOpen] = useState(false)
  useWorkspaceSync()

  const past = sessions.chats.filter((c) => c.turns.length > 0 || c.pending)

  const rail = (
    <div className="flex h-full flex-col gap-1 p-3">
      <div className="flex shrink-0 items-center gap-3 px-1 py-2">
        <Link
          to="/app"
          aria-label="Mortar home"
          className="flex size-9 shrink-0 items-center justify-center rounded-v2-sm bg-v2-surface outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
        >
          <MortarMark size={22} title="" />
        </Link>
        <span className="min-w-0 flex-1 text-[17px] font-bold leading-[22px] tracking-[-0.01em] text-v2-text">
          Mortar
        </span>
        {desktop && <NotificationPopover />}
      </div>
      {desktop && (
        <div className="flex shrink-0 flex-col pt-1">
          <ModeSwitch />
        </div>
      )}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="mt-2.5 shrink-0"
        onClick={() => {
          sessions.startChat()
          setRailOpen(false)
        }}
      >
        New Chat
      </Button>
      <nav aria-label="Past chats" className="mt-2 min-h-0 flex-1 overflow-y-auto">
        <ul className="flex flex-col gap-0.5">
          {past.map((c) => (
            <ChatLink
              key={c.id}
              chat={c}
              active={c.id === chat.id}
              onOpen={() => {
                sessions.openChat(c.id)
                setRailOpen(false)
              }}
            />
          ))}
        </ul>
      </nav>
      <ProfileMenu />
      <div className="mt-1 flex w-full shrink-0 justify-center">
        <ThemeToggle />
      </div>
    </div>
  )

  return (
    <div
      data-app-shell=""
      className="flex h-dvh flex-col overflow-hidden bg-v2-canvas font-v2-sans lg:flex-row lg:gap-4 lg:p-4"
    >
      {desktop ? (
        <aside
          aria-label="Chats"
          className="h-full w-[232px] shrink-0 overflow-hidden rounded-v2-xl bg-v2-sidebar shadow-v2-shell"
        >
          {rail}
        </aside>
      ) : (
        <>
          <div className="flex h-14 shrink-0 items-center gap-2 border-b border-v2-hairline bg-v2-sidebar px-3 sm:px-6">
            <button
              type="button"
              aria-label="Open chats"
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
              <SheetTitle className="sr-only">Chats</SheetTitle>
              {rail}
            </SheetContent>
          </Sheet>
        </>
      )}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-v2-shell lg:rounded-v2-xl lg:shadow-v2-shell">
        <h1 className="sr-only">Mortar AI</h1>
        <ChatPane key={chat.id} chat={chat} sessions={sessions} />
      </main>
    </div>
  )
}
