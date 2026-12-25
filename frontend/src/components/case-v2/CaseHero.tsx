/** The booking's hero: who and which unit, the way back to Bookings, and the case before and after. It shrinks with the shell. */
import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useResolvedTheme } from '@/hooks/useTheme'

const NAV =
  'grid size-7 place-items-center rounded-full text-v2-on-image outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-glass-chip focus-visible:ring-2 focus-visible:ring-v2-on-image'

export function CaseHero({
  id,
  title,
  meta,
  previous,
  next
}: {
  id?: string
  title: string
  meta?: ReactNode
  previous?: string
  next?: string
}) {
  const dark = useResolvedTheme() === 'dark'
  const arrow = (label: string, to: string | undefined, Icon: typeof ChevronLeft) =>
    to ? (
      <Link to={`/bookings/${encodeURIComponent(to)}`} aria-label={label} className={NAV}>
        <Icon aria-hidden="true" className="size-4" />
      </Link>
    ) : (
      <span aria-hidden="true" className="grid size-7 place-items-center text-v2-on-image-muted opacity-50">
        <Icon className="size-4" />
      </span>
    )
  return (
    <section
      aria-label={title}
      className="case-hero relative shrink-0 overflow-hidden rounded-v2-lg bg-v2-inverse font-v2-sans text-v2-on-image"
    >
      <img
        src={`/heroes/case${dark ? '-dark' : ''}.webp`}
        alt=""
        draggable={false}
        className="pointer-events-none absolute inset-0 size-full object-cover"
      />
      <div aria-hidden="true" className="v2-hero-scrim absolute inset-0" />
      <div className="case-hero-row absolute inset-0 px-4 py-3 sm:px-7">
        <nav
          aria-label="Case Pager"
          className="case-hero-nav -ml-2 flex shrink-0 items-center gap-1 text-[13px] leading-[18px]"
        >
          {arrow('Previous Case', previous, ChevronLeft)}
          <Link
            to="/bookings"
            className="rounded-v2-xs px-1 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-v2-on-image"
          >
            Bookings
          </Link>
          {id && (
            <span aria-current="page" className="max-sm:hidden">
              / {id}
            </span>
          )}
          {arrow('Next Case', next, ChevronRight)}
        </nav>
        <h1 title={title} className="case-hero-title min-w-0 truncate leading-[1.15] tracking-[-0.04em] outline-none">
          {title}
        </h1>
        {meta && <p className="case-hero-meta min-w-0 truncate text-[13px] leading-[18px]">{meta}</p>}
      </div>
    </section>
  )
}
