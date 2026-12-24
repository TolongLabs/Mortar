/**
 * v2 Hero Card, Compact (docs/DESIGN.md, Hero Card): the page's hero image
 * under the hero scrim, the page numeral and a meta line on top, the title
 * bottom left, up to three stats as lower-case labels and one Accent action.
 *
 * Once the card has scrolled out of the content shell, it becomes the Sticky
 * size: a frosted bar pinned 8 px under the shell's top edge with the page
 * thumbnail, title, numeral, `stickyMeta` and the same action.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useResolvedTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/utils'

/** The hero image files in `frontend/public/heroes/`. */
export type HeroImage =
  | 'overview'
  | 'bookings'
  | 'sales-chart'
  | 'case'
  | 'legal'
  | 'forecast'
  | 'what-works'
  | 'team'
  | 'intake'
  | 'add-bookings'
  | 'settings'

export type HeroStat = { value: ReactNode; label: string }

export type HeroAction = { label: string; tour?: string } & ({ to: string } | { onClick: () => void })

const ACTION =
  'inline-flex h-8 shrink-0 items-center justify-center gap-2 rounded-full bg-v2-accent px-3 text-[12px] font-medium leading-4 text-v2-on-accent outline-none transition-[background-color,border-color,color,scale] duration-[var(--motion-fast)] hover:bg-v2-accent-hover focus-visible:ring-2 focus-visible:ring-v2-on-image focus-visible:ring-offset-2 focus-visible:ring-offset-v2-primary motion-safe:active:scale-[0.98]'

