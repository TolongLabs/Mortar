/**
 * The Overview of the three desk roles. Every desk has the hero, Do This Now, Next Up and Mortar AI's suggestion, and
 * its own composition around them: people for Sales Admin, banks and papers for Loan Admin, signing dates for Legal
 * Admin. Do This Now is who to reach, how, why it comes first and what to say, opened by the hero's one Accent button.
 * Next Up ranks the cases after it, as many whole rows as fit, and View All opens All Actions. Snooze moves a case out
 * of the list until the day the person picks.
 *
 * `rows` arrive in `rankQueue` order (the rules rank; Mortar AI only words the
 * line to say, and its mark shows only when that wording was used).
 */

import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  callName,
  type Booking,
  type CaseSummary,
  type Snapshot,
  type StaffProfile,
  type TellAction
} from '@mortar/core'
import { countBookingHolders } from '@/components/bookings/bookingHolders'
import { formatRmCompact } from '@/components/case'
import type { NextStep } from '@/components/case/nextStep'
import { LearnedByMortar } from '@/components/case/LearnedByMortar'
import { PersonInitials } from '@/components/case-v2/AssignedTeam'
import { firmLoad, legalQueue, type LegalRow } from '@/components/legal/legal'
import {
  DESK_CARD,
  EmptyNote,
  FIT_BOX,
  FIT_LIST,
  FinancingReviews,
  GoneQuiet,
  LawFirms,
  NewBookings,
  Papers,
  Signings,
  WithTheBanks
} from '@/components/overview/DeskCards'
import {
  bankQueues,
  financingReviews,
  newBookingDays,
  papersToChase,
  quietBuyers,
  signingBoard
} from '@/components/overview/desk'
import {
  ALL_ACTIONS,
  LoadFailure,
  OverviewErrorToast,
  OverviewHero,
  WidgetLink,
  WidgetPlaceholder
} from '@/components/overview/Overview'
import { useFitItems } from '@/components/overview/useFitRows'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { StatusPill, WidgetCard, type V2Tone } from '@/components/v2/Card'
import { fetchSay } from '@/lib/api'
import { cn } from '@/lib/utils'
import { SnoozePanel } from './SnoozePanel'

/** Rows Next Up draws at most: more than the tallest window holds. */
const NEXT_UP = 14

type Action = TellAction
/** One case on Today: the rules' action for it, and the case's own step (for the Learned By Mortar link). */
export type TodayRow = { booking: Booking; summary: CaseSummary; step: NextStep; action: Action }

type Desk = 'sales-admin' | 'loan-admin' | 'legal-admin'

/**
 * Where each desk's cards stand from `xl`. The page's own order, for a phone and a screen reader, is Do This Now, Next
 * Up, then the desk's cards. In each column one list takes the room that is left and drops rows; the rest keep their
 * own height.
 */
const LAYOUT: Record<Desk, string> = {
  // The talk on the left, the long list of people beside it.
  'sales-admin':
    "xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1.05fr)_minmax(0,1.7fr)] xl:grid-rows-[auto_minmax(min-content,1fr)_auto] xl:[grid-template-areas:'now_now_next'_'quiet_new_next'_'quiet_tip_next']",
  // One slim band to act on, then the pipeline: banks, the queue, and what the desk still owes.
  'loan-admin':
    "xl:grid-cols-[minmax(0,1.12fr)_minmax(0,1.55fr)_minmax(0,1fr)] min-[1440px]:grid-cols-[minmax(0,1.12fr)_minmax(0,1.55fr)_minmax(0,0.9fr)] xl:grid-rows-[auto_minmax(min-content,1fr)] xl:[grid-template-areas:'now_now_tip'_'banks_next_owed']",
  // The dates across the whole page, the work under them, the suggestion as one line.
  'legal-admin':
    "xl:grid-cols-[minmax(0,1.42fr)_minmax(0,1.25fr)_minmax(0,0.95fr)] xl:grid-rows-[minmax(min-content,1fr)_auto_auto] xl:[@media(min-height:960px)]:grid-rows-[minmax(min-content,1fr)_minmax(312px,auto)_auto] xl:[grid-template-areas:'dates_dates_dates'_'now_next_firms'_'tip_tip_tip']"
}

