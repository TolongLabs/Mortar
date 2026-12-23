/** What waits for the person today: two small cards on the first view, and the same lists in full in the panel. */
import { useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { CARD, WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { ThreadName } from './ThreadName'
import type { Lead, TodayPanelState } from './TodayPanel'
import type { Today, TodayRow } from './useToday'

type OnRow = (row: TodayRow) => void

const NOTHING = 'Nothing to act on today.'
const ROW =
  'flex w-full min-w-0 rounded-v2-sm px-2 text-left outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus'

export function Count({ children }: { children: number }) {
  return (
    <span className="min-w-6 shrink-0 rounded-full bg-v2-surface-muted px-2 py-0.5 text-center text-[12px] font-medium leading-4 tabular-nums text-v2-text-secondary">
      {children}
    </span>
  )
}

function Name({ row }: { row: TodayRow }) {
  return (
    <span className="flex min-w-0 text-[14px] font-medium leading-5 text-v2-text">
      {row.action && <span className="sr-only">{row.action}: </span>}
      {row.booking ? <ThreadName booking={row.booking} /> : row.bookingId}
    </span>
  )
}

function Failure({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <div className={cn(CARD, 'col-span-full flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-[14px]')}>
      <p className="text-v2-danger-fg">{children}</p>
      <Button type="button" size="sm" variant="outline" onClick={onRetry}>
        Try Again
      </Button>
    </div>
  )
}

/** The rows a card shows, and when each gives way to the rest of the page (`useFit`). */
const SHOWN = [
  'group-data-[gone~=rows]/pane:hidden',
  'group-data-[gone~=row-2]/pane:hidden',
  'group-data-[gone~=row-3]/pane:hidden'
]

/** One list, small: its name and count open the panel, and a row starts a chat. */
function SmallCard({
  title,
  rows,
  opens,
  onRow,
  onRetry,
  tour,
  className
}: {
  title: string
  rows: TodayRow[]
  opens: ReturnType<TodayPanelState['opens']>
  onRow: OnRow
  /** Given when the bank emails did not load, which would otherwise read as none. */
  onRetry?: () => void
  /** The Guided Tour's marks on the card and on its newest reading. */
  tour?: { card: string; reading: string }
  className?: string
}) {
  const reading = rows.find((row) => row.about?.kind === 'reading')
  const before = onRetry ? 1 : 0
  return (
    <section
      aria-label={title}
      data-tour={tour?.card}
      className={cn(CARD, 'min-w-0 p-2 group-data-[gone~=rows]/pane:py-0.5', className)}
    >
      <h3>
        <button {...opens} className={cn(ROW, 'h-10 items-center gap-2')}>
          <span className="truncate text-[15px] font-medium leading-5 tracking-[-0.01em] text-v2-text">{title}</span>
          <Count>{rows.length}</Count>
          <ChevronRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-v2-text-muted" />
        </button>
      </h3>
      {rows.length === 0 && !onRetry ? (
        <p className={cn('px-2 pb-2.5 text-[14px] leading-5 text-v2-text-secondary', SHOWN[0])}>{NOTHING}</p>
      ) : (
        <ul>
          {onRetry && (
            <li className={SHOWN[0]}>
              <button type="button" onClick={onRetry} className={cn(ROW, 'h-9 items-center justify-between gap-4')}>
                <span className="truncate text-[14px] leading-5 text-v2-danger-fg">Could not load bank emails.</span>
                <span className="shrink-0 text-[13px] font-medium leading-[18px] text-v2-link">Try Again</span>
              </button>
            </li>
          )}
          {rows.slice(0, SHOWN.length - before).map((row, i) => (
            <li key={row.key} className={SHOWN[i + before]}>
              <button
                type="button"
                title={row.line}
                data-tour={row === reading ? tour?.reading : undefined}
                onClick={() => onRow(row)}
                className={cn(ROW, 'h-9 items-center justify-between gap-4')}
              >
                <Name row={row} />
                <span className="max-w-[55%] shrink-0 truncate text-[13px] leading-[18px] text-v2-text-secondary">
                  {row.reason}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Under the question cards. They come in together, once both are known, so neither moves the other. */
export function TodayCards({ today, panel, onRow }: { today: Today; panel: TodayPanelState; onRow: OnRow }) {
  const { waiting, needsYou, brief } = today
  if (today.failed) return <Failure onRetry={today.retry}>Could not load your bookings.</Failure>
  const checks = !!waiting?.length || brief === 'failed'
  return (
    <div className="@container group-data-[gone~=cards]/pane:hidden" data-tour="ai-today-cards">
      <div className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @xl:gap-4">
        {!waiting || !needsYou || brief === 'loading' ? (
          [0, 1].map((i) => <Skeleton key={i} className="h-41 rounded-v2-lg group-data-[gone~=rows]/pane:h-11" />)
        ) : (
          <>
            {checks && (
              <SmallCard
                title="Waiting For Your Check"
                rows={waiting}
                opens={panel.opens('waiting')}
                onRow={onRow}
                onRetry={brief === 'failed' ? today.retryBrief : undefined}
                tour={{ card: 'ai-readings', reading: 'ai-review-reading' }}
              />
            )}
            <SmallCard
              title="Needs You Today"
              rows={needsYou}
              opens={panel.opens('needsYou')}
              onRow={onRow}
              className={checks ? undefined : 'col-span-full'}
            />
          </>
        )}
      </div>
    </div>
  )
}

/** Rows of a list the panel was not opened for, before Show All opens the rest. */
const LIMIT = 3

/** One list in full. The one the panel was opened from shows every row. */
function List({
  title,
  rows,
  all: lead = false,
  empty,
  onRow
}: {
  title: string
  rows: TodayRow[]
  all?: boolean
  empty?: string
  onRow: OnRow
}) {
  const [all, setAll] = useState(lead)
  const list = useRef<HTMLUListElement>(null)
  // Show All goes away when pressed, so focus moves to the first row it opened.
  const showAll = () => {
    flushSync(() => setAll(true))
    list.current!.querySelectorAll('button')[LIMIT]?.focus()
  }
  return (
    <WidgetCard
      title={title}
      aria-label={title}
      meta={rows.length}
      className="shrink-0 gap-2 p-4"
      action={
        !all &&
        rows.length > LIMIT && (
          <Button type="button" size="sm" variant="link" className="-mr-1 h-8 shrink-0 px-1" onClick={showAll}>
            Show All
          </Button>
        )
      }
    >
      {rows.length === 0 ? (
        <p className="text-[14px] leading-5 text-v2-text-secondary">{empty}</p>
      ) : (
        <ul ref={list} className="-mx-2 -mb-2">
          {(all ? rows : rows.slice(0, LIMIT)).map((row) => (
            <li key={row.key}>
              <button type="button" onClick={() => onRow(row)} className={cn(ROW, 'flex-col gap-0.5 py-2')}>
                <Name row={row} />
                <span className="text-pretty text-[13px] leading-[18px] text-v2-text-secondary [overflow-wrap:anywhere]">
                  {row.line}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  )
}

/** The panel's lists, the one it was opened from first. */
export function TodayLists({ today, lead, onRow }: { today: Today; lead: Lead; onRow: OnRow }) {
  const { waiting, needsYou, changed, first, brief } = today
  if (today.failed) return <Failure onRetry={today.retry}>Could not load your bookings.</Failure>
  if (!waiting || !needsYou || !changed) return <Skeleton className="h-40 shrink-0 rounded-v2-lg" />
  const waitingFirst = lead === 'waiting'
  const checks = waiting.length > 0 && (
    <List key="waiting" title="Waiting For Your Check" rows={waiting} all={waitingFirst} onRow={onRow} />
  )
  return (
    <>
      {waitingFirst && checks}
      <List key="needsYou" title="Needs You Today" rows={needsYou} all={!waitingFirst} empty={NOTHING} onRow={onRow} />
      {!waitingFirst && checks}
      {brief === 'failed' ? (
        <Failure onRetry={today.retryBrief}>Could not load your bank emails and what changed.</Failure>
      ) : brief === 'loading' ? (
        <Skeleton className="h-40 shrink-0 rounded-v2-lg" />
      ) : (
        changed.length > 0 && (
          <List title={first ? 'Since Yesterday' : 'Since You Last Looked'} rows={changed} onRow={onRow} />
        )
      )}
    </>
  )
}
