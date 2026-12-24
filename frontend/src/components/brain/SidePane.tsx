/**
 * The chat page's right side pane: the bookings this chat named, today's threads and what waits for the person. It
 * stands beside a started chat from `lg`, and is a sheet in a narrower window and over the first view.
 */
import { useId, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronDown, PanelRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Booking } from '@mortar/core'
import { useIsDesktop } from '@/components/layout/AppSidebar'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { Fold } from '@/components/ui/fold'
import { cn } from '@/lib/utils'
import { Count, NOTHING, QueueRow, Retry, ROW, type OnRow } from './QueueCards'
import { ThreadName } from './ThreadName'
import type { Thread } from './ThreadRail'
import { questionCount } from './ThreadRows'
import type { Today } from './useToday'

const NAME = 'Side Panel'
const WIDTH = 304
const STORAGE_KEY = 'mortar.ai.pane'

function readChoice(): boolean | undefined {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved === null ? undefined : saved === 'open'
  } catch {
    return undefined
  }
}

/** Whether the person keeps the pane open, as this browser last left it, and the lists they folded on this visit. */
export function usePanePrefs() {
  const [choice, setChoice] = useState(readChoice)
  const [folded, setFolded] = useState<string[]>([])
  return {
    choice,
    choose: (open: boolean) => {
      setChoice(open)
      try {
        localStorage.setItem(STORAGE_KEY, open ? 'open' : 'closed')
      } catch {
        // Private mode: it holds for this visit only.
      }
    },
    folded,
    fold: (title: string, away: boolean) =>
      setFolded((was) => (away ? [...was, title] : was.filter((name) => name !== title)))
  }
}

export type PanePrefs = ReturnType<typeof usePanePrefs>

/** One chat's pane. `beside` is false over the first view, and `preferred` is whether it opens before any choice. */
export function useSidePane(prefs: PanePrefs, { beside, preferred }: { beside: boolean; preferred: boolean }) {
  const desktop = useIsDesktop()
  const wide = useMediaQuery('(min-width: 1280px)')
  const [sheet, setSheet] = useState(false)
  const [lead, setLead] = useState<string>()
  const from = useRef<HTMLElement>(null)
  const docked = desktop && beside
  const open = docked ? (prefs.choice ?? (wide && preferred)) : sheet
  return {
    prefs,
    docked,
    open,
    setSheet,
    lead,
    from,
    /** Makes a button open the pane, on one of its lists when named. Beside a chat the same press closes it. */
    opens: (list?: string) => ({
      type: 'button' as const,
      'aria-haspopup': docked ? undefined : ('dialog' as const),
      'aria-expanded': open,
      // The press moves no focus, so a question being typed keeps it, or has it back when the sheet closes.
      onMouseDown: (e: MouseEvent) => e.preventDefault(),
      onClick: (e: MouseEvent<HTMLElement>) => {
        if (docked) return prefs.choose(!open)
        const { activeElement, body } = document
        from.current = activeElement === body ? e.currentTarget : (activeElement as HTMLElement)
        if (list) prefs.fold(list, false)
        setLead(list)
        setSheet(true)
      }
    })
  }
}

export type SidePaneState = ReturnType<typeof useSidePane>

/** One list under a quiet heading that folds it. */
function Group({
  title,
  count,
  prefs,
  children
}: {
  title: string
  count?: number
  prefs: PanePrefs
  children: ReactNode
}) {
  const folded = prefs.folded.includes(title)
  return (
    <section aria-label={title}>
      <h2>
        <button
          type="button"
          aria-expanded={!folded}
          onClick={() => prefs.fold(title, !folded)}
          className={cn(ROW, 'h-8 items-center gap-1.5 text-[13px] leading-[18px] text-v2-text-secondary')}
        >
          {title}
          {count !== undefined && <span className="tabular-nums">{count}</span>}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'ml-auto size-3.5 shrink-0 text-v2-text-muted transition-transform duration-[var(--motion-fast)] motion-reduce:transition-none',
              folded && '-rotate-90'
            )}
          />
        </button>
      </h2>
      <Fold open={!folded}>
        <ul>{children}</ul>
      </Fold>
    </section>
  )
}