/** Each card's place, by its name in `LAYOUT`. */
const AREA = {
  now: 'xl:[grid-area:now]',
  next: 'xl:[grid-area:next]',
  tip: 'xl:[grid-area:tip]',
  quiet: 'xl:[grid-area:quiet]',
  new: 'xl:[grid-area:new]',
  banks: 'xl:[grid-area:banks]',
  owed: 'xl:[grid-area:owed]',
  dates: 'md:max-xl:col-span-2 xl:[grid-area:dates]',
  firms: 'xl:[grid-area:firms]'
}

const LOADING_CARDS: Record<Desk, [string, keyof typeof AREA][]> = {
  'sales-admin': [
    ['Gone Quiet', 'quiet'],
    ['New Bookings', 'new']
  ],
  'loan-admin': [
    ['With The Banks', 'banks'],
    ['Papers', 'owed']
  ],
  'legal-admin': [
    ['Signings', 'dates'],
    ['Law Firms', 'firms']
  ]
}

const WHY_TONE: Record<Action['whyKind'], V2Tone> = {
  offer_expiring: 'danger',
  buyer_doubt: 'danger',
  papers_missing: 'warning',
  bank_silent: 'warning',
  signing_not_set: 'info',
  value: 'neutral',
  other: 'neutral'
}

export function Chips({
  action,
  first = false
}: {
  action: Pick<Action, 'channel' | 'why' | 'whyKind'>
  first?: boolean
}) {
  return (
    <>
      {action.channel ? (
        <StatusPill tone="info">{action.channel === 'whatsapp' ? 'WhatsApp' : 'Call'}</StatusPill>
      ) : null}
      <StatusPill tone={WHY_TONE[action.whyKind]}>
        {first ? 'Why first: ' : ''}
        {action.why}
      </StatusPill>
    </>
  )
}

