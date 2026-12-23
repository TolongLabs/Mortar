/**
 * The cards of the three desks' Overviews. Each draws one thing its desk looks after: people for Sales Admin, banks
 * and papers for Loan Admin, signing dates for Legal Admin. Lists show whole rows only, as many as fit.
 */
import { useId, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { callName, type Booking } from '@mortar/core'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { formatDate, formatDays, formatRmCompact } from '@/components/case'
import { PersonInitials } from '@/components/case-v2/AssignedTeam'
import { daysTitle } from '@/components/chase/worklist'
import { BarTrack } from '@/components/forecast/ReportCharts'
import { isLegalStall, type FirmLoad } from '@/components/legal/legal'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { StatusPill, WidgetCard } from '@/components/v2/Card'
import { ChartTip } from '@/components/v2/ChartTip'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/utils'
import {
  BANK_LIMIT_DAYS,
  type bankQueues,
  type financingReviews,
  type newBookingDays,
  type papersToChase,
  type quietBuyers,
  type signingBoard
} from './desk'
import { WidgetLink } from './Overview'
import { useFitItems } from './useFitRows'

/** The padding and gap of a desk card, tighter on a short window. */
export const DESK_CARD =
  '[&>header]:h-6 [&>header>span]:block gap-3 p-5 xl:[@media(max-height:959px)]:gap-2 xl:[@media(max-height:959px)]:p-4'
/** The box a fitting list lives in: from `xl` the card gives it a height and the list never adds to it. */
export const FIT_BOX = 'relative min-h-0 flex-1 overflow-hidden'
export const FIT_LIST = 'flex flex-col xl:absolute xl:inset-x-0 xl:top-0'

const ROW_LINK =
  'rounded-v2-sm outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus'

const caseLink = (booking: Booking) => `/bookings/${booking.id}`
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const weekday = (date: string) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]
const dayOfMonth = (date: string) => Number(date.slice(8, 10))
const shortDate = (date: string) => formatDate(date).replace(/ \d{4}$/, '')

