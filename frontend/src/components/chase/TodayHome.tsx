/**
 * Today for the desk personas (Sales, Loan and Legal Admin): what to do next,
 * in plain words, with no forecast. The first case is the Do This Now strip:
 * who to reach, how, why it comes first and what to say, with one coral
 * button. The next cases follow as ranked rows, and the rest fold. Snooze
 * moves a case out of the list until the day the person picks.
 *
 * `rows` arrive in `rankQueue` order (the rules rank; Mortar AI only words the
 * line to say, and its mark shows only when that wording was used).
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { callName, type Booking, type CaseSummary, type TellAction } from '@mortar/core'
import { formatRmCompact } from '@/components/case'
import { Button } from '@/components/ui/button'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { CARD, StatusPill, type V2Tone } from '@/components/v2/Card'
import { fetchSay } from '@/lib/api'
import { cn } from '@/lib/utils'
import { SnoozePanel } from './SnoozePanel'

type Action = TellAction
export type TodayRow = { booking: Booking; summary: CaseSummary; action: Action }

/** Rows shown before the fold. */
const NEXT_UP = 4

const WHY_TONE: Record<Action['whyKind'], V2Tone> = {
  offer_expiring: 'danger',
  buyer_doubt: 'danger',
  papers_missing: 'warning',
  bank_silent: 'warning',
  signing_not_set: 'info',
  value: 'neutral',
  other: 'neutral'
}

/** The rules, top to bottom: the first one that fits ranks a case first. */
const ORDER_RULES = [
  'A loan offer is about to end',
  'The buyer is doubting',
  'Papers are missing',
  'The bank has gone quiet',
  'The unit is worth more'
]

const QUIET = 'px-2 text-v2-text-secondary underline underline-offset-4 hover:bg-transparent hover:text-v2-text'

