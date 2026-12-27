/**
 * Mortar AI lists today's booking threads under Today and older chats under
 * Earlier. Today's menu lets users find a booking or start a new one.
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Calendar, EllipsisVertical, FilePlus, Search, Trash2 } from 'lucide-react'
import { todayInMalaysia, type Booking } from '@mortar/core'
import { FocusScrim } from '@/components/layout/FocusScrim'
import { Reveal } from '@/components/layout/Reveal'
import { searchBookings } from '@/components/layout/searchBookings'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { notify } from '@/components/ui/toastConfig'
import { useSnapshot } from '@/lib/data'
import { canPersonaOpen, usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { BookingDialog } from './BookingDialog'
import type { Chat } from './chatSessions'
import { useChatStore } from './chatStore'
import { dayName } from './dayName'
import { ThreadName } from './ThreadName'
import { useQueue } from './useQueue'

export type Thread = { chat: Chat; booking: Booking }

/** The open chat, Today's when it is none of the others, and the threads the person may open. */
export function useThreads() {
  const sessions = useChatStore()!
  const { snapshot } = useSnapshot()
  const bookings = useMemo(() => new Map(snapshot?.bookings.map((b) => [b.id, b])), [snapshot])
  // Only a booking the person may still open has a thread to show, and one Ask opened but never used is not listed.
  const threads = sessions.threads.flatMap((chat): Thread[] => {
    const booking = bookings.get(chat.bookingId!)
    const used = !chat.askOnly || chat.turns.length > 0 || chat.pending || chat.savedId
    return booking && used ? [{ chat, booking }] : []
  })
  const open = threads.find((t) => t.chat.id === sessions.active.id)
  const earlier = sessions.days.find((c) => c.id === sessions.active.id)
  return { sessions, threads, open, earlier, chat: open?.chat ?? earlier ?? sessions.today }
}

/** The question box of the chat beside the sidebar. An earlier day has none. */
const questionBox = () => document.querySelector<HTMLTextAreaElement>('main textarea')

/**
 * Shows that Today heard the press: the question box takes the focus, one ring leaves it, and the thread's end comes
 * into view. From the drawer the box is not focused, so no keyboard opens, and the ring waits for the drawer to go.
 */
function answerToday({ drawer, reduce }: { drawer: boolean; reduce: boolean }) {
  const box = questionBox()!
  if (!drawer) box.focus({ preventScroll: true })
  const ring = (color: string, away: number) => ({ outline: `4px solid ${color}`, outlineOffset: `${away}px` })
  const soft = 'color-mix(in srgb, var(--v2-focus) 32%, transparent)'
  box.parentElement!.animate?.([ring(soft, 0), ring('transparent', reduce ? 0 : 8)], {
    duration: 600,
    delay: drawer ? 200 : 0,
    easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)'
  })
  const thread = document.querySelector<HTMLElement>('main [data-thread]')
  thread?.scrollTo?.({ top: thread.scrollHeight, behavior: reduce ? 'instant' : 'smooth' })
}

/** The focus ring of the rail's controls. */
const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus'

/** Rows shown under Earlier before Show All. */
const EARLIER_SHOWN = 10

