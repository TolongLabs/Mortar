import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AlertCircle, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { AvatarPhoto } from '@/components/people/StaffIdentity'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { SelectionIsland, islandActionClassName, useRowSelection } from '@/components/ui/RowSelection'
import { HeroCard, type HeroStat } from '@/components/v2/HeroCard'
import { CARD, KpiStrip, StatusPill, WidgetCard, type KpiCell } from '@/components/v2/Card'
import type { QueueItem } from './queue'
import { useFitRows } from './useFitRows'
import { usePageNumeral } from '@/lib/persona'

export const ALL_ACTIONS = '/chase?view=all'

export function WidgetLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Button asChild variant="ghost" size="sm" className="shrink-0 gap-1 [&_svg]:size-3.5">
      <Link to={to} data-tour={to === ALL_ACTIONS ? 'overview-view-all' : undefined}>
        {/* A narrow card keeps only the chevron; the words stay for screen readers. */}
        <span className="@max-[240px]/head:sr-only">{children}</span>
        <ChevronRight size={14} aria-hidden="true" />
      </Link>
    </Button>
  )
}

/** The Overview hero of every role: the greeting, up to three figures and the page's one Accent action. */
export function OverviewHero({
  meta,
  stats,
  action,
  loading,
  failed,
  className
}: {
  meta: string
  stats: HeroStat[]
  action: { label: string; to: string }
  loading: boolean
  failed: boolean
  className?: string
}) {
  const numeral = usePageNumeral('/chase')
  return (
    <div data-tour="today-header" className="shrink-0">
      <HeroCard
        image="overview"
        numeral={numeral}
        title="Overview"
        meta={loading ? 'Getting your queue ready.' : meta}
        stats={loading || failed ? [] : stats}
        className={cn(
          'max-sm:[&_dl]:hidden max-sm:[&_h1]:text-[42px] lg:[@media(max-height:859px)]:h-[136px] lg:[@media(max-height:679px)]:h-[116px] lg:[@media(max-height:679px)]:[&>div:nth-of-type(2)]:top-4 lg:[@media(max-height:859px)]:[&_h1]:text-[clamp(32px,4.4cqw,48px)] lg:[@media(max-height:679px)]:[&>div:last-of-type]:bottom-5',
          className
        )}
        action={loading || failed ? undefined : action}
      />
    </div>
  )
}

/** The Manager's Overview: a figures strip, three charts, then Decisions For You and Suggested. */
export function Overview({
  meta,
  stats,
  cells,
  widgets,
  queue,
  suggested,
  loading,
  failed,
  refreshFailed,
  empty,
  onRetry
}: {
  meta: string
  stats: HeroStat[]
  cells: KpiCell[]
  widgets: ReactNode
  queue: ReactNode
  suggested: ReactNode
  loading: boolean
  failed: boolean
  refreshFailed: boolean
  empty: boolean
  onRetry: () => void
}) {
  const titles = ['30-Day SPA Rate', 'Team Load', 'Legal Panel Load']
  return (
    <div className="flex min-w-0 flex-col gap-4 p-2 lg:h-full lg:gap-8 lg:overflow-hidden lg:[@media(max-height:859px)]:gap-3">
      <OverviewHero
        meta={meta}
        stats={stats}
        loading={loading}
        failed={failed}
        action={empty ? { label: 'Open Bookings', to: '/bookings' } : { label: 'Open My Queue', to: ALL_ACTIONS }}
      />
      <div
        aria-busy={loading}
        className="grid min-h-0 flex-1 grid-cols-1 gap-4 px-2 pb-4 lg:grid-rows-[auto_minmax(0,1fr)_minmax(0,1fr)] lg:px-6 lg:pb-10 lg:[@media(max-height:859px)]:pb-4 lg:[@media(max-height:859px)]:gap-3 lg:[@media(max-height:679px)]:pb-2"
      >
        {loading ? (
          <div aria-label="Loading figures" className={cn(CARD, 'grid grid-cols-4 divide-x divide-v2-hairline')}>
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="space-y-3 p-6">
                <Placeholder className="h-3 w-2/3" />
                <Placeholder className="h-7 w-4/5" />
              </div>
            ))}
          </div>
        ) : (
          <section aria-label="Overview figures">
            <KpiStrip
              cells={failed ? cells.map(({ label }) => ({ label, value: '·' })) : cells}
              className="max-sm:flex-wrap max-sm:[&>div]:basis-1/2 max-lg:[&>div]:p-3 [@media(max-height:859px)]:[&>div]:py-4 lg:[@media(max-height:859px)]:[&>div]:gap-1 lg:[@media(max-height:859px)]:[&>div]:py-2.5 max-xl:[&>div]:px-4 [&_dd]:text-[clamp(24px,2.3vw,30px)] [&_dd]:leading-[1.2]"
            />
          </section>
        )}
        <div
          className={cn(
            'grid min-h-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:[@media(max-height:859px)]:gap-3',
            '[@media(max-height:849px)]:[&>section]:p-4 [@media(max-height:679px)]:[&>section]:p-3',
            'lg:grid-cols-3'
          )}
        >
          {loading || failed
            ? titles.map((title, i) => (
                <WidgetCard key={title} title={title} index={i} className={i === 0 ? 'bg-v2-tint-lavender' : undefined}>
                  {loading ? (
                    <WidgetPlaceholder />
                  ) : (
                    <LoadFailure detail={`${title} did not arrive.`} onRetry={onRetry} />
                  )}
                </WidgetCard>
              ))
            : widgets}
        </div>
        <div className="grid min-h-0 grid-cols-1 gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:max-xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:[@media(max-height:859px)]:gap-3">
          {loading || failed ? (
            <WidgetCard
              title="Decisions For You"
              id="overview-queue"
              tabIndex={-1}
              data-tour="open-tasks"
              className="outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
            >
              {loading ? (
                <div className="space-y-4" data-tour="today-card">
                  <Placeholder className="h-8 w-11/12" />
                  <Placeholder className="h-8 w-11/12" />
                </div>
              ) : (
                <LoadFailure
                  title="Could Not Load Decisions For You"
                  detail="Your queue did not arrive."
                  onRetry={onRetry}
                />
              )}
            </WidgetCard>
          ) : (
            queue
          )}
          <WidgetCard
            title="Suggested"
            index={4}
            className="gap-3 lg:[@media(max-height:679px)]:p-3 lg:[@media(max-height:759px)]:[&>header]:sr-only lg:max-xl:[&>div>div]:gap-2 lg:max-xl:[&>div>div]:p-3 lg:[@media(max-height:859px)]:[&>div>div]:gap-2 lg:[@media(max-height:859px)]:[&>div>div]:p-3"
          >
            {loading ? (
              <div className="rounded-v2-md bg-v2-tint-lavender p-4">
                <WidgetPlaceholder />
              </div>
            ) : (
              suggested
            )}
          </WidgetCard>
        </div>
      </div>
      <OverviewErrorToast show={refreshFailed} message="Could Not Refresh Your Bookings." onRetry={onRetry} />
    </div>
  )
}

