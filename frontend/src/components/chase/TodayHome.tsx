/**
 * Today for the desk personas (Sales, Loan and Legal Admin), inside the Overview
 * shell: the Hero Card and the bento stay, the forecast widgets go. The first
 * case is the Do This Now card: who to reach, how, why it comes first and what
 * to say, opened by the hero's one Accent button. The next cases follow in Next
 * Up as ranked rows, as many as the card holds, and View All opens the rest.
 * Snooze moves a case out of the list until the day the person picks.
 *
 * `rows` arrive in `rankQueue` order (the rules rank; Mortar AI only words the
 * line to say, and its mark shows only when that wording was used).
 */

import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { callName, type Booking, type CaseSummary, type TellAction } from '@mortar/core'
import { formatRmCompact } from '@/components/case'
import type { NextStep } from '@/components/case/nextStep'
import { LearnedByMortar } from '@/components/case/LearnedByMortar'
import { ALL_ACTIONS, WidgetLink } from '@/components/overview/Overview'
import { RoleOverview } from '@/components/overview/RoleOverview'
import { useFitRows } from '@/components/overview/useFitRows'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { StatusPill, WidgetCard, type V2Tone } from '@/components/v2/Card'
import { fetchSay } from '@/lib/api'
import { cn } from '@/lib/utils'
import { SnoozePanel } from './SnoozePanel'

/** Rows Next Up shows at most. */
const NEXT_UP = 4

type Action = TellAction
/** One case on Today: the rules' action for it, and the case's own step (for the Learned By Mortar link). */
export type TodayRow = { booking: Booking; summary: CaseSummary; step: NextStep; action: Action }

type OverviewProps = Pick<
  ComponentProps<typeof RoleOverview>,
  | 'snapshot'
  | 'cases'
  | 'profile'
  | 'stalled'
  | 'stalledValueRm'
  | 'deskCount'
  | 'due'
  | 'actions'
  | 'loading'
  | 'failed'
  | 'refreshFailed'
  | 'onRetry'
>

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
  rows,
  suggested,
  today,
  factsReady = false,
  onSnooze,
  ...overview
}: OverviewProps & {
  rows: TodayRow[]
  /** Mortar AI's reading or suggestion, told which case Do This Now shows. */
  suggested: (heroBookingId: string | null) => ReactNode
  /** The desks' today, for the Snooze dates. */
  today: string
  /** The offers and bankers have been read, so Mortar AI's line may replace the rule line; until then the rule line stays. */
  factsReady?: boolean
  /** Raises the "Snoozed: <reason>" task due on the chosen day. Rejects when it could not save. */
  onSnooze: (row: TodayRow, reason: string, dueOn: string) => Promise<void>
}) {
  const hero = rows[0]
  const valueRm = rows.reduce((sum, row) => sum + row.booking.priceRm, 0)
  const rest = rows.slice(1).map((row, index) => ({ row, rank: index + 2 }))
  const count = `${rows.length} ${rows.length === 1 ? 'case' : 'cases'} to act on today.`

  return (
    <RoleOverview
      {...overview}
      items={[]}
      detail={
        rows.length > 0
          ? `${count} ${formatRmCompact(valueRm)} is waiting on ${rows.length === 1 ? 'it' : 'them'}.`
          : undefined
      }
      heroAction={hero ? { label: 'Open The Case', to: `/bookings/${hero.booking.id}` } : undefined}
      doNow={
        <DoThisNow
          key={hero?.booking.id ?? 'none'}
          hero={hero}
          total={rows.length}
          today={today}
          factsReady={factsReady}
          onSnooze={onSnooze}
        />
      }
      queue={<NextUp rest={rest} total={rows.length} />}
      suggested={suggested(hero?.booking.id ?? null)}
    />
  )
}

