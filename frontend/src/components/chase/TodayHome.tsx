/**
 * The Overview of the three desk roles. Every desk has the hero, Do This Now, Next Up and Mortar AI's suggestion, and
 * its own composition around them: people for Sales Admin, banks and papers for Loan Admin, signing dates for Legal
 * Admin. Do This Now is who to reach, why, and how. Next Up ranks the cases after it, as many whole rows as fit, and
 * View All opens All Actions. Snooze moves a case out of the list until the day the person picks.
 *
 * Nothing on the page changes once the skeleton clears: Mortar AI's wording of what to say waits behind What To Say.
 * `rows` arrive in `rankQueue` order (the rules rank; Mortar AI only words the line to say, and its mark shows only
 * when that wording was used).
 */

import { useEffect, useState, type ReactNode } from 'react'
import { Copy, MessageCircle, Phone, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  bankQueues,
  callName,
  type Booking,
  type CaseSummary,
  type Snapshot,
  type StaffProfile,
  type TellAction
} from '@mortar/core'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { formatRmCompact } from '@/components/case'
import type { NextStep } from '@/components/case/nextStep'
import { LearnedByMortar } from '@/components/case/LearnedByMortar'
import { PersonInitials } from '@/components/case-v2/AssignedTeam'
import { copyMessageText } from '@/components/case-v2/CopyMessageDialog'
import { legalQueue, type LegalRow } from '@/components/legal/legal'
import {
  DESK_CARD,
  EmptyNote,
  FIGURE_M,
  FIT_BOX,
  FIT_LIST,
  FinancingReviews,
  GoneQuiet,
  Papers,
  ROW_LINK,
  Signings,
  ToneDot,
  WithTheBanks
} from '@/components/overview/DeskCards'
import {
  caseWords,
  financingReviews,
  loansByWait,
  papersToChase,
  quietBuyers,
  signingBoard
} from '@/components/overview/desk'
import {
  ALL_ACTIONS,
  LoadFailure,
  OverviewErrorToast,
  OverviewHero,
  Placeholder,
  WidgetLink
} from '@/components/overview/Overview'
import { SUGGESTION_ROW } from '@/components/overview/Suggested'
import { useFitItems } from '@/components/overview/useFitRows'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { StatusPill, SuggestionCard, WidgetCard, type V2Tone } from '@/components/v2/Card'
import { fetchSay } from '@/lib/api'
import { cn } from '@/lib/utils'
import { recentBookings } from './today'
import { SnoozePanel } from './SnoozePanel'

/** Rows Next Up draws at most: more than the tallest window holds. */
const NEXT_UP = 14

type Action = TellAction
/** One case on Today: the rules' action for it, and the case's own step (for the Learned By Mortar link). */
export type TodayRow = { booking: Booking; summary: CaseSummary; step: NextStep; action: Action }

type Desk = 'sales-admin' | 'loan-admin' | 'legal-admin'

/**
 * Where each desk's cards stand from `xl`, on six columns. The page's own order, for a phone and a screen reader, is Do
 * This Now, Next Up, then the desk's cards. Lists take the room that is left and drop rows.
 */
const LAYOUT: Record<Desk, string> = {
  'sales-admin':
    "xl:grid-rows-[auto_minmax(min-content,1fr)_auto] xl:[grid-template-areas:'now_now_now_now_side_side'_'next_next_next_next_side_side'_'tip_tip_tip_tip_tip_tip']",
  'loan-admin':
    "xl:grid-rows-[auto_minmax(min-content,1fr)_auto] xl:[grid-template-areas:'now_now_now_main_main_main'_'next_next_next_next_side_side'_'tip_tip_tip_tip_tip_tip']",
  // The dates across the whole page, the work under them.
  'legal-admin':
    "xl:grid-rows-[minmax(min-content,1fr)_minmax(min-content,1fr)_auto] xl:[@media(max-height:799px)]:grid-rows-[minmax(min-content,1fr)_auto_auto] xl:[grid-template-areas:'main_main_main_main_main_main'_'now_now_now_now_next_next'_'tip_tip_tip_tip_tip_tip']"
}

