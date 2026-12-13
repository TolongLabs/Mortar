import { ArrowUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true

/** A small frosted button, bottom right, that takes the page back to the top once the first screen is behind it. */
export function BackToTop() {
  const [shown, setShown] = useState(false)
  const [lift, setLift] = useState(0)
  const ring = useRef<SVGCircleElement>(null)

  useEffect(() => {
    let frame: number | undefined
    const update = () => {
      frame = undefined
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      setShown(window.scrollY > window.innerHeight * 0.8)
      // Rise above the footer wordmark once it is on screen, so the button never sits on its letters.
      const word = document.querySelector('[data-poster-word]')?.parentElement
      const top = word?.getBoundingClientRect().top ?? Infinity
      setLift(top < window.innerHeight ? Math.round(window.innerHeight - top) + 12 : 0)
      ring.current?.style.setProperty('--progress', (window.scrollY / max).toFixed(4))
    }
    const schedule = () => {
      frame ??= window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (frame !== undefined) window.cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <button
      type="button"
      aria-label="Back To Top"
      aria-hidden={shown ? undefined : true}
      tabIndex={shown ? 0 : -1}
      data-shown={shown || undefined}
      style={lift ? { bottom: lift } : undefined}
      onClick={() => {
        window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' })
        // The button hides at the top, so focus moves to the page itself instead of an invisible control.
        const main = document.querySelector<HTMLElement>('main')
        if (main) {
          if (!main.hasAttribute('tabindex')) main.tabIndex = -1
          main.focus({ preventScroll: true })
        }
      }}
      className="group fixed right-4 bottom-4 z-30 grid size-11 translate-y-3 scale-[0.92] place-items-center rounded-full border border-v2-hairline bg-v2-glass-float text-v2-text opacity-0 shadow-v2-glass backdrop-blur-[40px] backdrop-saturate-[1.7] pointer-events-none hover:bg-v2-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-v2-focus data-[shown]:pointer-events-auto data-[shown]:translate-y-0 data-[shown]:scale-100 data-[shown]:opacity-100 motion-safe:transition-[opacity,translate,scale] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)] sm:right-7 sm:bottom-6 sm:size-12"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 48 48"
        className="pointer-events-none absolute -inset-px size-[calc(100%+2px)] -rotate-90"
      >
        <circle
          ref={ring}
          cx="24"
          cy="24"
          r="22.5"
          pathLength="1"
          className="fill-none stroke-v2-accent opacity-80 [stroke-dasharray:1] [stroke-dashoffset:calc(1-var(--progress,0))] [stroke-linecap:round] [stroke-width:1.5]"
        />
      </svg>
      <ArrowUp aria-hidden="true" className="size-5" strokeWidth={2.4} />
    </button>
  )
}