function DoThisNow({
  hero,
  total,
  today,
  factsReady,
  onSnooze
}: {
  hero: TodayRow | undefined
  total: number
  today: string
  factsReady: boolean
  onSnooze: (row: TodayRow, reason: string, dueOn: string) => Promise<void>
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

  return (
    <WidgetCard
      title="Do This Now"
      meta={hero ? `1 of ${total}` : undefined}
      index={0}
      role="region"
      aria-label="Do This Now"
      action={
        hero ? (
          <Popover open={snoozing} onOpenChange={(open) => !snooze.busy && setSnoozing(open)}>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="sm">
                Snooze
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-auto border-0 bg-transparent p-0 shadow-none">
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
        ) : undefined
      }
      className="gap-3"
    >
      {hero ? (
        // The bento card has a fixed height on a large screen: the sentence and the line to say clamp there,
        // and Call and WhatsApp stay on the phone, where the card grows; on a large screen the hero opens the case.
        <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden *:shrink-0">
          <p className="flex flex-wrap items-center gap-2">
            <Chips action={hero.action} first />
          </p>
          <p
            title={hero.action.sentence}
            className="text-[17px] font-medium leading-6 tracking-[-0.01em] [overflow-wrap:anywhere] lg:line-clamp-2 lg:[@media(max-height:799px)]:line-clamp-1"
          >
            {hero.action.sentence}
          </p>
          {say ? (
            <div className="rounded-v2-md bg-v2-surface-muted px-3 py-2 lg:flex lg:items-baseline lg:gap-3 lg:py-1.5">
              <p className="flex shrink-0 items-center justify-between gap-3 text-[12px] font-medium leading-4 text-v2-text-secondary lg:order-last">
                <span className="lg:sr-only">What to say</span>
                {aiSay ? <span className="text-v2-link">Mortar AI wrote this</span> : null}
              </p>
              <q
                title={say}
                className="mt-1 block min-w-0 text-[14px] leading-5 text-v2-text lg:mt-0 lg:flex-1 lg:truncate"
              >
                {say}
              </q>
            </div>
          ) : null}
          {toBuyer || hero.step.learned ? (
            <div className="flex flex-wrap items-center gap-2">
              {toBuyer ? (
                <div className="contents lg:hidden">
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
        <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
          <p className="text-[17px] font-medium">Nothing To Act On Today</p>
          <p className="v2-body text-v2-text-secondary">Every case on your desk has a next step in hand.</p>
        </div>
      )}
    </WidgetCard>
  )
}

function NextUp({ rest, total }: { rest: { row: TodayRow; rank: number }[]; total: number }) {
  // Up to four rows, and only as many as the card holds: the Overview never scrolls, and View All opens the rest.
  const [fit, shown] = useFitRows(Math.min(rest.length, NEXT_UP), 56, 0)
  return (
    <WidgetCard
      id="overview-queue"
      tabIndex={-1}
      title="Next Up"
      meta={rest.length}
      index={3}
      action={<WidgetLink to={ALL_ACTIONS}>View All{total > 0 ? ` ${total}` : ''}</WidgetLink>}
      data-tour="open-tasks"
      className="gap-3 outline-none focus-visible:ring-2 focus-visible:ring-v2-focus [@media(max-height:679px)]:p-3"
    >
      {rest.length === 0 ? (
        <p className="v2-body text-v2-text-secondary">No other case to act on.</p>
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <div ref={fit} className="min-h-0 flex-1 overflow-hidden">
            <ol className="divide-y divide-v2-hairline">
              {rest.slice(0, shown).map(({ row, rank }) => (
                <QueueRow key={row.booking.id} row={row} rank={rank} />
              ))}
            </ol>
          </div>
        </div>
      )}
    </WidgetCard>
  )
}

function QueueRow({ row, rank }: { row: TodayRow; rank: number }) {
  const { booking, action } = row
  return (
    <li>
      <Link
        to={`/bookings/${booking.id}`}
        data-testid={`today-row-${booking.id}`}
        title={action.sentence}
        className={cn(
          'grid min-h-14 grid-cols-[24px_minmax(0,1fr)_auto_16px] items-center gap-3 rounded-v2-sm px-1 py-2 outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus focus-visible:ring-inset',
          'sm:grid-cols-[24px_88px_minmax(0,1fr)_auto_16px]'
        )}
      >
        <span className="text-[13px] font-medium text-v2-text-muted tabular-nums">
          <span aria-hidden="true">{rank}</span>
          <span className="sr-only">
            Rank {rank}, unit {booking.unit}.{' '}
          </span>
        </span>
        <span aria-hidden="true" className="hidden font-v2-mono text-[13px] text-v2-text-secondary sm:block">
          {booking.unit}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-medium leading-5">{booking.buyer.name}</span>
          <span className="block truncate text-[13px] leading-[18px] text-v2-text-secondary">{action.sentence}</span>
        </span>
        <StatusPill tone={WHY_TONE[action.whyKind]} className="hidden sm:inline-flex">
          {action.why}
        </StatusPill>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
      </Link>
    </li>
  )
}
