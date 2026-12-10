/**
 * v2 Hero Card, Compact (docs/DESIGN.md, Hero Card): the page's hero image
 * under the hero scrim, the page numeral and a meta line on top, the title
 * bottom left, up to three stats as lower-case labels and one Accent action.
 */

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/utils'

/** The hero image files in `frontend/public/heroes/`. */
export type HeroImage =
  'overview' | 'bookings' | 'sales-chart' | 'case' | 'legal' | 'forecast' | 'team' | 'intake' | 'settings'

export type HeroStat = { value: ReactNode; label: string }

export type HeroAction = { label: string } & ({ to: string } | { onClick: () => void })

const ACTION =
  'inline-flex h-8 shrink-0 items-center justify-center gap-2 rounded-full bg-v2-accent px-3 text-[12px] font-medium leading-4 text-v2-on-accent outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-accent-hover focus-visible:ring-2 focus-visible:ring-v2-on-image focus-visible:ring-offset-2 focus-visible:ring-offset-v2-primary active:scale-[0.98]'

export function HeroCard({
  image,
  numeral,
  meta,
  title,
  stats = [],
  action,
  className
}: {
  image: HeroImage
  /** Sidebar order, `00` for a page outside the sidebar. */
  numeral: string
  meta?: ReactNode
  title: ReactNode
  stats?: HeroStat[]
  action?: HeroAction
  className?: string
}) {
  const { resolved } = useTheme()
  return (
    <section
      aria-label={typeof title === 'string' ? title : undefined}
      className={cn(
        'relative h-[200px] shrink-0 overflow-hidden rounded-v2-lg bg-v2-inverse font-v2-sans text-v2-on-image',
        className
      )}
    >
      <img
        src={`/heroes/${image}${resolved === 'dark' ? '-dark' : ''}.webp`}
        alt=""
        draggable={false}
        className="pointer-events-none absolute inset-0 size-full object-cover"
      />
      <div aria-hidden="true" className="v2-hero-scrim absolute inset-0" />
      <div className="absolute inset-x-7 top-6 flex h-5 items-center justify-between gap-6 text-v2-on-image-muted">
        <span aria-hidden="true" className="text-[15px] font-light leading-5 tabular-nums">
          {numeral}
        </span>
        {meta && <p className="min-w-0 truncate text-[13px] leading-[18px]">{meta}</p>}
      </div>
      <div className="absolute inset-x-7 bottom-7 flex items-end justify-between gap-6">
        <h1 className="min-w-0 truncate text-[64px] leading-[72px] tracking-[-0.05em]">{title}</h1>
        {(stats.length > 0 || action) && (
          <div className="flex shrink-0 items-center gap-3">
            {stats.length > 0 && (
              <dl className="flex items-end gap-6">
                {stats.slice(0, 3).map((stat) => (
                  <div key={stat.label} className="flex flex-col-reverse">
                    <dt className="text-[12px] leading-4 text-v2-on-image-muted">{stat.label}</dt>
                    <dd className="text-[17px] font-medium leading-6 tracking-[-0.01em] tabular-nums">{stat.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {action &&
              ('to' in action ? (
                <Link to={action.to} className={ACTION}>
                  {action.label}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              ) : (
                <button type="button" onClick={action.onClick} className={ACTION}>
                  {action.label}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </button>
              ))}
          </div>
        )}
      </div>
    </section>
  )
}
