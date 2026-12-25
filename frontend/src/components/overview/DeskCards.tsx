/**
 * The cards of the three desks' Overviews. Each draws one thing its desk looks after: people for Sales Admin, banks
 * and papers for Loan Admin, signing dates for Legal Admin. Every card leads with one figure. Lists show whole rows
 * only, as many as fit.
 */
import { useId, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Link } from 'react-router-dom'
import { callName, type Booking } from '@mortar/core'
import { formatDate } from '@/components/case'
import { daysTitle } from '@/components/chase/worklist'
import { BarTrack } from '@/components/forecast/ReportCharts'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { WidgetCard, type V2Tone } from '@/components/v2/Card'
import { ChartTip } from '@/components/v2/ChartTip'
import { cn } from '@/lib/utils'
import {
  BANK_LIMIT_DAYS,
  type financingReviews,
  type loansByWait,
  type papersToChase,
  type quietBuyers,
  type signingBoard
} from './desk'
import { WidgetLink } from './Overview'
import { useFitItems } from './useFitRows'

/** The padding and gap of a desk card, tighter on a short window. */
export const DESK_CARD = '[&>header]:h-6 xl:[@media(max-height:799px)]:gap-3 xl:[@media(max-height:799px)]:p-5'
/** The box a fitting list lives in: from `xl` the card gives it a height and the list never adds to it. */
export const FIT_BOX = 'relative min-h-0 flex-1 overflow-hidden'
export const FIT_LIST = 'flex flex-col xl:absolute xl:inset-x-0 xl:top-0'

export const ROW_LINK =
  'rounded-v2-sm outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus'

export const FIGURE_L = 'text-[40px] leading-[44px] tracking-[-0.04em] tabular-nums'
export const FIGURE_M = 'text-[30px] leading-[34px] tracking-[-0.04em]'

const caseLink = (booking: Booking) => `/bookings/${booking.id}`
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const weekday = (date: string) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]
const dayOfMonth = (date: string) => Number(date.slice(8, 10))
const nameOf = (booking: Booking) => callName(booking.buyer.name) || booking.unit

const DOT: Record<V2Tone, string> = {
  positive: 'bg-v2-positive-fg',
  warning: 'bg-v2-warning-fg',
  danger: 'bg-v2-danger-fg',
  info: 'bg-v2-info-fg',
  neutral: 'bg-v2-neutral-fg',
  signed: 'bg-v2-signed-fg'
}

/** A reason in plain text behind its tone's dot: the quiet form of a Status Pill. */
export function ToneDot({ tone }: { tone: V2Tone }) {
  return <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', DOT[tone])} />
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-16 flex-1 flex-col items-center justify-center text-center">
      <p className="text-[13px] leading-[18px] text-v2-text-muted">{children}</p>
    </div>
  )
}

/** A link with more to say on hover than its words; the same is in its accessible name. */
function TipLink({
  to,
  tip,
  className,
  children
}: {
  to: string
  tip: string
  className?: string
  children: ReactNode
}) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Link to={to} aria-label={tip} className={className}>
            {children}
          </Link>
        </TooltipTrigger>
        <TooltipContent>{tip}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

// Sales Admin ---------------------------------------------------------------