/** The bookings to start a thread on: those that need the person today, or what the search finds. */
function PickerList({ onPick }: { onPick: (bookingId: string) => void }) {
  const { snapshot } = useSnapshot()
  const lost = useChatStore()?.lost
  const queue = useQueue()
  const [query, setQuery] = useState('')

  const needs = useMemo(
    () => [...new Set([...(queue?.actions ?? []), ...(queue?.tasks ?? [])].map((row) => row.bookingId))],
    [queue]
  )
  const today = !query.trim() && needs.length > 0
  const matches = useMemo(() => {
    const all = (snapshot?.bookings ?? []).filter((b) => !lost?.includes(b.id))
    return searchBookings(today ? all.filter((b) => needs.includes(b.id)) : all, query, needs)
  }, [snapshot, lost, today, needs, query])

  return (
    <>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && query.trim() && matches[0]) {
            e.preventDefault()
            onPick(matches[0].id)
          }
        }}
        placeholder="Find a booking"
        aria-label="Find a booking"
        className={cn(
          'h-9 w-full shrink-0 rounded-v2-sm bg-v2-hover px-2.5 text-[13px] leading-[18px] text-v2-text placeholder:text-v2-text-secondary',
          RING
        )}
      />
      {today && <p className="px-2.5 pb-1 pt-2.5 text-[12px] leading-4 text-v2-text-muted">Needs You Today</p>}
      {matches.length === 0 ? (
        <p className="px-2.5 py-2 text-[13px] text-v2-text-muted">No Booking Matches</p>
      ) : (
        <ul aria-label="Bookings" className={cn('flex min-h-0 flex-col overflow-y-auto', !today && 'pt-1')}>
          {matches.map((b) => (
            <li key={b.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onPick(b.id)}
                className={cn(
                  'flex h-9 w-full items-center rounded-v2-sm px-2.5 text-left text-[13px] leading-[18px] hover:bg-v2-hover',
                  RING
                )}
              >
                <ThreadName booking={b} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** A row's three dots and their menu: Open Booking on a thread, or find and add on Today, then Delete Thread. */
function ThreadOptions({
  findRow,
  name,
  current,
  open,
  onOpenChange,
  bookingId,
  onFind,
  onAdd,
  empty,
  onDelete
}: {
  /** The row the menu opens under. A stable function. */
  findRow: () => HTMLElement | null
  name: string
  current: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  bookingId?: string
  /** Opens the picker, and is told where focus came from. */
  onFind?: (dots: HTMLButtonElement | null) => void
  onAdd?: (dots: HTMLButtonElement | null) => void
  /** Nothing is in the thread to delete. */
  empty?: boolean
  /** Asks before it deletes, and is told where focus came from. */
  onDelete: (dots: HTMLButtonElement | null) => void
}) {
  // The menu opens under the row's left edge, though the dots are at its right end.
  const [offset, setOffset] = useState(0)
  const dots = useRef<HTMLButtonElement>(null)
  /** Set while an option opens the picker or the dialog, which takes focus itself. */
  const moving = useRef(false)
  const touched = useRef(false)
  const change = (next: boolean) => {
    if (next) setOffset(findRow()!.getBoundingClientRect().left - dots.current!.getBoundingClientRect().left)
    onOpenChange(next)
  }

  return (
    <>
      <DropdownMenu modal open={open} onOpenChange={change}>
        <DropdownMenuTrigger asChild>
          <button
            ref={dots}
            type="button"
            aria-label={`Thread options for ${name}`}
            // A tap opens it as it ends. Opened as it begins, the menu lets the tap fall on the drawer's scrim, which
            // closes the drawer.
            onPointerDown={(e) => {
              touched.current = e.pointerType === 'touch'
              if (touched.current) e.preventDefault()
            }}
            onClick={() => touched.current && change(true)}
            className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-v2-sm text-v2-text-secondary focus-visible:opacity-100 group-focus-within/thread:opacity-100 group-hover/thread:opacity-100 pointer-coarse:opacity-100 [@media(hover:none)]:opacity-100',
              current || open ? 'opacity-100 hover:bg-v2-hover' : 'opacity-0 hover:bg-v2-surface',
              RING
            )}
          >
            <EllipsisVertical aria-hidden="true" className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          sideOffset={8}
          alignOffset={offset}
          aria-label="Thread options"
          className="w-[208px]"
          onCloseAutoFocus={(e) => {
            if (moving.current) e.preventDefault()
            moving.current = false
          }}
        >
          {bookingId ? (
            <DropdownMenuItem asChild>
              <Link to={`/bookings/${encodeURIComponent(bookingId)}`}>
                <ArrowUpRight aria-hidden="true" />
                Open Booking
              </Link>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onSelect={() => {
                moving.current = true
                onFind!(dots.current)
              }}
            >
              <Search aria-hidden="true" />
              Find My Bookings
            </DropdownMenuItem>
          )}
          {onAdd && (
            <DropdownMenuItem
              onSelect={() => {
                moving.current = true
                onAdd(dots.current)
              }}
            >
              <FilePlus aria-hidden="true" />
              Add Booking
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            data-variant="destructive"
            disabled={empty}
            onSelect={() => {
              moving.current = true
              onDelete(dots.current)
            }}
          >
            <Trash2 aria-hidden="true" />
            Delete Thread
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FocusScrim open={open} around={findRow} />
    </>
  )
}

function TodayTab({
  expanded,
  current,
  empty,
  onOpen,
  onPick,
  onPicked,
  onNavigate,
  onDelete
}: {
  expanded: boolean
  current: boolean
  empty: boolean
  onOpen: () => void
  onPick: (bookingId: string) => void
  /** Takes focus once the picker has closed on a pick. Closed without one, it returns to the dots. */
  onPicked: () => void
  onNavigate?: () => void
  onDelete: (dots: HTMLButtonElement | null) => void
}) {
  const reduce = useReducedMotion()
  const [menu, setMenu] = useState(false)
  const [picking, setPicking] = useState(false)
  const { persona } = usePersona()
  const canAdd = canPersonaOpen(persona, '/import')
  const [adding, setAdding] = useState(false)
  const dots = useRef<HTMLButtonElement | null>(null)
  const tab = useRef<HTMLDivElement>(null)
  const findTab = useCallback(() => tab.current, [])
  const picked = useRef(false)
  const press = () => {
    // The tab is seen to go down and come back however short the press was, and from the keyboard too.
    tab.current!.animate?.([{ backgroundColor: 'var(--v2-strong)', ...(reduce ? {} : { scale: 0.98 }) }, {}], 240)
    onOpen()
  }

  // One tree in both widths, so the link stays mounted and moves with the rail.
  return (
    <>
      <Popover modal open={picking} onOpenChange={setPicking}>
        {/* The picker opens where the menu was, under the whole tab. */}
        <PopoverAnchor asChild>
          <div
            ref={tab}
            data-today-tab=""
            className={cn(
              'group/thread relative isolate mt-2 flex h-9 shrink-0 items-center overflow-hidden rounded-v2-sm text-v2-text transition-[width,margin] duration-[240ms] motion-safe:has-[a:active]:scale-[0.98] motion-reduce:transition-none',
              expanded ? 'w-full' : 'ml-1.5 w-9',
              (current || menu || picking) && 'bg-v2-nav-active shadow-v2-raised'
            )}
          >
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    to="/ai"
                    onClick={press}
                    aria-current={current ? 'page' : undefined}
                    aria-label={expanded ? undefined : 'Today'}
                    className={cn(
                      'flex h-full min-w-0 flex-1 items-center gap-2 rounded-v2-sm px-[9px] text-[14px] leading-5',
                      // It lights the whole tab, and the dots light only themselves, so the two never light together.
                      'before:absolute before:inset-0 before:-z-10 before:transition-colors before:duration-[var(--motion-fast)] hover:before:bg-v2-text/6 active:before:bg-v2-text/12',
                      RING
                    )}
                  >
                    <Calendar aria-hidden="true" className="size-[18px] shrink-0" />
                    <Reveal show={expanded}>Today</Reveal>
                  </Link>
                </TooltipTrigger>
                {!expanded && <TooltipContent side="right">Today</TooltipContent>}
              </Tooltip>
            </TooltipProvider>
            {expanded && (
              <ThreadOptions
                findRow={findTab}
                name="Today"
                current={current}
                open={menu}
                onOpenChange={setMenu}
                onFind={(from) => {
                  dots.current = from
                  setPicking(true)
                }}
                onAdd={
                  canAdd
                    ? (from) => {
                        dots.current = from
                        setAdding(true)
                      }
                    : undefined
                }
                empty={empty}
                onDelete={onDelete}
              />
            )}
          </div>
        </PopoverAnchor>
        <PopoverContent
          align="start"
          sideOffset={8}
          aria-label="Find My Bookings"
          collisionPadding={8}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            if (picked.current) onPicked()
            else dots.current?.focus()
            picked.current = false
          }}
          className="flex max-h-(--radix-popover-content-available-height) w-[264px] flex-col p-2 shadow-v2-overlay"
        >
          <PickerList
            onPick={(id) => {
              picked.current = true
              setPicking(false)
              onPick(id)
            }}
          />
        </PopoverContent>
      </Popover>
      <FocusScrim open={picking} around={findTab} />
      {adding && canAdd && (
        <BookingDialog
          request={{ kind: 'create', fields: {} }}
          onClose={() => {
            setAdding(false)
            dots.current?.focus()
          }}
          onNavigate={onNavigate}
        />
      )}
    </>
  )
}

function ThreadTab({
  thread,
  current,
  onOpen,
  onDelete
}: {
  thread: Thread
  current: boolean
  onOpen: () => void
  /** Asks before it deletes, and is told where focus came from. */
  onDelete: (dots: HTMLButtonElement | null) => void
}) {
  const [menu, setMenu] = useState(false)
  const row = useRef<HTMLDivElement>(null)
  const findRow = useCallback(() => row.current, [])
  const { booking } = thread

  return (
    <li>
      <div
        ref={row}
        className={cn(
          'group/thread flex h-8 items-center rounded-v2-sm',
          current || menu ? 'bg-v2-nav-active shadow-v2-raised' : 'hover:bg-v2-hover'
        )}
      >
        <Link
          to="/ai"
          onClick={onOpen}
          aria-current={current ? 'page' : undefined}
          className={cn(
            'flex h-full min-w-0 flex-1 items-center rounded-v2-sm pl-2 text-[13px] leading-[18px] text-v2-text',
            RING
          )}
        >
          <ThreadName booking={booking} />
        </Link>
        <ThreadOptions
          findRow={findRow}
          name={`${booking.buyer.name} · ${booking.unit}`}
          current={current}
          open={menu}
          onOpenChange={setMenu}
          bookingId={booking.id}
          onDelete={onDelete}
        />
      </div>
    </li>
  )
}

function DayTab({ chat, current, onOpen }: { chat: Chat; current: boolean; onOpen: () => void }) {
  return (
    <li>
      <Link
        to="/ai"
        onClick={onOpen}
        aria-current={current ? 'page' : undefined}
        className={cn(
          'flex h-8 items-center rounded-v2-sm pl-2 text-[13px] leading-[18px] text-v2-text',
          current ? 'bg-v2-nav-active shadow-v2-raised' : 'hover:bg-v2-hover',
          RING
        )}
      >
        {dayName(chat.day!)}
      </Link>
    </li>
  )
}

const LIST = 'ml-[17px] flex shrink-0 flex-col gap-0.5 border-l border-v2-hairline py-0.5 pl-[5px] pr-0.5'

/** Today and, while the rail is open, the threads under it, newest activity first. */
export function ThreadRail({
  expanded,
  onNavigate
}: {
  expanded: boolean
  /** In the drawer: closes it. */
  onNavigate?: () => void
}) {
  const { sessions, threads, chat } = useThreads()
  const { days } = sessions
  const activeId = chat.id
  const reduce = !!useReducedMotion()
  const openThread = (bookingId: string) => {
    sessions.openThread(bookingId)
    onNavigate?.()
  }
  const openDay = (chatId: string) => {
    sessions.openChat(chatId)
    onNavigate?.()
  }
  const [deleting, setDeleting] = useState(false)
  const [all, setAll] = useState(false)
  const earlierList = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    // Show All goes away, so the keyboard lands on the first row it brought.
    if (all) earlierList.current?.children[EARLIER_SHOWN]?.querySelector<HTMLElement>('a')?.focus()
  }, [all])
  const day = todayInMalaysia()
  const isToday = (t: Thread) => todayInMalaysia(new Date(t.chat.at)) === day
  const todays = threads.filter(isToday)
  const earlier = [
    ...threads.filter((t) => !isToday(t)).map((thread) => ({ chat: thread.chat, thread })),
    ...days.map((chat) => ({ chat, thread: undefined }))
  ].sort((a, b) => b.chat.at.localeCompare(a.chat.at))
  /** The chat the dialog asks about. It keeps its words while it closes. */
  const [asked, setAsked] = useState<Chat | null>(null)
  const [asking, setAsking] = useState(false)
  /** The control to hand focus back to when the dialog closes. */
  const back = useRef<HTMLElement | null>(null)
  const rail = useRef<HTMLDivElement>(null)
  const askDelete = (chat: Chat, dots: HTMLButtonElement | null) => {
    back.current = dots
    setAsked(chat)
    setAsking(true)
  }
  const { today } = sessions

  const row = (thread: Thread) => (
    <ThreadTab
      key={thread.chat.id}
      thread={thread}
      current={thread.chat.id === activeId}
      onOpen={() => openThread(thread.booking.id)}
      onDelete={(dots) => askDelete(thread.chat, dots)}
    />
  )

  return (
    <div ref={rail} className="flex min-h-0 flex-1 flex-col">
      <TodayTab
        expanded={expanded}
        current={activeId === today.id}
        empty={today.turns.length === 0 && !today.pending && !today.unread}
        onDelete={(dots) => askDelete(today, dots)}
        onOpen={() => {
          // Drawn first, so it is Today's box that answers.
          flushSync(sessions.openToday)
          answerToday({ drawer: !!onNavigate, reduce })
          onNavigate?.()
        }}
        onPick={openThread}
        onNavigate={onNavigate}
        // The drawer hands focus to its own button, so no keyboard opens.
        onPicked={() => !onNavigate && questionBox()?.focus()}
      />
      {expanded && (
        <div className="mt-1 flex min-h-0 flex-col overflow-y-auto">
          {todays.length > 0 && (
            <ul aria-label="Booking threads" className={LIST}>
              {todays.map(row)}
            </ul>
          )}
          {earlier.length > 0 && (
            <>
              <h2 className="px-2.5 pb-1 pt-3 text-[12px] leading-4 text-v2-text-secondary">Earlier</h2>
              <ul ref={earlierList} aria-label="Earlier threads" className={LIST}>
                {(all ? earlier : earlier.slice(0, EARLIER_SHOWN)).map(({ chat, thread }) =>
                  thread ? (
                    row(thread)
                  ) : (
                    <DayTab key={chat.id} chat={chat} current={chat.id === activeId} onOpen={() => openDay(chat.id)} />
                  )
                )}
              </ul>
              {!all && earlier.length > EARLIER_SHOWN && (
                <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={() => setAll(true)}>
                  Show All
                </Button>
              )}
            </>
          )}
        </div>
      )}
      <Dialog open={asking} onOpenChange={(open) => !open && !deleting && setAsking(false)}>
        <DialogContent
          // Above the drawer (z-[71]), so below `lg` it dims too.
          overlayClassName="z-[72]"
          className="z-[73] max-w-[420px] rounded-v2-lg border-v2-hairline bg-v2-surface font-v2-sans text-v2-text shadow-v2-overlay"
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            // The thread's own dots, or Today once the thread is gone.
            const target = back.current?.isConnected
              ? back.current
              : rail.current?.querySelector<HTMLElement>('[data-today-tab] a')
            target?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>Delete This Thread?</DialogTitle>
            <DialogDescription>
              {asked?.bookingId
                ? 'The booking and its approved tasks stay.'
                : 'Your booking threads and approved tasks stay.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={async () => {
                if (!asked) return
                setDeleting(true)
                const deleted = await sessions.deleteThread(asked)
                setDeleting(false)
                if (deleted) {
                  back.current = null
                  sessions.openToday()
                } else notify.error('Could Not Delete The Thread. Try Again.')
                setAsking(false)
              }}
            >
              {deleting ? 'Deleting…' : 'Delete Thread'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
