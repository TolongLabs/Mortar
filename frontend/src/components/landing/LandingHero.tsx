import { ArrowDown } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { towerCounts } from './tower/towerCells'

export function LandingHero() {
  const { total, signed } = towerCounts()
  return (
    <section
      data-hero
      className="relative m-2 flex h-[calc(100dvh-32px)] max-h-[980px] min-h-[560px] flex-col justify-between overflow-clip rounded-v2-lg bg-v2-shell px-4 pt-24 pb-10 shadow-v2-shell sm:m-4 sm:rounded-v2-xl md:flex-row md:items-end md:px-16 md:pb-18"
    >
      <div data-hero-media aria-hidden="true" className="absolute inset-0" />
      <div data-hero-claim className="relative space-y-6 md:max-w-[64%]">
        <h1 className="text-[clamp(2rem,0.9rem+5.6vw,6rem)] leading-[1.02] tracking-[-0.05em] text-balance">
          Booked Is Not Sold.
          <br />
          <span className="relative">
            <span data-hero-sweep>Signed Is.</span>
            <span data-hero-sweep-ink aria-hidden="true" className="absolute inset-0">
              Signed Is.
            </span>
          </span>
        </h1>
        <p className="v2-lead text-v2-text-secondary">Mortar names the blocker on every stuck booking.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="lg" variant="primary">
            <Link to="/sign-in">Open Mortar</Link>
          </Button>
          <Button asChild variant="ghost">
            <a href="#story">
              See How It Works
              <ArrowDown aria-hidden="true" />
            </a>
          </Button>
        </div>
      </div>
      <div className="relative flex flex-wrap gap-3 md:flex-col">
        {[
          ['Units Booked', total],
          ['SPA Signed', signed]
        ].map(([label, count]) => (
          <div
            key={label}
            data-hero-chip
            className="grid rounded-v2-lg bg-v2-glass-float p-4 text-xs font-medium shadow-v2-glass"
          >
            <span className="text-[30px] leading-[34px] tabular-nums">{count}</span>
            {label}
          </div>
        ))}
        <span className="sr-only">Illustrative figures for an example tower.</span>
      </div>
    </section>
  )
}