export function TodayHome({
  snapshot,
  cases,
  profile,
  stalledValueRm,
  stalledCount,
  due,
  rows,
  suggested,
  today,
  factsReady = false,
  onSnooze,
  loading,
  failed,
  refreshFailed,
  onRetry
}: {
  snapshot: Snapshot | null
  cases: CaseSummary[]
  profile: StaffProfile
  stalledValueRm: number
  /** Every stalled booking the person can open, as Bookings counts them and as `stalledValueRm` adds them up. */
  stalledCount: number
  /** The person's own tasks due today or overdue. */
  due: number
  rows: TodayRow[]
  /** Mortar AI's reading or suggestion, told which case Do This Now shows. */
  suggested: (heroBookingId: string | null) => ReactNode
  /** The desks' today, for the Snooze dates. */
  today: string
  /** The offers and bankers have been read, so Mortar AI's line may replace the rule line; until then the rule line stays. */
  factsReady?: boolean
  /** Raises the "Snoozed: <reason>" task due on the chosen day. Rejects when it could not save. */
  onSnooze: (row: TodayRow, reason: string, dueOn: string) => Promise<void>
  loading: boolean
  failed: boolean
  refreshFailed: boolean
  onRetry: () => void
}) {
  const desk = profile.persona as Desk
  const hero = rows[0]
  const first = profile.callName ?? profile.name.split(' ')[0]
  const valueRm = rows.reduce((sum, row) => sum + row.booking.priceRm, 0)
  const detail = failed
    ? 'Your queue could not load.'
    : hero
      ? `${rows.length} ${rows.length === 1 ? 'case' : 'cases'} to act on today. ${formatRmCompact(valueRm)} is waiting on ${rows.length === 1 ? 'it' : 'them'}.`
      : 'Nothing is waiting on you today.'
  const awaiting = snapshot && desk === 'legal-admin' ? legalQueue(snapshot.bookings, cases, snapshot.events) : []

  return (
    <div className="flex min-w-0 flex-col gap-4 p-2 xl:min-h-full xl:gap-8 xl:[@media(max-height:859px)]:gap-3">
      <OverviewHero
        meta={`Good morning, ${first}. ${detail}`}
        stats={
          desk === 'legal-admin'
            ? [
                { label: 'awaiting SPA', value: awaiting.length },
                { label: 'due or overdue', value: due },
                {
                  label: 'value held',
                  value: formatRmCompact(awaiting.reduce((sum, row) => sum + row.booking.priceRm, 0))
                }
              ]
            : [
                { label: 'stalled', value: stalledCount },
                { label: 'due or overdue', value: due },
                { label: 'stalled value', value: formatRmCompact(stalledValueRm) }
              ]
        }
        loading={loading}
        failed={failed}
        action={
          hero
            ? { label: 'Open The Case', to: `/bookings/${hero.booking.id}` }
            : { label: 'Open Bookings', to: '/bookings' }
        }
        className="max-sm:[&>div:last-child]:flex-col max-sm:[&>div:last-child]:items-start max-sm:[&>div:last-child]:gap-3 max-sm:[&_p]:text-right max-sm:[&_p]:whitespace-normal"
      />
      <div
        aria-busy={loading}
        className={cn(
          'grid flex-1 grid-cols-1 gap-4 px-2 pb-4 md:max-xl:grid-cols-2 lg:px-6 lg:pb-6 xl:pb-10 xl:[@media(max-height:859px)]:gap-3 xl:[@media(max-height:859px)]:pb-4',
          !failed && LAYOUT[desk]
        )}
      >
        {failed ? (
          <WidgetCard title="Your Desk" className="col-span-full min-h-64">
            <LoadFailure title="Could Not Load Your Desk" detail="Your bookings did not arrive." onRetry={onRetry} />
          </WidgetCard>
        ) : loading || !snapshot ? (
          (
            [['Do This Now', 'now'], ['Next Up', 'next'], ...LOADING_CARDS[desk], ['Suggested', 'tip']] as [
              string,
              keyof typeof AREA
            ][]
          ).map(([title, area], i) => (
            <WidgetCard
              key={title}
              title={title}
              index={i}
              data-tour={area === 'next' ? 'open-tasks' : undefined}
              className={cn(DESK_CARD, AREA[area], area === 'tip' && 'bg-v2-tint-lavender')}
            >
              <WidgetPlaceholder />
            </WidgetCard>
          ))
        ) : (
          <>
            <DoThisNow
              key={hero?.booking.id ?? 'none'}
              hero={hero}
              total={rows.length}
              today={today}
              factsReady={factsReady}
              onSnooze={onSnooze}
              desk={desk}
            />
            <NextUp rows={rows} faces={desk === 'sales-admin'} />
            <DeskCards desk={desk} snapshot={snapshot} cases={cases} awaiting={awaiting} />
            <section aria-label="Suggested" className={cn('grid min-w-0', AREA.tip)}>
              {suggested(hero?.booking.id ?? null)}
            </section>
          </>
        )}
      </div>
      <OverviewErrorToast show={refreshFailed} message="Could Not Refresh Your Bookings." onRetry={onRetry} />
    </div>
  )
}

