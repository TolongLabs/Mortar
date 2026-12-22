/**
 * The Mortar AI rail: the Today tab with its new-thread picker, the booking
 * threads used today indented under it, each with its two options, and then the
 * older threads and earlier days under Earlier.
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Calendar, EllipsisVertical, Plus, Trash2 } from 'lucide-react'
import { todayInMalaysia, type Booking } from '@mortar/core'
import { FocusScrim } from '@/components/layout/FocusScrim'
import { Reveal } from '@/components/layout/AppSidebar'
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
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { notify } from '@/components/ui/toastConfig'
import { useSnapshot } from '@/lib/data'
import { cn } from '@/lib/utils'
import type { Chat } from './chatSessions'
import { useChatStore } from './chatStore'
import { dayName } from './dayName'
import { ThreadName } from './ThreadName'
import { useQueue } from './useQueue'

export type Thread = { chat: Chat; booking: Booking }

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

function TodayTab({
  expanded,
  current,
  onOpen,
  onPick,
  onPicked
}: {
  expanded: boolean
  current: boolean
  onOpen: () => void
  onPick: (bookingId: string) => void
  /** Takes focus once the picker has closed on a pick. Without it, focus returns to +. */
  onPicked?: () => void
}) {
  const [picking, setPicking] = useState(false)
  const tab = useRef<HTMLDivElement>(null)
  const findTab = useCallback(() => tab.current, [])
  const picked = useRef(false)

  // One tree in both widths, so the link stays mounted and moves with the rail.
  return (
    <>
      <Popover modal open={picking} onOpenChange={setPicking}>
        {/* The picker opens under the whole tab, though its + is at the right end. */}
        <PopoverAnchor asChild>
          <div
            ref={tab}
            data-today-tab=""
            className={cn(
              'mt-2 flex h-9 shrink-0 items-center overflow-hidden rounded-v2-sm text-v2-text transition-[width,margin] duration-[240ms] motion-reduce:transition-none',
              expanded ? 'w-full' : 'ml-1.5 w-9',
              current || picking ? 'bg-v2-nav-active shadow-v2-raised' : 'hover:bg-v2-hover'
            )}
          >
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    to="/ai"
                    onClick={onOpen}
                    aria-current={current ? 'page' : undefined}
                    aria-label={expanded ? undefined : 'Today'}
                    className={cn(
                      'flex h-full min-w-0 flex-1 items-center gap-2 rounded-v2-sm px-[9px] text-[14px] leading-5',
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
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="New booking thread"
                  className={cn(
                    'mr-0.5 flex size-8 shrink-0 items-center justify-center rounded-v2-sm',
                    // A tab that is not lit turns the hover colour itself, so the button lifts off it.
                    current || picking ? 'hover:bg-v2-hover' : 'hover:bg-v2-surface',
                    RING
                  )}
                >
                  <Plus aria-hidden="true" className="size-4" />
                </button>
              </PopoverTrigger>
            )}
          </div>
        </PopoverAnchor>
        <PopoverContent
          align="start"
          sideOffset={8}
          aria-label="New booking thread"
          collisionPadding={8}
          onCloseAutoFocus={(e) => {
            if (picked.current && onPicked) {
              e.preventDefault()
              onPicked()
            }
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
  // The menu opens under the row's left edge, though the dots are at its right end.
  const [offset, setOffset] = useState(0)
  const dots = useRef<HTMLButtonElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const findRow = useCallback(() => row.current, [])
  const { booking } = thread
  /** Set while Delete Thread opens its dialog, which takes focus itself. */
  const deleting = useRef(false)

  return (
    <li>
      <DropdownMenu
        modal
        open={menu}
        onOpenChange={(next) => {
          if (next) setOffset((dots.current?.offsetWidth ?? 0) - (row.current?.offsetWidth ?? 0))
          setMenu(next)
        }}
      >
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
          <DropdownMenuTrigger asChild>
            <button
              ref={dots}
              type="button"
              aria-label={`Thread options for ${booking.buyer.name} · ${booking.unit}`}
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-v2-sm text-v2-text-secondary focus-visible:opacity-100 group-focus-within/thread:opacity-100 group-hover/thread:opacity-100 pointer-coarse:opacity-100 [@media(hover:none)]:opacity-100',
                current || menu ? 'opacity-100 hover:bg-v2-hover' : 'opacity-0 hover:bg-v2-surface',
                RING
              )}
            >
              <EllipsisVertical aria-hidden="true" className="size-4" />
            </button>
          </DropdownMenuTrigger>
        </div>
        <DropdownMenuContent
          align="start"
          sideOffset={8}
          alignOffset={offset}
          aria-label="Thread options"
          className="w-[208px]"
          onCloseAutoFocus={(e) => {
            if (deleting.current) e.preventDefault()
            deleting.current = false
          }}
        >
          <DropdownMenuItem asChild>
            <Link to={`/bookings/${encodeURIComponent(booking.id)}`}>
              <ArrowUpRight aria-hidden="true" />
              Open Booking
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            data-variant="destructive"
            onSelect={() => {
              deleting.current = true
              onDelete(dots.current)
            }}
          >
            <Trash2 aria-hidden="true" />
            Delete Thread
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FocusScrim open={menu} around={findRow} />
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
  threads,
  days,
  activeId,
  onToday,
  onThread,
  onDay,
  onPick,
  onPicked,
  onDelete
}: {
  expanded: boolean
  threads: Thread[]
  /** Earlier days' chats. */
  days: Chat[]
  /** The open chat; Today's when it is none of the others. */
  activeId: string
  onToday: () => void
  onThread: (bookingId: string) => void
  onDay: (chatId: string) => void
  /** A booking picked for a thread. */
  onPick: (bookingId: string) => void
  onPicked?: () => void
  /** `false` when the thread could not be deleted, and stays. */
  onDelete: (chat: Chat) => Promise<boolean>
}) {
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
  const [asked, setAsked] = useState<Thread | null>(null)
  /** The control to hand focus back to when the dialog closes. */
  const back = useRef<HTMLElement | null>(null)
  const rail = useRef<HTMLDivElement>(null)

  const row = (thread: Thread) => (
    <ThreadTab
      key={thread.chat.id}
      thread={thread}
      current={thread.chat.id === activeId}
      onOpen={() => onThread(thread.booking.id)}
      onDelete={(dots) => {
        back.current = dots
        setAsked(thread)
      }}
    />
  )

  return (
    <div ref={rail} className="flex min-h-0 flex-1 flex-col">
      <TodayTab
        expanded={expanded}
        current={!threads.some((t) => t.chat.id === activeId) && !days.some((c) => c.id === activeId)}
        onOpen={onToday}
        onPick={onPick}
        onPicked={onPicked}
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
                    <DayTab key={chat.id} chat={chat} current={chat.id === activeId} onOpen={() => onDay(chat.id)} />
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
      <Dialog open={asked !== null} onOpenChange={(open) => !open && !deleting && setAsked(null)}>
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
            <DialogDescription>The booking and its approved tasks stay.</DialogDescription>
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
                const deleted = await onDelete(asked.chat)
                setDeleting(false)
                if (deleted) back.current = null
                else notify.error('Could Not Delete The Thread. Try Again.')
                setAsked(null)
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
