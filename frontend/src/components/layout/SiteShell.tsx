import { useEffect, useRef } from 'react'
import { Link, Outlet } from 'react-router-dom'
import { MortarMark } from '@/components/brand/MortarMark'
import { Button } from '@/components/ui/button'
import { AppFooter } from './AppFooter'

/** Wraps the landing and FAQ with the fixed site bar and a footer in document flow. */
export function SiteShell() {
  const bar = useRef<HTMLElement>(null)

  useEffect(() => {
    const header = bar.current
    if (!header) return

    let frame: number | undefined
    const update = () => {
      frame = undefined
      const progress = Math.min(1, Math.max(0, window.scrollY / (window.innerHeight * 0.6)))
      header.style.setProperty('--bar-p', String(progress))
      header.toggleAttribute('data-glass', progress > 0.5)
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
    <div className="bg-v2-canvas font-v2-sans text-v2-text">
      <header
        ref={bar}
        className="fixed inset-x-2 top-0 z-40 flex h-16 items-center justify-between rounded-b-v2-xl px-4 sm:inset-x-4 sm:px-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 rounded-b-v2-xl border-b border-v2-hairline bg-v2-glass-float opacity-[var(--bar-p,0)] shadow-v2-glass backdrop-blur-[calc(24px*var(--bar-p,0))] motion-reduce:transition-none!"
        />
        <Link
          to="/"
          aria-label="Mortar home"
          className="inline-flex items-center gap-2 text-[17px] leading-[22px] font-bold tracking-[-0.01em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-v2-focus"
        >
          <MortarMark size={24} />
          Mortar
        </Link>
        <nav aria-label="Site">
          <Button asChild variant="secondary" size="sm" className="motion-reduce:transition-none!">
            <Link to="/sign-in">Open Mortar</Link>
          </Button>
        </nav>
      </header>
      <div className="relative flow-root">
        <Outlet />
      </div>
      <footer className="border-t border-v2-hairline bg-v2-canvas">
        <AppFooter />
      </footer>
    </div>
  )
}