export function GoneQuiet({ buyers, className }: { buyers: ReturnType<typeof quietBuyers>; className?: string }) {
  const { list, shown } = useFitItems<HTMLUListElement>(buyers.length, 48)
  const longest = buyers[0]?.days ?? 0
  return (
    <WidgetCard
      title="Gone Quiet"
      index={2}
      className={cn(DESK_CARD, className)}
      bodyClassName="flex flex-col gap-5 xl:[@media(max-height:799px)]:gap-3"
    >
      {buyers.length === 0 ? (
        <EmptyNote>Every buyer has an update from the last 10 days.</EmptyNote>
      ) : (
        <>
          <p className="flex shrink-0 items-center gap-3">
            <span className={FIGURE_L}>{buyers.length}</span>
            <span className="text-[13px] leading-[18px] text-v2-text-muted">
              {buyers.length === 1 ? 'buyer' : 'buyers'} with no update
              <br />
              for 10 days or more
            </span>
          </p>
          <div className={cn(FIT_BOX, 'xl:min-h-20')}>
            <ul {...list} className={FIT_LIST}>
              {buyers.map(({ booking, days }, i) => (
                <li key={booking.id} hidden={i >= shown} className="flex-1 max-xl:nth-[n+9]:hidden">
                  <Link
                    to={caseLink(booking)}
                    className={cn(
                      ROW_LINK,
                      'grid h-full grid-cols-[minmax(0,120px)_minmax(48px,1fr)_auto] items-center gap-x-3 py-2.5 xl:[@media(max-height:799px)]:py-2'
                    )}
                  >
                    <span className="min-w-0 text-[13px] leading-[18px] break-words">{nameOf(booking)}</span>
                    <BarTrack share={days / longest} fill={i === 0 ? 'ours' : 'foreground'} />
                    <span className="min-w-6 text-right text-[14px] leading-5 font-medium tabular-nums">
                      {days}
                      <span className="sr-only"> days</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </WidgetCard>
  )
}

// Loan Admin ----------------------------------------------------------------

/** Dots a column has height for; a taller one says how many more it holds. */
const COLUMN_DOTS = 4

/** Each loan a dot over the working days it has waited, coral from the day a bank usually needs. */
export function WithTheBanks({ waits, className }: { waits: ReturnType<typeof loansByWait>; className?: string }) {
  const { total, late, columns } = waits
  const spoken = columns
    .filter(({ loans }) => loans.length > 0)
    .map(({ label, loans }) => `${loans.length} at ${label} (${loans.map(({ booking }) => booking.unit).join(', ')})`)
    .join(', ')
  return (
    <WidgetCard title="With The Banks" index={2} className={cn(DESK_CARD, className)} bodyClassName="flex flex-col">
      {total === 0 ? (
        <EmptyNote>No bank is deciding a loan.</EmptyNote>
      ) : (
        <div className="flex flex-1 items-end gap-6">
          <p className="w-[116px] shrink-0">
            <span className={cn('block', FIGURE_L)}>{late}</span>
            <span className="mt-1 block text-[13px] leading-[18px] text-v2-text-muted">
              of {total} {total === 1 ? 'loan' : 'loans'} {late === 1 ? 'has' : 'have'} waited {BANK_LIMIT_DAYS} working
              days or more
            </span>
          </p>
          <div
            role="img"
            aria-label={`Loans by working days waited: ${spoken}`}
            className="flex min-w-0 flex-1 items-end justify-between"
          >
            {columns.map(({ day, label, loans }) => {
              const more = loans.length > COLUMN_DOTS ? loans.length - COLUMN_DOTS + 1 : 0
              return (
                <span key={day} className="flex min-w-0 flex-col items-center gap-1">
                  {more > 0 && (
                    <ChartTip
                      tip={loans
                        .slice(COLUMN_DOTS - 1)
                        .map(({ booking }) => booking.unit)
                        .join(', ')}
                    >
                      <span className="block h-3.5 text-[11px] leading-[14px] font-medium tabular-nums">+{more}</span>
                    </ChartTip>
                  )}
                  {loans.slice(0, more ? COLUMN_DOTS - 1 : COLUMN_DOTS).map(({ booking, bank, days }) => (
                    <ChartTip
                      key={`${booking.id} ${bank}`}
                      tip={`${booking.unit} ${nameOf(booking)}, ${bank}: ${days} Working ${days === 1 ? 'Day' : 'Days'}`}
                    >
                      <span
                        className={cn(
                          'block size-3.5 rounded-full max-sm:size-2.5',
                          day >= BANK_LIMIT_DAYS ? 'bg-v2-data-coral' : 'bg-v2-data-lavender'
                        )}
                      />
                    </ChartTip>
                  ))}
                  <span className="h-px w-4 bg-v2-hairline max-sm:w-2.5" />
                  <span
                    className={cn(
                      'text-center text-[12px] leading-4 tabular-nums',
                      day % 3 > 0 && 'max-sm:invisible',
                      day === BANK_LIMIT_DAYS ? 'text-v2-text' : 'text-v2-text-muted'
                    )}
                  >
                    {label}
                  </span>
                </span>
              )
            })}
          </div>
        </div>
      )}
    </WidgetCard>
  )
}

/** One figure split in two: the total, its two parts in words, and one bar in the same two colours. */
function SplitCard({
  title,
  index,
  parts,
  empty
}: {
  title: string
  index: number
  parts: [{ label: string; count: number; tip: string }, { label: string; count: number; tip: string }]
  empty: string
}) {
  const total = parts[0].count + parts[1].count
  const colours = ['bg-v2-data-purple', 'bg-v2-data-blue']
  return (
    <WidgetCard
      title={title}
      index={index}
      className={cn(DESK_CARD, 'flex-1 gap-2 xl:[@media(max-height:799px)]:gap-1 xl:[@media(max-height:799px)]:py-4')}
      bodyClassName="flex flex-col justify-center gap-3 xl:[@media(max-height:799px)]:gap-2"
    >
      {total === 0 ? (
        <p className="text-[13px] leading-[18px] text-v2-text-muted">{empty}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <span className={cn(FIGURE_M, 'tabular-nums')}>{total}</span>
            <ul className="flex flex-wrap gap-x-4">
              {parts.map(({ label, count, tip }, i) => (
                <li
                  key={label}
                  className="flex items-center gap-1.5 text-[13px] leading-[18px] whitespace-nowrap text-v2-text-secondary tabular-nums"
                >
                  <span aria-hidden="true" className={cn('size-2 rounded-full', colours[i])} />
                  {count} {label}
                  {tip && <span className="sr-only">: {tip}</span>}
                </li>
              ))}
            </ul>
          </div>
          <div aria-hidden="true" className="flex gap-0.5">
            {parts.map(
              ({ label, count, tip }, i) =>
                count > 0 && (
                  <div key={label} style={{ flexGrow: count }} className="basis-0">
                    <ChartTip tip={tip}>
                      <span className={cn('block h-2 rounded-full', colours[i])} />
                    </ChartTip>
                  </div>
                )
            )}
          </div>
        </>
      )}
    </WidgetCard>
  )
}

export function Papers({
  papers,
  labels
}: {
  papers: ReturnType<typeof papersToChase>
  labels: Record<string, string>
}) {
  const part = (key: 'missing' | 'toSend', label: string) => ({
    label,
    count: papers.reduce((sum, paper) => sum + paper[key], 0),
    tip: papers
      .filter((paper) => paper[key] > 0)
      .map((paper) => `${paper[key]} ${labels[paper.document]}`)
      .join(', ')
  })
  return (
    <SplitCard
      title="Papers"
      index={3}
      parts={[part('missing', 'missing'), part('toSend', 'to send')]}
      empty="No paper is missing or waiting to be sent."
    />
  )
}

export function FinancingReviews({ reviews }: { reviews: ReturnType<typeof financingReviews> }) {
  const part = (low: boolean, label: string) => {
    const rows = reviews.filter((review) => review.low === low)
    return {
      label,
      count: rows.length,
      tip: rows.map(({ booking }) => `${booking.unit} ${nameOf(booking)}`).join(', ')
    }
  }
  return (
    <SplitCard
      title="Financing To Review"
      index={4}
      parts={[part(false, 'rejected'), part(true, 'valued low')]}
      empty="No loan was rejected or valued low."
    />
  )
}

// Legal Admin ---------------------------------------------------------------

type Board = ReturnType<typeof signingBoard>

/** One day of the week ahead: its date, and the unit of each signing. */
function SigningDay({ date, today, bookings }: { date: string; today: boolean; bookings: Booking[] }) {
  const heading = useId()
  const { list, shown } = useFitItems<HTMLUListElement>(bookings.length)
  return (
    <li
      aria-labelledby={heading}
      className={cn(
        'flex min-w-0 rounded-v2-md px-3 py-2.5 max-xl:items-center max-xl:gap-4 xl:flex-col xl:pr-1 xl:[@media(max-height:799px)]:py-1.5',
        today && 'bg-v2-surface-muted',
        bookings.length === 0 && !today && 'max-xl:hidden'
      )}
    >
      <h3
        id={heading}
        className={cn('shrink-0 font-normal max-xl:w-14', !today && !bookings.length && 'text-v2-text-muted')}
      >
        <span
          className={cn('block text-[13px] leading-[18px]', today ? 'font-medium text-v2-text' : 'text-v2-text-muted')}
        >
          {today ? 'Today' : weekday(date)}
        </span>{' '}
        <span className={cn('block', FIGURE_M)}>{dayOfMonth(date)}</span>
      </h3>
      <div className="relative min-w-0 flex-1 overflow-hidden xl:mt-1.5 xl:min-h-6">
        <ul {...list} className="flex gap-x-3 max-xl:flex-wrap xl:absolute xl:inset-x-0 xl:top-0 xl:flex-col">
          {bookings.map((booking, i) => (
            <li key={booking.id} hidden={i >= shown}>
              <TipLink
                to={caseLink(booking)}
                tip={`${booking.unit}, ${booking.buyer.name}, ${booking.legalFirm}`}
                className={cn(
                  ROW_LINK,
                  'block py-0.5 font-v2-mono text-[13px] leading-[18px] font-medium text-v2-text-secondary xl:max-[1359px]:text-[12px]'
                )}
              >
                {booking.unit}
              </TipLink>
            </li>
          ))}
        </ul>
      </div>
      {shown < bookings.length && (
        <Button asChild variant="ghost" size="sm" className="h-6 px-2">
          <Link to="/legal">{bookings.length - shown} More</Link>
        </Button>
      )}
    </li>
  )
}

/** The signings no day of this week holds, as one count and the longest or first of them. */
function SigningCount({
  tone,
  label,
  count,
  note
}: {
  tone: V2Tone
  label: string
  count: number
  note: string | null
}) {
  const heading = useId()
  return (
    <li aria-labelledby={heading} className="min-w-0 px-3 py-2.5 xl:[@media(max-height:799px)]:py-1.5">
      <h3
        id={heading}
        className="flex items-center gap-2 text-[13px] leading-[18px] font-normal whitespace-nowrap text-v2-text-secondary"
      >
        <ToneDot tone={tone} />
        {label}
      </h3>
      <p className={cn(FIGURE_M, 'tabular-nums')}>{count}</p>
      {note && <p className="mt-2 text-[13px] leading-[18px] text-v2-text-muted">{note}</p>}
    </li>
  )
}

export function Signings({ board, today, className }: { board: Board; today: string; className?: string }) {
  const longest = (days: number[]) => {
    const most = Math.max(0, ...days)
    return most > 0 ? `longest ${daysTitle(most).toLowerCase()}` : null
  }
  const next = board.later.find(({ on }) => on)?.on
  return (
    <WidgetCard
      title="Signings"
      index={2}
      action={<WidgetLink to="/legal">Open Legal</WidgetLink>}
      className={cn(DESK_CARD, className)}
      bodyClassName="flex flex-col gap-2 xl:flex-row"
    >
      <ol className="flex min-w-0 flex-1 flex-col xl:grid xl:grid-cols-7 xl:gap-2">
        {board.days.map(({ date, rows }) => (
          <SigningDay key={date} date={date} today={date === today} bookings={rows.map(({ booking }) => booking)} />
        ))}
      </ol>
      <ul
        className={cn(
          'grid shrink-0 grid-cols-2 border-v2-hairline max-xl:border-t max-xl:pt-2 xl:border-l xl:pl-2',
          board.later.length > 0
            ? 'grid-cols-3 xl:grid-cols-[repeat(3,auto)]'
            : 'xl:grid-cols-[repeat(2,136px)] xl:max-[1359px]:grid-cols-[repeat(2,auto)]'
        )}
      >
        <SigningCount
          tone="danger"
          label="Missed"
          count={board.missed.length}
          note={longest(board.missed.map(({ on }) => Math.round((Date.parse(today) - Date.parse(on)) / 86_400_000)))}
        />
        {board.later.length > 0 && (
          <SigningCount
            tone="info"
            label="Later"
            count={board.later.length}
            note={next ? `from ${formatDate(next).replace(/ \d{4}$/, '')}` : null}
          />
        )}
        <SigningCount
          tone="warning"
          label="No Date Yet"
          count={board.noDate.length}
          note={longest(board.noDate.map(({ summary }) => summary.daysSinceLoIssued ?? 0))}
        />
      </ul>
    </WidgetCard>
  )
}