function Chips({ action, first = false }: { action: Action; first?: boolean }) {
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
  firstName,
  rows,
  today,
  loading,
  failed,
  refreshFailed,
  onRetry,
  allActionsTo,
  suggested,
  factsReady = false,
  onSnooze
}: {
  firstName: string
  rows: TodayRow[]
  /** The desks' today, for the Snooze dates. */
  today: string
  loading: boolean
  failed: boolean
  refreshFailed: boolean
  onRetry: () => void
  /** Where the full worklist lives. */
  allActionsTo: string
  /** Mortar AI's reading or suggestion; renders nothing when none waits. */
  suggested?: (heroBookingId: string | null) => ReactNode
  /** The offers and bankers have been read, so Mortar AI's line may replace the rule line; until then the rule line stays. */
  factsReady?: boolean
  /** Raises the "Snoozed: <reason>" task due on the chosen day. Rejects when it could not save. */
  onSnooze: (row: TodayRow, reason: string, dueOn: string) => Promise<void>
}) {
  const [more, setMore] = useState(false)
  const [order, setOrder] = useState(false)
  const [snoozing, setSnoozing] = useState<string | null>(null)
  const snoozeButton = useRef<HTMLButtonElement>(null)
  // Busy and error belong to the case the person snoozed, not to whichever case is on top later.
  const [snoozeState, setSnoozeState] = useState<{ id: string; busy: boolean; error: string | null } | null>(null)
  const hero = rows[0]
  const heroId = hero?.booking.id ?? null
  const valueRm = rows.reduce((sum, row) => sum + row.booking.priceRm, 0)
  const rest = rows.slice(1).map((row, index) => ({ row, rank: index + 2 }))
  const shown = rest.slice(0, NEXT_UP)
  const folded = rest.slice(NEXT_UP)

  // The rule line shows at once; Mortar AI's wording replaces it only when the server says it wrote it.
  const hasLine = !!hero?.action.say
  // An answer belongs to one case, one sentence and one rule line: if any changes, it is stale.
  const sayKey = hero ? `${hero.booking.id}|${hero.action.sentence}|${hero.action.say ?? ''}` : ''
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

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 px-2 pt-2 pb-12 font-v2-sans text-v2-text lg:px-6">
      <div data-tour="today-header" className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4">
        <div>
          <h1 className="text-[32px] font-medium leading-10 tracking-[-0.02em]">Today</h1>
          <p className="text-[15px] leading-6 text-v2-text-secondary">Good morning, {firstName}.</p>
        </div>
        <Button asChild variant="link" size="sm">
          <Link to={allActionsTo}>All Actions</Link>
        </Button>
      </div>

      {failed ? (
        <div role="alert" className={cn(CARD, 'flex flex-col items-start gap-3 p-5')}>
          <p className="text-[15px]">Could not load your bookings. Try again.</p>
          <Button type="button" variant="secondary" onClick={onRetry}>
            Try Again
          </Button>
        </div>
      ) : loading ? (
        <div aria-label="Loading your queue" className="flex flex-col gap-3">
          <Skeleton className="h-24" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : (
        <>
          {refreshFailed ? <RefreshErrorBanner onRetry={onRetry} /> : null}
          {!hero ? (
            <>
              <section aria-label="Do This Now" className={cn(CARD, 'p-5')}>
                <p className="text-[17px] font-medium leading-6">Nothing to act on today.</p>
                <p className="mt-1 text-[14px] text-v2-text-muted">Every case on your desk has a next step in hand.</p>
              </section>
              <div data-tour="overview-suggested" className="empty:hidden">
                {suggested?.(null)}
              </div>
            </>
          ) : (
            <>
              <p className="flex flex-wrap gap-x-5 text-[15px] text-v2-text-secondary">
                <span>
                  <b className="font-semibold text-v2-text tabular-nums">{rows.length}</b>{' '}
                  {rows.length === 1 ? 'case' : 'cases'} to act on today
                </span>
                <span>
                  <b className="font-semibold text-v2-text">{formatRmCompact(valueRm)}</b> is waiting on{' '}
                  {rows.length === 1 ? 'it' : 'them'}
                </span>
              </p>
              <section
                aria-label="Do This Now"
                className={cn(
                  CARD,
                  'relative flex flex-col gap-3 overflow-hidden py-4 pr-5 pl-6',
                  'before:absolute before:inset-y-0 before:left-0 before:w-1.5 before:bg-v2-accent'
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className="mr-1 text-[12px] font-medium uppercase leading-4 tracking-[0.04em] text-v2-text-muted">
                    Do This Now · 1 of {rows.length}
                  </p>
                  <Chips action={hero.action} first />
                </div>
                <h2 className="text-[21px] font-semibold leading-[1.25] tracking-[-0.015em] [overflow-wrap:anywhere]">
                  {hero.action.sentence}
                </h2>
                {say ? (
                  <div className="rounded-v2-md bg-v2-surface-muted px-4 py-3">
                    <p className="flex items-center justify-between gap-3 text-[12px] font-medium leading-4 text-v2-text-secondary">
                      <span>What to say</span>
                      {aiSay ? <span className="text-v2-link">Mortar AI wrote this</span> : null}
                    </p>
                    <q className="mt-1 block text-[15px] leading-6 text-v2-text">{say}</q>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Button asChild variant="accent" size="lg">
                    <Link to={`/bookings/${hero.booking.id}`}>Open The Case</Link>
                  </Button>
                  {/* The buyer's buttons only when the step reaches the buyer: a silent bank is a call to the banker. */}
                  {hero.action.channel && hero.action.kind !== 'bank' ? (
                    <>
                      <Button asChild variant="secondary" size="lg">
                        <a
                          href={`/api/bookings/${encodeURIComponent(hero.booking.id)}/call`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Call {callName(hero.booking.buyer.name)}
                        </a>
                      </Button>
                      <Button asChild variant="secondary" size="lg">
                        <a
                          href={`/api/bookings/${encodeURIComponent(hero.booking.id)}/whatsapp?kind=say`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          WhatsApp {callName(hero.booking.buyer.name)}
                        </a>
                      </Button>
                    </>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="lg"
                    className={QUIET}
                    ref={snoozeButton}
                    aria-expanded={snoozing === hero.booking.id}
                    onClick={() => {
                      setSnoozeState(null)
                      setSnoozing((id) => (id === hero.booking.id ? null : hero.booking.id))
                    }}
                  >
                    Snooze
                  </Button>
                </div>
              </section>

              {snoozing === hero.booking.id ? (
                <SnoozePanel
                  key={hero.booking.id}
                  name={hero.booking.buyer.name}
                  today={today}
                  busy={snoozeState?.id === hero.booking.id && snoozeState.busy}
                  error={snoozeState?.id === hero.booking.id ? snoozeState.error : null}
                  onCancel={() => {
                    setSnoozing(null)
                    snoozeButton.current?.focus()
                  }}
                  onSnooze={(reason, dueOn) => {
                    const id = hero.booking.id
                    const settle = (error: string | null) =>
                      setSnoozeState((state) => (state?.id === id ? { id, busy: false, error } : state))
                    setSnoozeState({ id, busy: true, error: null })
                    onSnooze(hero, reason, dueOn)
                      .then(() => {
                        settle(null)
                        // Close only this case's panel: another case may be on top by now.
                        setSnoozing((open) => (open === id ? null : open))
                      })
                      .catch((e: unknown) =>
                        settle(e instanceof Error ? e.message : 'Could Not Snooze The Case. Try Again.')
                      )
                  }}
                />
              ) : null}

              <div data-tour="overview-suggested" className="empty:hidden">
                {suggested?.(hero.booking.id)}
              </div>

              {shown.length > 0 ? (
                <section aria-labelledby="next-up-heading" className="flex flex-col gap-2">
                  <div className="mt-4 flex items-baseline justify-between px-1">
                    <h2 id="next-up-heading" className="text-[20px] font-medium leading-7 tracking-[-0.01em]">
                      Next Up
                    </h2>
                    <span className="text-[14px] text-v2-text-secondary">In the order Mortar suggests</span>
                  </div>
                  <ol className="flex flex-col gap-2">
                    {shown.map(({ row, rank }) => (
                      <QueueRow key={row.booking.id} row={row} rank={rank} />
                    ))}
                  </ol>
                  {folded.length > 0 ? (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        className="w-fit"
                        aria-expanded={more}
                        aria-controls="more-stalling"
                        onClick={() => setMore((v) => !v)}
                      >
                        {more ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
                        {folded.length} More {folded.length === 1 ? 'Case' : 'Cases'}
                      </Button>
                      {more ? (
                        <ol id="more-stalling" className="flex flex-col gap-2">
                          {folded.map(({ row, rank }) => (
                            <QueueRow key={row.booking.id} row={row} rank={rank} />
                          ))}
                        </ol>
                      ) : null}
                    </>
                  ) : null}
                </section>
              ) : null}

              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="w-fit"
                  aria-expanded={order}
                  aria-controls="order-rules"
                  onClick={() => setOrder((v) => !v)}
                >
                  {order ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
                  How Mortar Chooses The Order
                </Button>
                {order ? (
                  <div id="order-rules" className={cn(CARD, 'p-5 text-[15px]')}>
                    <p>Top to bottom, the first rule that fits wins:</p>
                    <ol className="mt-2 list-decimal pl-5">
                      {ORDER_RULES.map((rule) => (
                        <li key={rule}>{rule}</li>
                      ))}
                    </ol>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

function QueueRow({ row, rank }: { row: TodayRow; rank: number }) {
  const { booking, action } = row
  return (
    <li>
      <Link
        to={`/bookings/${booking.id}`}
        data-testid={`today-row-${booking.id}`}
        className={cn(
          CARD,
          'flex min-h-16 items-start gap-3 px-3 py-3 outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus sm:px-4'
        )}
      >
        <span
          aria-hidden="true"
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-v2-surface-muted text-[13px] font-semibold text-v2-text-secondary"
        >
          {rank}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <b className="font-semibold [overflow-wrap:anywhere]">
            <span className="sr-only">Rank {rank}. </span>
            {action.sentence}
          </b>
          <span className="flex flex-wrap items-center gap-2">
            <Chips action={action} />
            <span className="font-v2-mono text-[13px] text-v2-text-secondary">{booking.unit}</span>
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-v2-text-muted" />
      </Link>
    </li>
  )
}