export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-16 flex-1 flex-col items-center justify-center gap-2 text-center">
      <span
        aria-hidden="true"
        className="h-8 w-20 rounded-v2-sm bg-v2-surface-muted [background-image:repeating-linear-gradient(118deg,transparent_0_13px,var(--v2-hairline)_14px_15px)]"
      />
      <p className="text-[13px] leading-[18px] text-v2-text-secondary">{children}</p>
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
  const { list, shown } = useFitItems<HTMLUListElement>(buyers.length, 52)
  const longest = buyers[0]?.days ?? 0
  return (
    <WidgetCard
      title="Gone Quiet"
      meta={buyers.length > 0 ? `${buyers.length} For 10+ Days` : undefined}
      index={2}
      className={cn(DESK_CARD, className)}
      bodyClassName="flex flex-col"
    >
      {buyers.length === 0 ? (
        <EmptyNote>Every buyer has an update from the last 10 days.</EmptyNote>
      ) : (
        <div className={cn(FIT_BOX, 'xl:min-h-20')}>
          <ul {...list} className={FIT_LIST}>
            {buyers.map(({ booking, days, doubting }, i) => (
              <li key={booking.id} hidden={i >= shown} className="flex-1 max-xl:nth-[n+7]:hidden">
                <Link
                  to={caseLink(booking)}
                  className={cn(ROW_LINK, 'grid h-full grid-cols-[24px_minmax(0,1fr)] items-center gap-x-2.5 py-1.5')}
                >
                  <PersonInitials name={booking.buyer.name} size={24} />
                  <span className="min-w-0 space-y-1">
                    <span className="flex items-center gap-2 text-[12px] leading-4">
                      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="max-w-full break-words">{callName(booking.buyer.name) || booking.unit}</span>
                        {doubting && (
                          <StatusPill tone="danger" className="h-4 px-1.5 text-[11px]">
                            Doubting
                          </StatusPill>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums text-v2-text-secondary">{formatDays(days)}</span>
                    </span>
                    <BarTrack share={days / longest} fill={i === 0 ? 'ours' : 'foreground'} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </WidgetCard>
  )
}

export function NewBookings({ days, className }: { days: ReturnType<typeof newBookingDays>; className?: string }) {
  // Faces a day has room for; a day with more shows how many in place of the last one.
  const faces = useMediaQuery('(max-height: 759px) and (min-width: 1280px)') ? 1 : 2
  const newest = [...days].reverse().flatMap(({ date, bookings }) => bookings.map((booking) => ({ date, booking })))
  const { list, shown } = useFitItems<HTMLUListElement>(newest.length, 40)
  return (
    <WidgetCard
      title="New Bookings"
      meta={`${newest.length} In 7 Days`}
      index={3}
      className={cn(DESK_CARD, className)}
      bodyClassName="flex flex-col"
    >
      <ul className="grid shrink-0 grid-cols-7 gap-1 xl:[@media(max-height:959px)]:flex-1">
        {days.map(({ date, bookings }, i) => {
          const rest = bookings.length > faces ? bookings.length - faces + 1 : 0
          return (
            <li key={date} className="flex min-w-0 flex-col items-center justify-end gap-1">
              <span className="flex min-h-[52px] flex-col-reverse items-center gap-1 xl:[@media(max-height:759px)]:min-h-6">
                {bookings.slice(0, rest ? faces - 1 : faces).map((booking) => (
                  <TipLink
                    key={booking.id}
                    to={caseLink(booking)}
                    tip={`${booking.buyer.name}, ${booking.unit}, ${shortDate(date)}`}
                    className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
                  >
                    <PersonInitials name={booking.buyer.name} size={24} />
                  </TipLink>
                ))}
                {rest > 0 && (
                  <span className="grid size-6 place-items-center rounded-full bg-v2-surface-muted text-[11px] font-medium tabular-nums text-v2-text-secondary">
                    {faces > 1 && '+'}
                    {rest}
                  </span>
                )}
              </span>
              <span
                className={cn(
                  'w-full border-t border-v2-hairline pt-1 text-center text-[11px] leading-[14px]',
                  i === 6 ? 'font-medium text-v2-text' : 'text-v2-text-muted'
                )}
              >
                {i === 6 ? 'Today' : weekday(date)}
              </span>
            </li>
          )
        })}
      </ul>
      {newest.length > 0 && (
        <div className={cn(FIT_BOX, 'mt-3 hidden xl:[@media(min-height:960px)]:block')}>
          <ul {...list} className={cn(FIT_LIST, '*:not-first:border-t *:border-v2-hairline')}>
            {newest.map(({ booking, date }, i) => (
              <li
                key={booking.id}
                hidden={i >= shown}
                className="flex flex-1 items-center gap-2 py-1.5 text-[12px] leading-4"
              >
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {callName(booking.buyer.name) || booking.unit}
                </span>
                <span className="shrink-0 font-v2-mono text-v2-text-secondary">{booking.unit}</span>
                <span className="w-11 shrink-0 text-right tabular-nums text-v2-text-muted">{shortDate(date)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </WidgetCard>
  )
}

// Loan Admin ----------------------------------------------------------------

const workDaysTitle = (days: number) => `${days} ${days === 1 ? 'Working Day' : 'Working Days'}`

/** One bank a row, each mark a loan at the working days it has waited, against the days a bank usually needs. */
export function WithTheBanks({
  banks,
  held,
  className
}: {
  banks: ReturnType<typeof bankQueues>
  /** The bookings a bank holds, as Bookings counts them: one booking can sit with two banks. */
  held: number
  className?: string
}) {
  const { list, shown } = useFitItems<HTMLUListElement>(banks.length, 52)
  const scale = Math.max(BANK_LIMIT_DAYS + 3, ...banks.map(({ longest }) => longest + 1))
  const at = (days: number) => `${(days / scale) * 100}%`
  return (
    <WidgetCard
      title="With The Banks"
      meta={shown < banks.length ? `${shown} Of ${banks.length} Banks` : held}
      index={2}
      className={cn(DESK_CARD, className)}
      bodyClassName="flex flex-col"
    >
      {banks.length === 0 ? (
        <EmptyNote>No bank is deciding a loan.</EmptyNote>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="grid grid-cols-[7.5rem_minmax(0,1fr)_1rem] min-[1440px]:grid-cols-[9.25rem_minmax(0,1fr)_1rem] gap-x-2 pb-1 text-[11px] leading-[14px] text-v2-text-muted"
          >
            <span className="self-end">Working Days</span>
            <span className="relative ml-2 h-[14px]">
              <span className="absolute left-0 -translate-x-1/2">0</span>
              <span
                className="absolute -translate-x-1/2 whitespace-nowrap font-medium text-v2-text"
                style={{ left: at(BANK_LIMIT_DAYS) }}
              >
                Usual {BANK_LIMIT_DAYS}
              </span>
            </span>
          </div>
          <div className={cn(FIT_BOX, 'xl:min-h-24')}>
            <ul {...list} className={FIT_LIST}>
              {banks.map(({ bank, loans, longest }, i) => {
                const late = loans.filter(({ workDays }) => (workDays ?? 0) >= BANK_LIMIT_DAYS).length
                const marks = new Map<number, typeof loans>()
                for (const loan of loans)
                  marks.set(loan.workDays ?? 0, [...(marks.get(loan.workDays ?? 0) ?? []), loan])
                return (
                  <li
                    key={bank}
                    hidden={i >= shown}
                    className="grid min-h-[22px] flex-1 grid-cols-[7.5rem_minmax(0,1fr)_1rem] min-[1440px]:grid-cols-[9.25rem_minmax(0,1fr)_1rem] items-stretch gap-x-2 text-[12px] leading-4"
                  >
                    <span className="flex items-center text-[11px] leading-[14px] [overflow-wrap:anywhere]">
                      {bank}
                    </span>
                    <span className="sr-only">
                      {loans.length} {loans.length === 1 ? 'loan' : 'loans'}, the longest{' '}
                      {workDaysTitle(longest).toLowerCase()}
                      {late > 0 && `, ${late} at or past the usual ${BANK_LIMIT_DAYS}`}
                    </span>
                    <span aria-hidden="true" className="relative ml-2">
                      <span
                        className="absolute inset-y-0 right-0 border-l border-v2-text bg-v2-warning-bg"
                        style={{ left: at(BANK_LIMIT_DAYS) }}
                      />
                      <span className="absolute inset-x-0 top-1/2 h-px bg-v2-hairline" />
                      {[...marks].map(([days, same]) => (
                        <span
                          key={days}
                          className={cn(
                            'absolute top-1/2 -translate-x-1/2 -translate-y-1/2',
                            same.length > 1 && 'z-[1]'
                          )}
                          style={{ left: at(days) }}
                        >
                          <ChartTip
                            tip={`${same.map(({ booking }) => `${booking.unit} ${callName(booking.buyer.name)}`).join(', ')}: ${workDaysTitle(days)}`}
                          >
                            <span
                              className={cn(
                                'grid size-4 place-items-center rounded-full text-[11px] font-medium tabular-nums text-v2-text dark:text-v2-on-primary',
                                days >= BANK_LIMIT_DAYS ? 'bg-v2-data-coral' : 'bg-v2-data-lavender'
                              )}
                            >
                              {same.length > 1 && same.length}
                            </span>
                          </ChartTip>
                        </span>
                      ))}
                    </span>
                    <span aria-hidden="true" className="self-center text-right tabular-nums">
                      {loans.length}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        </>
      )}
    </WidgetCard>
  )
}

export function Papers({ papers }: { papers: ReturnType<typeof papersToChase> }) {
  const rows = papers.filter(({ missing, toSend }) => missing + toSend > 0)
  const most = rows[0] ? rows[0].missing + rows[0].toSend : 0
  const legend = [
    { label: 'Missing', colour: 'bg-v2-data-purple' },
    { label: 'To Send', colour: 'bg-v2-data-blue' }
  ]
  return (
    <WidgetCard
      title="Papers"
      index={3}
      className={cn(DESK_CARD, 'shrink-0')}
      bodyClassName="flex flex-col"
      action={
        rows.length > 0 && (
          <ul className="flex gap-3 text-[12px] leading-4 text-v2-text-secondary">
            {legend.map(({ label, colour }) => (
              <li key={label} className="flex items-center gap-1.5 whitespace-nowrap">
                <span aria-hidden="true" className={cn('size-2 rounded-full', colour)} />
                {label}
              </li>
            ))}
          </ul>
        )
      }
    >
      {rows.length === 0 ? (
        <EmptyNote>No paper is missing or waiting to be sent.</EmptyNote>
      ) : (
        <ul className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-[12px] leading-4 xl:[@media(max-height:895px)]:gap-y-1">
          {rows.map(({ document, missing, toSend }) => (
            <li key={document} className="col-span-full grid grid-cols-subgrid items-center">
              <span>{DOCUMENT_LABELS[document]}</span>
              <span className="sr-only">
                {missing} missing, {toSend} to send
              </span>
              <ChartTip tip={`${DOCUMENT_LABELS[document]}: ${missing} Missing, ${toSend} To Send`}>
                <span aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-v2-surface-muted">
                  <span className="bg-v2-data-purple" style={{ width: `${(missing / most) * 100}%` }} />
                  <span className="bg-v2-data-blue" style={{ width: `${(toSend / most) * 100}%` }} />
                </span>
              </ChartTip>
              <span aria-hidden="true" className="text-right tabular-nums">
                {missing + toSend}
              </span>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  )
}

export function FinancingReviews({ reviews }: { reviews: ReturnType<typeof financingReviews> }) {
  const { list, shown } = useFitItems<HTMLUListElement>(reviews.length, 72)
  return (
    <WidgetCard
      title="Financing To Review"
      meta={reviews.length > 0 ? reviews.length : undefined}
      index={4}
      className={cn(DESK_CARD, 'flex-1')}
      bodyClassName="flex flex-col"
    >
      {reviews.length === 0 ? (
        <EmptyNote>No loan was rejected or valued low.</EmptyNote>
      ) : (
        <div className={cn(FIT_BOX, 'xl:min-h-11')}>
          <ul {...list} className={cn(FIT_LIST, '*:not-first:border-t *:border-v2-hairline')}>
            {reviews.map(({ booking, low, bank, reason }, i) => (
              <li key={booking.id} hidden={i >= shown} className="flex-1 max-xl:nth-[n+6]:hidden">
                <Link
                  to={caseLink(booking)}
                  title={[bank, reason].filter(Boolean).join(': ') || undefined}
                  className={cn(ROW_LINK, 'flex h-full flex-col justify-center py-1')}
                >
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] leading-[18px]">
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      {callName(booking.buyer.name) || booking.unit}
                    </span>
                    <StatusPill tone={low ? 'warning' : 'danger'} className="h-[18px] px-1.5 text-[11px]">
                      {low ? 'Valued Low' : 'Rejected'}
                    </StatusPill>
                  </span>
                  {reason && (
                    <span className="text-[12px] leading-4 text-v2-text-secondary">
                      {/* The narrow column keeps the reason on one line; the bank is in the tooltip. */}
                      {bank && <span className="xl:max-[1799px]:sr-only">{bank}: </span>}
                      {reason}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </WidgetCard>
  )
}

// Legal Admin ---------------------------------------------------------------

type Board = ReturnType<typeof signingBoard>
const SIGNING_TONE = {
  ahead: 'bg-v2-info-bg text-v2-info-fg',
  missed: 'bg-v2-danger-bg text-v2-danger-fg',
  // No date yet: amber once it is past the days a signing should take to book, as the stall rule counts them.
  late: 'bg-v2-warning-bg text-v2-warning-fg',
  unset: 'bg-v2-surface text-v2-text'
}
type Signing = {
  booking: Booking
  tone: keyof typeof SIGNING_TONE
  /** Beside the unit, in a pile; a day shows the buyer there. */
  note?: string
  /** What the note means, for the tooltip and a screen reader. */
  means?: string
}

/** One place on the strip: a day, or a pile beside the days. */
function SigningCell({
  label,
  count,
  today = false,
  weekend = false,
  signings,
  className
}: {
  label: string
  /** Piles show their count; a day shows its bookings. */
  count?: number
  today?: boolean
  weekend?: boolean
  signings: Signing[]
  className?: string
}) {
  const heading = useId()
  const { list, shown } = useFitItems<HTMLUListElement>(signings.length)
  return (
    <li
      aria-labelledby={heading}
      className={cn(
        'flex min-w-0 gap-2 rounded-v2-md p-1.5 max-xl:items-start xl:flex-col xl:gap-1',
        weekend ? 'bg-v2-surface-muted/50' : 'bg-v2-surface-muted',
        className
      )}
    >
      <h3
        id={heading}
        className={cn(
          'flex shrink-0 items-center justify-between gap-1 rounded-v2-xs px-1.5 text-[12px] font-medium leading-5 whitespace-nowrap max-xl:w-24',
          today ? 'self-start rounded-full bg-v2-primary px-2 text-v2-on-primary' : 'text-v2-text-secondary'
        )}
      >
        {label}
        {count !== undefined && <span className="tabular-nums">{count}</span>}
      </h3>
      <div className="relative min-w-0 flex-1 overflow-hidden xl:min-h-20">
        <ul {...list} className={cn('flex gap-1 max-xl:flex-wrap xl:absolute xl:inset-x-0 xl:top-0 xl:flex-col')}>
          {signings.map(({ booking, tone, note, means }, i) => (
            <li key={booking.id} hidden={i >= shown}>
              <TipLink
                to={caseLink(booking)}
                tip={`${booking.unit}, ${booking.buyer.name}, ${booking.legalFirm}${means ? `, ${means}` : ''}`}
                className={cn(
                  'flex gap-x-2 rounded-v2-xs px-1.5 py-1 text-[11px] leading-4 outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus',
                  note ? 'flex-wrap items-baseline justify-between' : 'max-xl:items-baseline xl:flex-col',
                  SIGNING_TONE[tone]
                )}
              >
                <span className="font-v2-mono font-medium">{booking.unit}</span>
                {note ? (
                  <span className="tabular-nums">{note}</span>
                ) : (
                  <span className="[overflow-wrap:anywhere] xl:[@media(max-height:959px)]:sr-only">
                    {callName(booking.buyer.name)}
                  </span>
                )}
              </TipLink>
            </li>
          ))}
        </ul>
      </div>
      {shown < signings.length && (
        <Link to="/legal" className={cn(ROW_LINK, 'px-1.5 text-[11px] font-medium leading-[14px] text-v2-link')}>
          {signings.length - shown} More
        </Link>
      )}
    </li>
  )
}

export function Signings({ board, today, className }: { board: Board; today: string; className?: string }) {
  const daysLate = (on: string) => Math.round((Date.parse(today) - Date.parse(on)) / 86_400_000)
  return (
    <WidgetCard
      title="Signings"
      index={2}
      action={<WidgetLink to="/legal">Open Legal</WidgetLink>}
      className={cn(DESK_CARD, className)}
      bodyClassName="flex flex-col"
    >
      <ol
        className={cn(
          'flex flex-1 flex-col gap-1.5 xl:grid',
          board.later.length > 0
            ? 'xl:grid-cols-[minmax(0,1.6fr)_repeat(7,minmax(0,1fr))_minmax(0,1.6fr)_minmax(0,1.65fr)]'
            : 'xl:grid-cols-[minmax(0,1.6fr)_repeat(7,minmax(0,1fr))_minmax(0,1.65fr)]'
        )}
      >
        <SigningCell
          label="Missed"
          count={board.missed.length}
          signings={board.missed.map(({ booking, on }) => {
            const late = daysTitle(daysLate(on))
            return { booking, tone: 'missed', note: late, means: `Signing Missed ${late} Ago` }
          })}
        />
        {board.days.map(({ date, rows }) => (
          <SigningCell
            key={date}
            label={`${weekday(date)} ${dayOfMonth(date)}`}
            today={date === today}
            weekend={['Sat', 'Sun'].includes(weekday(date)!)}
            signings={rows.map(({ booking }) => ({ booking, tone: 'ahead' }))}
            className={rows.length === 0 ? 'max-xl:hidden' : undefined}
          />
        ))}
        {board.later.length > 0 && (
          <SigningCell
            label="Later"
            count={board.later.length}
            signings={board.later.map(({ booking, on }) => {
              const note = on ? shortDate(on) : 'No Day Named'
              return { booking, tone: 'ahead', note, means: note }
            })}
          />
        )}
        <SigningCell
          label="No Date Yet"
          count={board.noDate.length}
          signings={board.noDate.map(({ booking, summary }) => {
            const waited = summary.daysSinceLoIssued ? daysTitle(summary.daysSinceLoIssued) : 'Today'
            return {
              booking,
              tone: summary.stallReasons.some(isLegalStall) ? 'late' : 'unset',
              note: waited,
              means: `Loan Approved ${waited === 'Today' ? waited : `${waited} Ago`}`
            }
          })}
        />
      </ol>
    </WidgetCard>
  )
}

export function LawFirms({ firms, className }: { firms: FirmLoad[]; className?: string }) {
  const { list, shown } = useFitItems<HTMLUListElement>(firms.length, 44)
  return (
    <WidgetCard title="Law Firms" index={3} className={cn(DESK_CARD, className)} bodyClassName="flex flex-col">
      {firms.length === 0 ? (
        <EmptyNote>No firm is waiting on a signing.</EmptyNote>
      ) : (
        <div className={cn(FIT_BOX, 'xl:min-h-16')}>
          <ul
            {...list}
            className="grid grid-cols-[fit-content(65%)_minmax(2rem,1fr)_auto] gap-x-2.5 xl:absolute xl:inset-x-0 xl:top-0"
          >
            {firms.map(({ firm, awaiting, medianDays, valueRm }, i) => (
              <li
                key={firm}
                hidden={i >= shown}
                className="col-span-full grid grid-cols-subgrid items-center py-px text-[12px] leading-[18px]"
              >
                <span className="[overflow-wrap:anywhere]">{firm}</span>
                <ChartTip
                  tip={`${firm}: ${awaiting} Awaiting SPA, ${medianDays} Days Median, ${formatRmCompact(valueRm)}`}
                >
                  <BarTrack share={awaiting / firms[0]!.awaiting} fill={i === 0 ? 'ours' : 'foreground'} />
                </ChartTip>
                <span className="text-right tabular-nums">{awaiting}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </WidgetCard>
  )
}