/** Each card's place, by its name in `LAYOUT`. */
const AREA = {
  now: 'xl:[grid-area:now]',
  next: 'xl:[grid-area:next]',
  tip: 'md:max-xl:col-span-2 xl:[grid-area:tip]',
  main: 'md:max-xl:col-span-2 xl:[grid-area:main]',
  side: 'md:max-xl:col-span-2 xl:[grid-area:side]'
}

/** The room Do This Now's body takes, so the card is one height while it loads and after. */
const NOW_BODY = 'flex flex-col justify-between gap-5 min-h-30 xl:[@media(max-height:799px)]:min-h-[114px]'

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
  rows: TodayRow[]
  /** Mortar AI's reading or suggestion, told which case Do This Now shows. */
  suggested: (heroBookingId: string | null) => ReactNode
  /** The desks' today, for the Snooze dates. */
  today: string
  /** The offers and bankers were read, so Mortar AI may word the line to say; without them the rule line stands. */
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
  const detail = failed
    ? 'Your queue could not load.'
    : hero
      ? `${rows.length} ${rows.length === 1 ? 'case needs' : 'cases need'} you today.`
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
                {
                  label: 'value held',
                  value: formatRmCompact(awaiting.reduce((sum, row) => sum + row.booking.priceRm, 0))
                }
              ]
            : [
                { label: 'stalled', value: stalledCount },
                { label: 'stalled value', value: formatRmCompact(stalledValueRm) },
                ...(snapshot && desk === 'sales-admin'
                  ? [{ label: 'new this week', value: recentBookings(snapshot).length }]
                  : [])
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
          'grid flex-1 grid-cols-1 gap-4 px-2 pb-4 md:max-xl:grid-cols-2 lg:px-6 lg:pb-6 xl:grid-cols-6 xl:pb-10 xl:[@media(max-height:859px)]:gap-3 xl:[@media(max-height:859px)]:pb-4',
          !failed && LAYOUT[desk]
        )}
      >
        {failed ? (
          <WidgetCard title="Your Desk" className="col-span-full min-h-64">
            <LoadFailure title="Could Not Load Your Desk" detail="Your bookings did not arrive." onRetry={onRetry} />
          </WidgetCard>
        ) : loading || !snapshot ? (
          <DeskSkeleton desk={desk} />
        ) : (
          <>
            <DoThisNow
              key={hero?.booking.id ?? 'none'}
              hero={hero}
              today={today}
              factsReady={factsReady}
              onSnooze={onSnooze}
            />
            <NextUp rows={rows} nameBank={desk === 'loan-admin'} />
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
  if (desk === 'sales-admin') return <GoneQuiet buyers={quietBuyers(cases, bookings)} className={AREA.side} />
  if (desk === 'loan-admin') {
    return (
      <>
        <WithTheBanks waits={loansByWait(bankQueues(cases, bookings))} className={AREA.main} />
        <div className={cn('flex min-w-0 flex-col gap-4 xl:[@media(max-height:859px)]:gap-3', AREA.side)}>
          <Papers papers={papersToChase(cases, bookings, snapshot.events)} labels={DOCUMENT_LABELS} />
          <FinancingReviews reviews={financingReviews(cases, bookings, snapshot.events)} />
        </div>
      </>
    )
  }
  const today = snapshot.meta.referenceDate
  return <Signings board={signingBoard(awaiting, today)} today={today} className={AREA.main} />
}

/** The page's own boxes with nothing in them yet, so no card moves when the queue arrives. */
function DeskSkeleton({ desk }: { desk: Desk }) {
  const bars = (count: number, className: string) =>
    Array.from({ length: count }, (_, i) => <Placeholder key={i} className={className} />)
  // From `xl` the shapes take no height of their own, as the lists they stand for take none.
  const clip = (shapes: ReactNode) => (
    <div className={cn(FIT_BOX, 'h-full')}>
      <div className="xl:absolute xl:inset-x-0 xl:top-0">{shapes}</div>
    </div>
  )
  const card = (title: string, area: keyof typeof AREA, body: ReactNode, index: number) => (
    <WidgetCard
      title={title}
      index={index}
      data-tour={area === 'next' ? 'open-tasks' : undefined}
      className={cn(DESK_CARD, AREA[area])}
    >
      {body}
    </WidgetCard>
  )
  return (
    <>
      {card(
        'Do This Now',
        'now',
        <div className={NOW_BODY}>
          <div className="flex items-center gap-4">
            <Placeholder className="size-12 shrink-0 rounded-full!" />
            <div className="min-w-0 flex-1 space-y-3">
              <Placeholder className="h-6 w-48 max-w-full" />
              <Placeholder className="h-3 w-70 max-w-full" />
            </div>
          </div>
          <div className="flex gap-2">{bars(2, 'h-9 w-28 rounded-full!')}</div>
        </div>,
        0
      )}
      {card('Next Up', 'next', clip(<div className="space-y-8 pt-3">{bars(4, 'h-3 w-full')}</div>), 1)}
      {desk === 'sales-admin' &&
        card(
          'Gone Quiet',
          'side',
          clip(
            <div className="space-y-8">
              <Placeholder className="h-11 w-40" />
              {bars(6, 'h-2 w-full')}
            </div>
          ),
          2
        )}
      {desk === 'loan-admin' && (
        <>
          {card('With The Banks', 'main', clip(<Placeholder className="h-28 w-full" />), 2)}
          <div className={cn('flex min-w-0 flex-col gap-4 xl:[@media(max-height:859px)]:gap-3', AREA.side)}>
            {['Papers', 'Financing To Review'].map((title, i) => (
              <WidgetCard key={title} title={title} index={3 + i} className={cn(DESK_CARD, 'flex-1')}>
                <Placeholder className="h-9 w-full" />
              </WidgetCard>
            ))}
          </div>
        </>
      )}
      {desk === 'legal-admin' && card('Signings', 'main', clip(<Placeholder className="h-28 w-full" />), 2)}
      <div className={cn('grid min-w-0', AREA.tip)}>
        <SuggestionCard
          variant="row"
          className={SUGGESTION_ROW}
          suggestion={
            <span aria-hidden="true" className="block h-3 w-65 max-w-full rounded-v2-xs bg-v2-data-lavender-soft" />
          }
        />
      </div>
    </>
  )
}

function DoThisNow({
  hero,
  today,
  factsReady,
  onSnooze
}: {
  hero: TodayRow | undefined
  today: string
  factsReady: boolean
  onSnooze: (row: TodayRow, reason: string, dueOn: string) => Promise<void>
}) {
  const [snoozing, setSnoozing] = useState(false)
  const [snooze, setSnooze] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })
  if (!hero) {
    return (
      <WidgetCard
        title="Do This Now"
        index={0}
        role="region"
        aria-label="Do This Now"
        className={cn(DESK_CARD, AREA.now)}
      >
        <div className="flex h-full min-h-28 flex-col items-center justify-center gap-1 text-center">
          <p className="text-[17px] font-medium">Nothing To Act On Today</p>
          <p className="v2-body text-v2-text-secondary">Every case on your desk has a next step in hand.</p>
        </div>
      </WidgetCard>
    )
  }

  const { booking, action, step } = hero
  const { who, where, line } = caseWords(hero)
  // The buyer's buttons only when the step reaches the buyer: a silent bank is a call to the banker.
  const toBuyer = !!action.channel && action.kind !== 'bank'
  const called = callName(booking.buyer.name)
  const path = `/api/bookings/${encodeURIComponent(booking.id)}`
  const reach = [
    { key: 'call', word: 'Call', href: `${path}/call`, Icon: Phone },
    { key: 'whatsapp', word: 'WhatsApp', href: `${path}/whatsapp?kind=say`, Icon: MessageCircle }
  ]
  // The way the rule picked comes first, in ink.
  if (action.channel === 'whatsapp') reach.reverse()

  return (
    <WidgetCard
      title="Do This Now"
      index={0}
      role="region"
      aria-label="Do This Now"
      action={
        <Popover open={snoozing} onOpenChange={(open) => !snooze.busy && setSnoozing(open)}>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="-mr-3">
              Snooze
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            collisionPadding={16}
            className="w-auto max-w-[calc(100vw-2rem)] border-0 bg-transparent p-0 shadow-none"
          >
            <SnoozePanel
              name={booking.buyer.name}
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
      }
      className={cn(DESK_CARD, AREA.now)}
      bodyClassName="grid grid-cols-1"
    >
      <div className={NOW_BODY}>
        <div className="flex min-w-0 items-center gap-4">
          <PersonInitials name={who} size={48} />
          <div className="min-w-0 space-y-0.5">
            <p className="flex flex-wrap items-baseline gap-x-3">
              <span className={cn(FIGURE_M, 'max-w-full [overflow-wrap:anywhere]')}>{who}</span>
              {where && (
                <span
                  className={cn(
                    'text-v2-text-muted',
                    where === booking.unit
                      ? 'font-v2-mono text-[13px] leading-[18px] font-medium'
                      : 'text-[15px] leading-[22px]'
                  )}
                >
                  {where}
                </span>
              )}
            </p>
            <p
              title={action.sentence}
              className="flex items-baseline gap-2 text-[15px] leading-[22px] text-v2-text-secondary"
            >
              <span className="flex h-[22px] items-center self-start">
                <ToneDot tone={WHY_TONE[action.whyKind]} />
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{line}</span>
            </p>
          </div>
        </div>
        {(toBuyer || action.say || step.learned) && (
          <div className="flex flex-wrap items-center gap-2">
            {toBuyer &&
              reach.map(({ key, word, href, Icon }, i) => (
                <Button key={key} asChild variant={i === 0 ? 'primary' : 'secondary'}>
                  <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${word} ${called}`.trim()}>
                    <Icon aria-hidden="true" />
                    {/* A very long name ends in dots here; it stands in full above and in the button's own name. */}
                    <span className="max-w-56 truncate">{i === 0 ? `${word} ${called}`.trim() : word}</span>
                  </a>
                </Button>
              ))}
            {action.say && (
              <WhatToSay
                // An answer belongs to one sentence and one rule line: if either changes, it is asked for again.
                key={`${factsReady}|${action.sentence}|${action.say}`}
                bookingId={booking.id}
                rule={action.say}
                ask={factsReady}
                sendHref={toBuyer ? `${path}/whatsapp?kind=say` : null}
                lead={!toBuyer}
              />
            )}
            {step.learned ? <LearnedByMortar /> : null}
          </div>
        )}
      </div>
    </WidgetCard>
  )
}

/**
 * The message to send, behind a button. Mortar AI words it in the background from the moment the page is drawn, so it is
 * usually ready when the panel opens; until then the panel waits, and never shows one wording and then another.
 */
function WhatToSay({
  bookingId,
  rule,
  ask,
  sendHref,
  lead
}: {
  bookingId: string
  rule: string
  ask: boolean
  /** The server's WhatsApp link, which always carries the rule's wording. */
  sendHref: string | null
  /** The only button of the card, so it is the ink one. */
  lead: boolean
}) {
  const [said, setSaid] = useState<{ say: string; source: 'ai' | 'rules' | 'page' } | null>(
    ask ? null : { say: rule, source: 'page' }
  )
  useEffect(() => {
    if (!ask) return
    let live = true
    fetchSay(bookingId)
      .then(({ say, source }) => live && setSaid(say ? { say, source } : { say: rule, source: 'page' }))
      .catch(() => live && setSaid({ say: rule, source: 'page' }))
    return () => {
      live = false
    }
  }, [ask, bookingId, rule])
  // Only the server's own rule line is sure to be what its WhatsApp link opens with.
  const send = said?.source === 'rules' ? sendHref : null
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant={lead ? 'primary' : 'ghost'}>
          <Sparkles aria-hidden="true" />
          What To Say
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={16}
        role="dialog"
        aria-label="What To Say"
        aria-busy={!said}
        className="grid w-100 max-w-[calc(100vw-2rem)] gap-4 rounded-v2-lg border-0 bg-v2-surface p-5 font-v2-sans text-v2-text shadow-v2-overlay"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[17px] leading-6 font-medium tracking-[-0.01em]">What To Say</h3>
          {said?.source === 'ai' && (
            <span className="flex items-center gap-1.5 text-[12px] leading-4 font-medium text-v2-link">
              <Sparkles aria-hidden="true" className="size-3.5" />
              Mortar AI wrote this
            </span>
          )}
        </div>
        {said ? (
          <q className="text-[15px] leading-[22px] [overflow-wrap:anywhere] [quotes:none]">{said.say}</q>
        ) : (
          <div role="status" className="space-y-2.5 py-1">
            <span className="sr-only">Writing the message.</span>
            <Placeholder className="h-3 w-full" />
            <Placeholder className="h-3 w-11/12" />
            <Placeholder className="h-3 w-1/2" />
          </div>
        )}
        <div className="flex gap-2">
          {send && (
            <Button asChild size="sm">
              <a href={send} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden="true" />
                Send On WhatsApp
              </a>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant={send ? 'secondary' : 'primary'}
            disabled={!said}
            onClick={() => said && void copyMessageText(said.say, bookingId)}
          >
            <Copy aria-hidden="true" />
            Copy
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function NextUp({ rows, nameBank }: { rows: TodayRow[]; nameBank: boolean }) {
  const rest = rows.slice(1, 1 + NEXT_UP)
  const { list, shown } = useFitItems<HTMLOListElement>(rest.length, 56)
  return (
    <WidgetCard
      id="overview-queue"
      tabIndex={-1}
      title="Next Up"
      meta={Math.max(0, rows.length - 1)}
      index={1}
      action={<WidgetLink to={ALL_ACTIONS}>View All</WidgetLink>}
      data-tour="open-tasks"
      className={cn(DESK_CARD, 'gap-3', AREA.next, 'outline-none focus-visible:ring-2 focus-visible:ring-v2-focus')}
      bodyClassName="flex flex-col"
    >
      {rest.length === 0 ? (
        <EmptyNote>No other case to act on.</EmptyNote>
      ) : (
        <div className={cn(FIT_BOX, '@container/rows xl:min-h-24')}>
          <ol {...list} className={cn(FIT_LIST, '*:not-first:border-t *:border-v2-hairline')}>
            {rest.map((row, i) => (
              <li key={row.booking.id} hidden={i >= shown} className="flex-1 max-xl:nth-[n+6]:hidden">
                <QueueRow row={row} rank={i + 2} nameBank={nameBank} />
              </li>
            ))}
          </ol>
        </div>
      )}
    </WidgetCard>
  )
}

/** One case on one line: buyer, unit, reason, how long. A narrow card puts the reason under the name. */
function QueueRow({ row, rank, nameBank }: { row: TodayRow; rank: number; nameBank: boolean }) {
  const { booking, action } = row
  const { short, bank, wait } = caseWords(row)
  return (
    <Link
      to={`/bookings/${booking.id}`}
      data-testid={`today-row-${booking.id}`}
      title={action.sentence}
      className={cn(
        ROW_LINK,
        'grid h-full min-h-11 grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 py-1.5',
        '@min-[520px]/rows:grid-cols-[24px_minmax(0,184px)_68px_minmax(0,1fr)_auto]'
      )}
    >
      <PersonInitials name={booking.buyer.name} size={24} />
      <span className="sr-only">Rank {rank}. </span>
      <span className="min-w-0 text-[14px] leading-5 font-medium break-words">{booking.buyer.name}</span>
      <span className="font-v2-mono text-right text-[12px] leading-4 text-v2-text-muted @min-[520px]/rows:text-left">
        {booking.unit}
      </span>
      <span className="flex min-w-0 items-center gap-2 text-[13px] leading-[18px] text-v2-text-secondary @max-[519px]/rows:col-start-2">
        <ToneDot tone={WHY_TONE[action.whyKind]} />
        <span className="min-w-0 break-words">{nameBank && bank ? `${bank} is silent` : short}</span>
      </span>
      <span className="text-right text-[13px] leading-[18px] whitespace-nowrap text-v2-text-secondary tabular-nums">
        {wait}
      </span>
    </Link>
  )
}