/** The cards only this desk has. */
function DeskCards({
  desk,
  snapshot,
  cases,
  awaiting
}: {
  desk: Desk
  snapshot: Snapshot
  cases: CaseSummary[]
  awaiting: LegalRow[]
}) {
  const bookings = new Map(snapshot.bookings.map((booking) => [booking.id, booking]))
  if (desk === 'sales-admin') {
    return (
      <>
        <GoneQuiet buyers={quietBuyers(cases, bookings)} className={AREA.quiet} />
        <NewBookings days={newBookingDays(snapshot)} className={AREA.new} />
      </>
    )
  }
  if (desk === 'loan-admin') {
    return (
      <>
        <WithTheBanks
          banks={bankQueues(cases, bookings)}
          held={countBookingHolders(cases).bank.total}
          className={AREA.banks}
        />
        <div className={cn('flex min-w-0 flex-col gap-4 xl:[@media(max-height:859px)]:gap-3', AREA.owed)}>
          <Papers papers={papersToChase(cases, bookings, snapshot.events)} />
          <FinancingReviews reviews={financingReviews(cases, bookings, snapshot.events)} />
        </div>
      </>
    )
  }
  const today = snapshot.meta.referenceDate
  return (
    <>
      <Signings board={signingBoard(awaiting, today)} today={today} className={AREA.dates} />
      <LawFirms firms={firmLoad(awaiting)} className={AREA.firms} />
    </>
  )
}

