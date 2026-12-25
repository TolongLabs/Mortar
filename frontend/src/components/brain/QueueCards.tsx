/** What waits for the person today: two small cards on the first view, and the rows the side pane lists in full. */
import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { ThreadName } from './ThreadName'
import type { SidePaneState } from './SidePane'
import type { Today, TodayRow } from './useToday'

export type OnRow = (row: TodayRow) => void

export const NOTHING = 'Nothing to act on today.'
export const ROW =
  'flex w-full min-w-0 rounded-v2-sm px-2 text-left outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus'

export function Count({ children }: { children: number }) {
  return (
    <span className="min-w-6 shrink-0 rounded-full bg-v2-surface-muted px-2 py-0.5 text-center text-[12px] font-medium leading-4 tabular-nums text-v2-text-secondary">
      {children}
    </span>
  )
}

function Name({ row, narrow }: { row: TodayRow; narrow?: boolean }) {
  return (
    <span className="flex min-w-0 text-[14px] font-medium leading-5 text-v2-text">
      {row.action && <span className="sr-only">{row.action}: </span>}
      {row.booking ? <ThreadName booking={row.booking} narrow={narrow} /> : row.bookingId}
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

/** What did not load, on one row that tries again. */
export function Retry({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <button type="button" onClick={onRetry} className={cn(ROW, 'min-h-9 items-center justify-between gap-4 py-2')}>
      <span className="text-pretty text-[14px] leading-5 text-v2-danger-fg">{children}</span>
      <span className="shrink-0 rounded-full bg-v2-text/6 px-3 py-1.5 text-[12px] font-medium leading-4 text-v2-text">
        Try Again
      </span>
    </button>
  )
}

/** One line: the booking, then why it is here. Pressing it starts a chat. */
export function QueueRow({
  row,
  onRow,
  narrow,
  tour,
  className
}: {
  row: TodayRow
  onRow: OnRow
  /** No room for the unit too: it is on the row's title. */
  narrow?: boolean
  tour?: string
  className?: string
}) {
  return (
    <li className={className}>
      <button
        type="button"
        title={narrow && row.booking ? `${row.booking.unit} · ${row.line}` : row.line}
        data-tour={tour}
        onClick={() => onRow(row)}
        className={cn(ROW, 'h-9 items-center justify-between gap-4')}
      >
        <Name row={row} narrow={narrow} />
        <span className="max-w-[55%] shrink-0 truncate text-[13px] leading-[18px] text-v2-text-secondary">
          {row.reason}
        </span>
      </button>
    </li>
  )
}

/** The rows a card shows, and when each gives way to the rest of the page (`useFit`). */
const SHOWN = [
  'group-data-[gone~=rows]/pane:hidden',
  'group-data-[gone~=row-2]/pane:hidden',
  'group-data-[gone~=row-3]/pane:hidden'
]

/** One list, small: its name and count open the side pane, and a row starts a chat. */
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
  opens: ReturnType<SidePaneState['opens']>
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
              <Retry onRetry={onRetry}>Could not load bank emails.</Retry>
            </li>
          )}
          {rows.slice(0, SHOWN.length - before).map((row, i) => (
            <QueueRow
              key={row.key}
              row={row}
              onRow={onRow}
              tour={row === reading ? tour?.reading : undefined}
              className={SHOWN[i + before]}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/** Under the question cards. They come in together, once both are known, so neither moves the other. */
export function TodayCards({ today, pane, onRow }: { today: Today; pane: SidePaneState; onRow: OnRow }) {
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
                opens={pane.opens('Waiting For Your Check')}
                onRow={onRow}
                onRetry={brief === 'failed' ? today.retryBrief : undefined}
                tour={{ card: 'ai-readings', reading: 'ai-review-reading' }}
              />
            )}
            <SmallCard
              title="Needs You Today"
              rows={needsYou}
              opens={pane.opens('Needs You Today')}
              onRow={onRow}
              className={checks ? undefined : 'col-span-full'}
            />
          </>
        )}
      </div>
    </div>
  )
}
