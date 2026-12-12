import { ArrowDown } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { heroImages } from './landingImages'
import { towerCounts } from './tower/towerCells'
import { useResolvedTheme } from '@/hooks/useTheme'

// Two halves that fly apart on scroll; words are spans spaced by margin, so no split pass can drop a space.
const STATEMENT = ['Most bookings stall between the bank', 'and the SPA.']

export function LandingHero() {
  const theme = useResolvedTheme()
  const images = heroImages(theme)
  const { total, signed } = towerCounts()
  return (
    <section data-hero-room className="relative">
      <div
        data-hero
        className="relative flex h-screen min-h-[460px] flex-col justify-between overflow-clip px-[max(clamp(20px,4vw,48px),calc((100%_-_1240px)/2))] pt-28 pb-10 supports-[height:100svh]:h-svh md:pb-18"
      >
        <div data-hero-media-wrap className="pointer-events-none absolute inset-0 overflow-clip bg-v2-shell">
          <picture data-hero-media className="absolute inset-0">
            <source
              media="(min-width: 768px)"
              type="image/avif"
              width={2560}
              height={1280}
              sizes="100vw"
              srcSet={images.wideAvif}
            />
            <source
              media="(min-width: 768px)"
              type="image/webp"
              width={2560}
              height={1280}
              sizes="100vw"
              srcSet={images.wideWebp}
            />
            <source
              media="(max-width: 767px)"
              type="image/avif"
              width={1080}
              height={1620}
              sizes="100vw"
              srcSet={images.tallAvif}
            />
            <source
              media="(max-width: 767px)"
              type="image/webp"
              width={1080}
              height={1620}
              sizes="100vw"
              srcSet={images.tallWebp}
            />
            <img
              src={images.fallback}
              width={828}
              height={1240}
              fetchPriority="high"
              alt=""
              className="size-full object-cover md:object-right"
            />
          </picture>
          <div
            data-hero-overlay
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-v2-card-ink opacity-0 backdrop-blur-[10px]"
          />
        </div>
        <div
          data-hero-claim
          className="relative space-y-6 dark:text-v2-on-image md:absolute md:bottom-18 md:left-[max(clamp(20px,4vw,48px),calc((100%_-_1240px)/2))]"
        >
          <h1 data-split="words" className="text-[clamp(2rem,0.6rem+5.2vw,6rem)] leading-[1.02] tracking-[-0.05em]">
            <span className="sm:whitespace-nowrap">Booked Is Not Sold.</span>
            <br />
            <span className="whitespace-nowrap">Signed Is.</span>
          </h1>
          <p
            data-hero-lead
            data-split="lines"
            className="v2-lead max-w-xl text-v2-text-secondary dark:text-v2-on-image"
          >
            Mortar names the blocker on every stuck booking.
          </p>
          <div data-hero-actions className="flex flex-wrap items-center gap-2">
            <span data-hero-item>
              <Button asChild size="lg" variant="primary">
                <Link to="/sign-in">Open Mortar</Link>
              </Button>
            </span>
            <span data-hero-item>
              <Button asChild variant="ghost">
                <a href="#story">
                  See How It Works
                  <ArrowDown aria-hidden="true" />
                </a>
              </Button>
            </span>
          </div>
        </div>
        <div data-hero-chips className="relative flex flex-wrap gap-3 sm:ml-auto sm:flex-col">
          {[
            ['Units Booked', total],
            ['SPA Signed', signed]
          ].map(([label, count]) => (
            <div
              key={label}
              data-hero-chip
              className="grid rounded-v2-lg bg-v2-glass-float p-4 text-xs font-medium shadow-v2-glass backdrop-blur-[24px]"
            >
              <span className="text-[30px] leading-[34px] tabular-nums">{count}</span>
              {label}
            </div>
          ))}
          <span className="sr-only">Illustrative figures for an example tower.</span>
        </div>
        <p
          data-hero-statement
          className="absolute inset-0 flex flex-col items-center justify-center gap-y-1 px-6 text-center text-[clamp(1.75rem,1rem+3.5vw,4rem)] leading-[1.08] tracking-[-0.04em] text-v2-on-image"
        >
          <span className="sr-only">{STATEMENT.join(' ')}</span>
          {STATEMENT.map((half, index) => (
            <span
              key={index}
              aria-hidden="true"
              data-statement-half={index ? 'right' : 'left'}
              className="inline-block"
            >
              {half.split(' ').map((word, at) => (
                <span key={at} data-statement-word className="mr-[0.26em] inline-block last:mr-0">
                  {word}
                </span>
              ))}
            </span>
          ))}
        </p>
      </div>
    </section>
  )
}