export function HeroCard({
  image,
  numeral,
  meta,
  title,
  stats = [],
  action,
  secondaryAction,
  stickyMeta,
  tour,
  className
}: {
  image: HeroImage
  /** Sidebar order, `00` for a page outside the sidebar, which shows no numeral. */
  numeral: string
  meta?: ReactNode
  title: ReactNode
  stats?: HeroStat[]
  action?: HeroAction
  /** A quieter second action beside the Accent one, as a frosted chip. */
  secondaryAction?: { label: string; onClick: () => void; disabled?: boolean; tour?: string }
  /** The sticky bar's quiet line, such as `Aster Heights · 18 Sep 2026`. */
  stickyMeta?: ReactNode
  /** The Guided Tour anchor for the card. */
  tour?: string
  className?: string
}) {
  const resolved = useResolvedTheme()
  const src = `/heroes/${image}${resolved === 'dark' ? '-dark' : ''}.webp`
  const hero = useRef<HTMLElement>(null)
  const stuck = useScrolledPast(hero)
  // The bar is fixed over the content shell, lined up with the card it came from,
  // so it takes no room in the page's own layout or gaps.
  const [span, setSpan] = useState<{ top: number; left: number; width: number } | null>(null)
  useEffect(() => {
    if (!stuck) return
    const place = () => {
      const card = hero.current?.getBoundingClientRect()
      const shell = hero.current?.closest('[data-content-shell]')?.getBoundingClientRect()
      if (card) setSpan({ top: (shell?.top ?? 0) + 8, left: card.left, width: card.width })
    }
    place()
    // The card moves when the window or the sidebar changes size.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    if (hero.current) observer?.observe(hero.current)
    window.addEventListener('resize', place)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [stuck])
  const reduce = useReducedMotion()
  return (
    <>
      {createPortal(
        <AnimatePresence>
          {stuck && span && (
            <motion.div
              data-hero-sticky
              initial={{ opacity: 0, y: reduce ? 0 : -8 }}
              animate={{ opacity: 1, y: 0, transition: { duration: reduce ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] } }}
              exit={{ opacity: 0, transition: { duration: 0.12, ease: [0.4, 0, 1, 1] } }}
              style={span ?? undefined}
              className="fixed z-30 flex h-14 items-center justify-between gap-4 rounded-v2-lg border border-v2-glass-edge bg-v2-glass-float px-5 font-v2-sans shadow-v2-glass backdrop-blur-[12px]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <img src={src} alt="" draggable={false} className="size-7 shrink-0 rounded-v2-xs object-cover" />
                <span className="truncate text-[17px] font-medium leading-6 tracking-[-0.01em] text-v2-text">
                  {title}
                </span>
                {/* `00` is no place in the sidebar: it reads as a missing value, here and on the card. */}
                {numeral !== '00' && (
                  <span aria-hidden="true" className="shrink-0 text-[15px] font-light leading-5 text-v2-text-muted">
                    {numeral}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-4">
                {stickyMeta && <span className="text-[13px] leading-[18px] text-v2-text-muted">{stickyMeta}</span>}
                {action && <HeroActionButton action={action} />}
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
      <section
        ref={hero}
        data-tour={tour}
        aria-label={typeof title === 'string' ? title : undefined}
        className={cn(
          '@container relative h-[200px] shrink-0 overflow-hidden rounded-v2-lg bg-v2-inverse font-v2-sans text-v2-on-image',
          className
        )}
      >
        <img
          src={src}
          alt=""
          draggable={false}
          className="pointer-events-none absolute inset-0 size-full object-cover"
        />
        <div aria-hidden="true" className="v2-hero-scrim absolute inset-0" />
        <div className="absolute inset-x-7 top-6 flex h-5 items-center justify-between gap-6 text-v2-on-image-muted">
          {numeral !== '00' && (
            <span aria-hidden="true" className="text-[15px] font-light leading-5 tabular-nums">
              {numeral}
            </span>
          )}
          {meta && (
            <p className="ml-auto min-w-0 truncate text-[13px] leading-[18px] text-v2-on-image [text-shadow:0_1px_3px_rgb(13_15_23/0.7)]">
              {meta}
            </p>
          )}
        </div>
        <div className="absolute inset-x-7 bottom-7 flex items-end justify-between gap-6">
          <h1 className="min-w-0 truncate text-[clamp(36px,5.4cqw,64px)] leading-[1.125] tracking-[-0.05em]">
            {title}
          </h1>
          {(stats.length > 0 || action || secondaryAction) && (
            <div className="flex shrink-0 items-center gap-3">
              {stats.length > 0 && (
                <dl className="flex items-end gap-6">
                  {stats.slice(0, 3).map((stat) => (
                    <div key={stat.label} className="flex flex-col-reverse">
                      <dt className="text-[12px] leading-4 text-v2-on-image-muted">{stat.label}</dt>
                      <dd className="text-[17px] font-medium leading-6 tracking-[-0.01em] tabular-nums">
                        {stat.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {secondaryAction && (
                <button
                  type="button"
                  data-tour={secondaryAction.tour}
                  onClick={secondaryAction.onClick}
                  disabled={secondaryAction.disabled}
                  className="inline-flex h-8 shrink-0 items-center rounded-full border border-v2-glass-chip-edge bg-v2-glass-chip px-3 text-[12px] font-medium leading-4 text-v2-on-image outline-none backdrop-blur-[20px] transition-[background-color,border-color,color,scale] duration-[var(--motion-fast)] hover:bg-v2-glass-chip-edge focus-visible:ring-2 focus-visible:ring-v2-on-image disabled:cursor-not-allowed disabled:text-v2-on-image-muted motion-safe:active:scale-[0.98]"
                >
                  {secondaryAction.label}
                </button>
              )}
              {action && <HeroActionButton action={action} />}
            </div>
          )}
        </div>
      </section>
    </>
  )
}

/** The arrow marks a move to another page, so only a link carries it; a button that acts in place (copy, open a dialog) has none. */
function HeroActionButton({ action }: { action: HeroAction }) {
  return 'to' in action ? (
    <Link to={action.to} className={ACTION}>
      {action.label}
      <ArrowRight aria-hidden="true" className="size-4" />
    </Link>
  ) : (
    <button type="button" data-tour={action.tour} onClick={action.onClick} className={ACTION}>
      {action.label}
    </button>
  )
}

/** Whether `target` has scrolled out of the top of the content shell. */
function useScrolledPast(target: React.RefObject<HTMLElement | null>) {
  const [past, setPast] = useState(false)
  useEffect(() => {
    const el = target.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const root = el.closest('[data-content-shell]')
    const observer = new IntersectionObserver(
      ([entry]) => setPast(!entry.isIntersecting && entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0)),
      { root, threshold: 0 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [target])
  return past
}