function DoThisNow({
  hero,
  total,
  today,
  factsReady,
  onSnooze,
  desk
}: {
  hero: TodayRow | undefined
  total: number
  today: string
  factsReady: boolean
  onSnooze: (row: TodayRow, reason: string, dueOn: string) => Promise<void>
  desk: Desk
}) {
  const [snoozing, setSnoozing] = useState(false)
  const [snooze, setSnooze] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })

  // The rule line shows at once; Mortar AI's wording replaces it only when the server says it wrote it.
  const hasLine = !!hero?.action.say
  // An answer belongs to one case, one sentence and one rule line: if any changes, it is stale.
  const sayKey = hero ? `${hero.booking.id}|${hero.action.sentence}|${hero.action.say ?? ''}` : ''
  const heroId = hero?.booking.id ?? null
  const [said, setSaid] = useState<{ key: string; say: string; source: 'ai' | 'rules' } | null>(null)
  useEffect(() => {
    if (!heroId || !hasLine || !factsReady) return
    let live = true
    fetchSay(heroId)
      .then((result) => {
        if (live && result.say) setSaid({ key: sayKey, say: result.say, source: result.source })
      })
      .catch(() => {
        /* The rule wording stays. */
      })
    return () => {
      live = false
    }
  }, [heroId, hasLine, sayKey, factsReady])
  const aiSay = factsReady && hasLine && said && said.key === sayKey && said.source === 'ai' ? said.say : null
  const say = aiSay ?? hero?.action.say ?? null
  // The buyer's buttons only when the step reaches the buyer: a silent bank is a call to the banker.
  const toBuyer = !!hero?.action.channel && hero.action.kind !== 'bank'
  // The Loan desk's band keeps its chips on the title's line, where there is room for them.
  const band = useMediaQuery('(min-width: 1280px)') && desk === 'loan-admin'
  const chips = hero ? <Chips action={hero.action} first /> : null

  return (
    <WidgetCard
      title="Do This Now"
      meta={hero ? `1 of ${total}` : undefined}
      index={0}
      role="region"
      aria-label="Do This Now"
      action={
        hero ? (
          <div className="flex shrink-0 items-center gap-2">
            {band && chips}
            <Popover open={snoozing} onOpenChange={(open) => !snooze.busy && setSnoozing(open)}>
              <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="sm">
                  Snooze
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                collisionPadding={16}
                className="w-auto max-w-[calc(100vw-2rem)] border-0 bg-transparent p-0 shadow-none"
              >
                <SnoozePanel
                  name={hero.booking.buyer.name}
                  today={today}
                  busy={snooze.busy}
                  error={snooze.error}
                  onCancel={() => setSnoozing(false)}
                  onSnooze={(reason, dueOn) => {
                    setSnooze({ busy: true, error: null })
                    onSnooze(hero, reason, dueOn)
                      .then(() => {
                        setSnooze({ busy: false, error: null })
                        setSnoozing(false)
                      })
                      .catch((e: unknown) =>
                        setSnooze({
                          busy: false,
                          error: e instanceof Error ? e.message : 'Could Not Snooze The Case. Try Again.'
                        })
                      )
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>
        ) : undefined
      }
      className={cn(DESK_CARD, AREA.now)}
    >
      {hero ? (
        <div
          className={cn(
            'grid gap-3',
            desk === 'loan-admin' && 'xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:gap-5'
          )}
        >
          <div className={cn('min-w-0', desk === 'sales-admin' && 'flex gap-3')}>
            {desk === 'sales-admin' && <PersonInitials name={hero.booking.buyer.name} />}
            <div className="min-w-0 space-y-2">
              {!band && <p className="flex flex-wrap items-center gap-2">{chips}</p>}
              <p
                title={hero.action.sentence}
                className="text-[17px] font-medium leading-6 tracking-[-0.01em] text-pretty [overflow-wrap:anywhere] xl:[@media(max-height:895px)]:text-[15px] xl:[@media(max-height:895px)]:leading-[22px]"
              >
                {hero.action.sentence}
              </p>
            </div>
          </div>
          {say ? (
            <div
              className={cn(
                'flow-root self-start rounded-v2-md bg-v2-surface-muted px-3.5 py-2.5 xl:[@media(max-height:895px)]:px-3 xl:[@media(max-height:895px)]:py-2 xl:[@media(max-height:895px)]:text-[13px] xl:[@media(max-height:895px)]:leading-[18px]',
                desk === 'sales-admin' && 'rounded-tl-v2-xs sm:ml-11'
              )}
            >
              {/* On a short window the quote says it is what to say, and the mark shares its first line. */}
              <p className="flex items-center justify-between gap-3 text-[12px] font-medium leading-4 text-v2-text-secondary xl:[@media(max-height:895px)]:float-right xl:[@media(max-height:895px)]:ml-3 xl:[@media(max-height:895px)]:leading-[18px]">
                <span className="xl:[@media(max-height:895px)]:sr-only">What to say</span>
                {aiSay ? <span className="text-v2-link">Mortar AI wrote this</span> : null}
              </p>
              <q className="mt-1 block text-[14px] leading-5 [overflow-wrap:anywhere] xl:[@media(max-height:895px)]:mt-0 xl:[@media(max-height:895px)]:inline xl:[@media(max-height:895px)]:text-[13px]">
                {say}
              </q>
            </div>
          ) : null}
          {toBuyer || hero.step.learned ? (
            <div
              className={cn(
                'flex flex-wrap items-center gap-2',
                desk === 'sales-admin' && 'sm:ml-11',
                // The hero opens the case, so a short window leaves Call and WhatsApp to the case page.
                !hero.step.learned && 'xl:[@media(max-height:959px)]:hidden'
              )}
            >
              {toBuyer ? (
                <div className="contents xl:[@media(max-height:959px)]:hidden">
                  <Button asChild variant="secondary" size="sm">
                    <a
                      href={`/api/bookings/${encodeURIComponent(hero.booking.id)}/call`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Call {callName(hero.booking.buyer.name)}
                    </a>
                  </Button>
                  <Button asChild variant="secondary" size="sm">
                    <a
                      href={`/api/bookings/${encodeURIComponent(hero.booking.id)}/whatsapp?kind=say`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      WhatsApp {callName(hero.booking.buyer.name)}
                    </a>
                  </Button>
                </div>
              ) : null}
              {hero.step.learned ? <LearnedByMortar /> : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex h-full min-h-28 flex-col items-center justify-center gap-1 text-center">
          <p className="text-[17px] font-medium">Nothing To Act On Today</p>
          <p className="v2-body text-v2-text-secondary">Every case on your desk has a next step in hand.</p>
        </div>
      )}
    </WidgetCard>
  )
}

function NextUp({ rows, faces }: { rows: TodayRow[]; faces: boolean }) {
  const rest = rows.slice(1, 1 + NEXT_UP)
  const { list, shown } = useFitItems<HTMLOListElement>(rest.length, 110)
  // A list this short would leave the card half empty, so it says that it ends.
  const short = rest.length < 3
  return (
    <WidgetCard
      id="overview-queue"
      tabIndex={-1}
      title="Next Up"
      meta={Math.max(0, rows.length - 1)}
      index={1}
      action={<WidgetLink to={ALL_ACTIONS}>View All</WidgetLink>}
      data-tour="open-tasks"
      className={cn(DESK_CARD, AREA.next, 'outline-none focus-visible:ring-2 focus-visible:ring-v2-focus')}
      bodyClassName="flex flex-col"
    >
      {rest.length === 0 ? (
        <EmptyNote>No other case to act on.</EmptyNote>
      ) : (
        <div className={short ? undefined : cn(FIT_BOX, 'xl:min-h-40')}>
          <ol {...list} className={cn(short ? 'flex flex-col' : FIT_LIST, '*:not-first:border-t *:border-v2-hairline')}>
            {rest.map((row, i) => (
              <li key={row.booking.id} hidden={!short && i >= shown} className="flex-1 max-xl:nth-[n+6]:hidden">
                <QueueRow row={row} rank={i + 2} face={faces} />
              </li>
            ))}
          </ol>
        </div>
      )}
      {short && rest.length > 0 && (
        // The note fills the room that is left; with less than its own height left, it goes.
        <div className="flex flex-1 flex-col xl:[container-type:size]">
          <div className="flex flex-1 flex-col [@container(max-height:63px)]:hidden">
            <EmptyNote>Nothing else waits today.</EmptyNote>
          </div>
        </div>
      )}
    </WidgetCard>
  )
}

function QueueRow({ row, rank, face }: { row: TodayRow; rank: number; face: boolean }) {
  const { booking, action } = row
  return (
    <Link
      to={`/bookings/${booking.id}`}
      data-testid={`today-row-${booking.id}`}
      title={action.sentence}
      className={cn(
        'grid h-full content-center items-start gap-x-3 rounded-v2-sm py-2 xl:[@media(max-height:895px)]:py-1.5 outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus focus-visible:ring-inset',
        face ? 'grid-cols-[32px_minmax(0,1fr)]' : 'grid-cols-[18px_minmax(0,1fr)]'
      )}
    >
      <span
        className={cn(
          'relative text-v2-text-secondary tabular-nums',
          face ? 'h-8 text-[11px]' : 'text-right text-[13px] leading-5'
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            face &&
              'absolute -right-1 -bottom-1.5 z-[1] grid size-[18px] place-items-center rounded-full bg-v2-surface shadow-v2-raised'
          )}
        >
          {rank}
        </span>
        <span className="sr-only">
          Rank {rank}, unit {booking.unit}.{' '}
        </span>
        {face && <PersonInitials name={booking.buyer.name} />}
      </span>
      <span className="min-w-0 space-y-0.5">
        {/* A name keeps its longest word whole: the pill goes under it first. */}
        <span className="flex flex-wrap items-start gap-x-2 gap-y-0.5">
          <span className="flex max-w-full min-w-min flex-1 flex-wrap items-baseline gap-x-1.5">
            <span className="max-w-full text-[14px] font-medium leading-5 break-words">{booking.buyer.name}</span>
            <span aria-hidden="true" className="font-v2-mono text-[11px] leading-5 text-v2-text-muted">
              {booking.unit}
            </span>
          </span>
          <StatusPill tone={WHY_TONE[action.whyKind]} className="h-5 px-1.5 text-[11px]">
            {action.why}
          </StatusPill>
        </span>
        <span className="block text-[13px] leading-[18px] text-pretty text-v2-text-secondary [overflow-wrap:anywhere]">
          {action.sentence}
        </span>
      </span>
    </Link>
  )
}