export function Placeholder({ className }: { className: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      aria-hidden="true"
      className={cn('rounded-v2-xs bg-v2-hover', className)}
      animate={reduce ? undefined : { opacity: [1, 0.55, 1] }}
      transition={{ duration: 1.2, repeat: Infinity }}
    />
  )
}

export function WidgetPlaceholder() {
  return (
    <div className="space-y-4">
      <Placeholder className="h-3 w-full" />
      <Placeholder className="h-3 w-2/3" />
      <Placeholder className="h-3 w-4/5" />
    </div>
  )
}

export function LoadFailure({ title, detail, onRetry }: { title?: string; detail: string; onRetry: () => void }) {
  return (
    <div
      className={cn(
        'flex flex-col items-start gap-2 text-[13px] text-v2-text-secondary',
        title && 'h-full items-center justify-center text-center'
      )}
    >
      <StatusPill tone="danger">Could Not Load</StatusPill>
      {title && <p className="text-[17px] font-medium text-v2-text">{title}</p>}
      <p>{detail}</p>
      <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
        Try Again
      </Button>
    </div>
  )
}

export function OverviewErrorToast({
  show,
  message,
  onRetry
}: {
  show: boolean
  message: string
  onRetry?: () => void
}) {
  const reduce = useReducedMotion()
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          role="alert"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0.12 : 0.2 }}
          className="absolute bottom-3 left-1/2 z-10 flex w-max max-w-[95%] -translate-x-1/2 items-center gap-3 rounded-full bg-v2-primary px-4 py-2 text-sm text-v2-on-primary shadow-v2-card"
        >
          <AlertCircle size={17} aria-hidden="true" />
          {message}
          {onRetry && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRetry}
              className="-mr-2 bg-v2-on-primary/15 text-v2-on-primary hover:bg-v2-on-primary/25 focus-visible:outline-v2-on-primary"
            >
              Try Again
            </Button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function usePreviewSize() {
  const query = '(max-height: 759px) and (min-width: 1024px)'
  const [short, setShort] = useState(() => window.matchMedia?.(query).matches ?? false)
  useEffect(() => {
    const media = window.matchMedia?.(query)
    if (!media?.addEventListener) return
    const change = () => setShort(media.matches)
    media.addEventListener('change', change)
    change()
    return () => media.removeEventListener('change', change)
  }, [])
  return short ? 1 : 2
}

