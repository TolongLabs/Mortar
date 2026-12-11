import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { ballInCourt, type CaseSummary } from '@mortar/core'
import type { Persona } from '@/lib/persona'
import { Button } from '@/components/ui/button'
import { SMALL_GHOST } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

const closed = (summary: CaseSummary) => ['disbursed', 'cancelled', 'lapsed'].includes(summary.stage)
const live = (summary: CaseSummary) => !closed(summary) && summary.stage !== 'spa_signed' && summary.bookingAgeDays < 30

/** The Bookings ledger's default order, within its active or closed view and desk filter. */
export function caseNeighbors(cases: CaseSummary[], current: CaseSummary, persona: Persona) {
  const holder = persona === 'loan-admin' ? 'bank' : persona === 'legal-admin' ? 'solicitor' : null
  const useDeskFilter = holder && !closed(current) && ballInCourt(current).holder === holder
  const ordered = cases
    .filter((entry) => closed(entry) === closed(current) && (!useDeskFilter || ballInCourt(entry).holder === holder))
    .sort(
      (a, b) =>
        Number(b.stallReasons.length > 0) - Number(a.stallReasons.length > 0) ||
        Number(live(b)) - Number(live(a)) ||
        b.daysSinceEvidence - a.daysSinceEvidence ||
        a.bookingId.localeCompare(b.bookingId)
    )
  const index = ordered.findIndex((entry) => entry.bookingId === current.bookingId)
  return { previous: ordered[index - 1]?.bookingId, next: ordered[index + 1]?.bookingId }
}

export function CasePager({ id, previous, next }: { id: string; previous?: string; next?: string }) {
  const anchorRef = useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = useState(false)
  const [hasFocus, setHasFocus] = useState(false)
  const [cannotScroll, setCannotScroll] = useState(false)
  const visible = scrolled || hasFocus || cannotScroll

  useEffect(() => {
    const page = anchorRef.current?.parentElement
    if (!page) return

    let scrollContainer: HTMLElement | null = page
    while (scrollContainer && !['auto', 'scroll'].includes(getComputedStyle(scrollContainer).overflowY)) {
      scrollContainer = scrollContainer.parentElement
    }

    const scrollTarget = scrollContainer ?? window
    const scrollElement = scrollContainer ?? document.scrollingElement ?? document.documentElement
    const update = () => {
      setScrolled(scrollElement.scrollTop > 24)
      setCannotScroll(scrollElement.scrollHeight <= scrollElement.clientHeight)
    }

    update()
    scrollTarget.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    resizeObserver?.observe(scrollElement)
    if (page !== scrollElement) resizeObserver?.observe(page)
    return () => {
      scrollTarget.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      resizeObserver?.disconnect()
    }
  }, [])

  const controls = [
    { label: 'Previous Case', id: previous, icon: ChevronLeft },
    { label: 'Next Case', id: next, icon: ChevronRight }
  ]
  const arrow = ({ label, id, icon: Icon }: (typeof controls)[number]) =>
    id ? (
      <Link className={cn(SMALL_GHOST, 'size-8 px-0')} to={`/bookings/${encodeURIComponent(id)}`} aria-label={label}>
        <Icon aria-hidden="true" className="size-4" />
      </Link>
    ) : (
      <Button type="button" disabled variant="ghost" size="icon-sm" aria-label={label}>
        <Icon aria-hidden="true" className="size-4" />
      </Button>
    )

  return (
    <div ref={anchorRef} className="pointer-events-none sticky bottom-4 z-20 mt-auto flex justify-center py-2">
      <nav
        aria-label="Case Pager"
        aria-hidden={visible ? undefined : true}
        inert={!visible}
        onFocus={() => setHasFocus(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setHasFocus(false)
        }}
        className={cn(
          'inline-flex h-10 max-w-full items-center gap-1.5 rounded-full border border-v2-glass-edge bg-v2-glass-float px-2 text-[13px] text-v2-text shadow-v2-overlay backdrop-blur-md',
          'motion-safe:transition-[opacity,transform,translate] motion-safe:duration-[var(--motion-base)] motion-safe:ease-[var(--ease-out)] motion-reduce:transition-none! motion-reduce:translate-y-0',
          visible
            ? 'pointer-events-auto opacity-100 motion-safe:translate-y-0'
            : 'pointer-events-none opacity-0 motion-safe:translate-y-2'
        )}
      >
        {arrow(controls[0]!)}
        <Link
          to="/bookings"
          className="flex items-center gap-2 rounded-full text-v2-text-secondary outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
        >
          <span aria-hidden="true" className="size-5 rounded-v2-xs bg-v2-data-coral" /> Bookings
        </Link>
        <span aria-hidden="true" className="text-v2-text-muted">
          /
        </span>
        <span aria-current="page" className="font-medium">
          {id}
        </span>
        {arrow(controls[1]!)}
      </nav>
    </div>
  )
}