function PaneLists({
  prefs,
  narrow,
  named,
  threads,
  today,
  onRow,
  onThread
}: {
  prefs: PanePrefs
  /** Beside the chat, where a row has less room than in the sheet. */
  narrow: boolean
  /** The bookings the answers named, newest answer first. */
  named: Booking[]
  threads: Thread[]
  /** Today's lists. A booking thread and an earlier day have none. */
  today?: Today
  onRow: OnRow
  onThread: (bookingId: string) => void
}) {
  const { waiting, needsYou, changed = [], brief } = today ?? {}
  const loading = (
    <div className="flex flex-col gap-4 px-2 pt-2">
      <Skeleton className="h-5 rounded-v2-xs" />
      <Skeleton className="h-5 rounded-v2-xs" />
    </div>
  )
  return (
    <>
      {named.length > 0 && (
        <Group title="Bookings" prefs={prefs}>
          {named.map((booking) => (
            <li key={booking.id}>
              <Link
                to={`/bookings/${booking.id}`}
                className={cn(ROW, 'h-9 items-center justify-between gap-3 text-[14px] leading-5 text-v2-text')}
              >
                <ThreadName booking={booking} />
                <span className="shrink-0 font-v2-mono text-[12px] text-v2-text-secondary">{booking.id}</span>
              </Link>
            </li>
          ))}
        </Group>
      )}
      {threads.length > 0 && (
        <Group title="Threads" prefs={prefs}>
          {threads.map(({ chat, booking }) => (
            <li key={chat.id}>
              <button
                type="button"
                onClick={() => onThread(booking.id)}
                className={cn(ROW, 'h-9 items-center justify-between gap-3 text-[14px] leading-5 text-v2-text')}
              >
                <ThreadName booking={booking} />
                <span className="shrink-0 text-[13px] text-v2-text-secondary">{questionCount(chat)}</span>
              </button>
            </li>
          ))}
        </Group>
      )}
      {today?.failed ? (
        <Retry onRetry={today.retry}>Could not load your bookings.</Retry>
      ) : (
        today &&
        (!waiting || !needsYou ? (
          loading
        ) : (
          <>
            {brief === 'loading' && loading}
            {waiting.length > 0 && (
              <Group title="Waiting For Your Check" count={waiting.length} prefs={prefs}>
                {waiting.map((row) => (
                  <QueueRow key={row.key} row={row} onRow={onRow} narrow={narrow} />
                ))}
              </Group>
            )}
            {needsYou.length > 0 && (
              <Group title="Needs You Today" count={needsYou.length} prefs={prefs}>
                {needsYou.map((row) => (
                  <QueueRow key={row.key} row={row} onRow={onRow} narrow={narrow} />
                ))}
              </Group>
            )}
            {brief !== 'loading' && waiting.length + needsYou.length === 0 && (
              <p className="px-2 text-[14px] leading-5 text-v2-text-secondary">{NOTHING}</p>
            )}
            {brief === 'failed' && (
              <Retry onRetry={today.retryBrief}>Could not load your bank emails and what changed.</Retry>
            )}
            {changed.length > 0 && (
              <Group title={today.first ? 'Since Yesterday' : 'Since You Last Looked'} prefs={prefs}>
                {changed.map((row) => (
                  <QueueRow key={row.key} row={row} onRow={onRow} narrow={narrow} />
                ))}
              </Group>
            )}
          </>
        ))
      )}
    </>
  )
}

const INSIDE = 'flex flex-col gap-4 px-3'

export function SidePane({
  pane: { prefs, docked, open, setSheet, lead, from, opens },
  buttonClass,
  ...lists
}: {
  pane: SidePaneState
  /** `null` leaves the button out. */
  buttonClass?: string | null
} & Omit<Parameters<typeof PaneLists>[0], 'prefs' | 'narrow'>) {
  const reduce = useReducedMotion()
  const id = useId()
  const { waiting, needsYou } = lists.today ?? {}
  const due = waiting && needsYou ? waiting.length + needsYou.length : 0
  const content = <PaneLists prefs={prefs} narrow={docked} {...lists} />
  return (
    <>
      {buttonClass !== null && (
        <div className={cn('absolute right-4 top-3 z-10 lg:right-6', buttonClass)}>
          <Button
            {...opens()}
            aria-controls={docked && open ? id : undefined}
            title={NAME}
            variant="ghost"
            className="h-9 min-w-9 gap-1.5 bg-v2-shell px-2 text-v2-text-secondary hover:bg-v2-hover hover:text-v2-text aria-expanded:bg-v2-surface aria-expanded:text-v2-text aria-expanded:shadow-v2-raised"
          >
            <PanelRight aria-hidden="true" className="size-4.5" />
            <span className="sr-only">{NAME}</span>
            {due > 0 && (
              <>
                <Count>{due}</Count>
                <span className="sr-only">Need You</span>
              </>
            )}
          </Button>
        </div>
      )}
      <AnimatePresence initial={false}>
        {docked && open && (
          <motion.aside
            key="pane"
            id={id}
            aria-label={NAME}
            initial={{ width: 0 }}
            animate={{ width: WIDTH }}
            exit={{ width: 0 }}
            transition={{ duration: reduce ? 0 : 0.24, ease: [0.4, 0, 0.2, 1] }}
            // The head leaves the pane's own button its place, and the foot the Guided Tour button its corner.
            className="shrink-0 overflow-hidden border-l border-v2-hairline pb-16 pt-14"
          >
            {/* As wide as the open pane throughout, so its rows are uncovered and not squeezed. */}
            <div
              style={{ width: WIDTH }}
              className={cn(
                INSIDE,
                'h-full overflow-y-auto pb-6 [mask-image:linear-gradient(to_top,transparent,black_24px)] [scrollbar-width:thin]'
              )}
            >
              {content}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
      <Sheet open={!docked && open} onOpenChange={setSheet}>
        <SheetContent
          side={useIsDesktop() ? 'right' : 'bottom'}
          aria-describedby={undefined}
          className={cn(INSIDE, 'bg-v2-shell pb-20 pt-14')}
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            const sheet = e.currentTarget as HTMLElement
            sheet.focus()
            if (lead) sheet.querySelector(`[aria-label="${lead}"]`)?.scrollIntoView?.()
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            // A thread picked here replaces the page, and the button that opened the sheet with it.
            const back = from.current?.isConnected ? from.current : document.querySelector<HTMLElement>('main')
            back?.focus({ preventScroll: true })
          }}
        >
          <SheetTitle className="sr-only">{NAME}</SheetTitle>
          {content}
        </SheetContent>
      </Sheet>
    </>
  )
}