export function OverviewQueue({
  items,
  onInspect,
  onFollowUp,
  busy = false
}: {
  items: QueueItem[]
  onInspect: (bookingId: string) => void
  onFollowUp: (ids: string[]) => Promise<string[]>
  busy?: boolean
}) {
  const reduce = useReducedMotion()
  // At most two rows (one on a short window), and only as many as the card's height holds.
  const [fit, shown] = useFitRows(Math.min(items.length, usePreviewSize()), 56, 0)
  const visible = items.slice(0, shown)
  const { selectedIds, toggle, toggleAll, clear } = useRowSelection()
  const selected = visible.filter((item) => selectedIds.includes(item.id))
  const only = selected.length === 1 ? selected[0] : undefined
  const followUp = async () => {
    const sent = await onFollowUp(selected.map((item) => item.id))
    if (!sent.length) return
    toggleAll(sent, false)
    if (sent.length === selected.length) document.getElementById('overview-queue')?.focus()
  }
  return (
    <WidgetCard
      id="overview-queue"
      tabIndex={-1}
      title="Decisions For You"
      meta={items.length}
      index={3}
      action={<WidgetLink to={ALL_ACTIONS}>View All{items.length > 0 ? ` ${items.length}` : ''}</WidgetLink>}
      data-tour="open-tasks"
      className="gap-3 outline-none focus-visible:ring-2 focus-visible:ring-v2-focus [@media(max-height:679px)]:p-3"
    >
      {visible.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
          <div
            aria-hidden="true"
            className="mb-1 h-16 w-32 rounded-v2-md bg-v2-surface-muted [background-image:repeating-linear-gradient(118deg,transparent_0_13px,var(--v2-hairline)_14px_15px)]"
          />
          <p className="text-[17px] font-medium">No Decisions Waiting</p>
          <p className="v2-body text-v2-text-secondary">You’re all caught up.</p>
        </div>
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <div ref={fit} className="min-h-0 flex-1 overflow-hidden">
            <ul>
              {visible.map((item, index) => {
                const active = selectedIds.includes(item.id)
                return (
                  <motion.li
                    key={item.id}
                    data-tour={index === 0 ? 'today-card' : undefined}
                    data-state={active ? 'selected' : 'unselected'}
                    initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: reduce ? 0.12 : 0.2, delay: reduce ? 0 : index * 0.04 }}
                    className={cn(
                      'flex min-w-0 items-center gap-3 border-b border-v2-hairline hover:bg-v2-hover',
                      active && 'bg-v2-tint-lavender hover:bg-v2-tint-lavender'
                    )}
                  >
                    {item.owner && (
                      <Checkbox
                        data-tour={index === 0 ? 'today-actions' : undefined}
                        aria-label={`Select ${item.booking.unit} · ${item.booking.buyer.name}`}
                        checked={active}
                        disabled={busy}
                        onCheckedChange={() => toggle(item.id)}
                      />
                    )}
                    <button
                      type="button"
                      data-tour={index === 0 ? 'today-quick-view' : undefined}
                      aria-label={`Quick View ${item.booking.unit} · ${item.booking.buyer.name}. ${item.blocker}. ${item.status}.${item.owner ? ` ${item.owner.name}.` : ''}`}
                      onClick={() => onInspect(item.booking.id)}
                      className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)_auto] items-center gap-2 rounded-v2-xs py-3 text-left text-[13px] leading-[18px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus xl:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)_minmax(6.5rem,1.3fr)]"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-v2-mono font-medium">{item.booking.unit}</span>
                        <span className="block truncate text-v2-text-secondary">{item.booking.buyer.name}</span>
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate">{item.blocker}</span>
                        <span className="min-w-0">
                          <StatusPill tone={item.tone} className="mt-0.5 h-5 max-w-full overflow-hidden text-[11px]">
                            {item.status}
                          </StatusPill>
                        </span>
                      </span>
                      {item.owner && (
                        <span className="flex items-center gap-2">
                          <AvatarPhoto profile={item.owner} size={24} />
                          <span className="sr-only xl:not-sr-only">{item.owner.name}</span>
                        </span>
                      )}
                    </button>
                  </motion.li>
                )
              })}
            </ul>
          </div>
        </div>
      )}
      <SelectionIsland count={selected.length} label="Selected cases actions" disabled={busy} onClear={clear}>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={islandActionClassName}
          disabled={busy}
          onClick={() => void followUp()}
        >
          {busy ? 'Sending…' : 'Request Follow-Up'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={islandActionClassName}
          disabled={!only || busy}
          onClick={() => only && onInspect(only.booking.id)}
        >
          Open Case
        </Button>
      </SelectionIsland>
    </WidgetCard>
  )
}
