import { useEffect, useRef } from 'react'
import { Link, Outlet } from 'react-router-dom'
import { MortarMark } from '@/components/brand/MortarMark'
import { Button } from '@/components/ui/button'
import { AppFooter } from './AppFooter'
import { BackToTop } from './BackToTop'

/** Wraps the landing and FAQ with the fixed site bar and a footer in document flow. */
export function SiteShell() {
  const bar = useRef<HTMLElement>(null)

  useEffect(() => {
    const header = bar.current
    if (!header) return

    // Turn's bar: transparent at the top, frosted once anything scrolls under it.
    let frame: number | undefined
    const update = () => {
      frame = undefined
      header.toggleAttribute('data-glass', window.scrollY > 24)
    }
    const schedule = () => {
      frame ??= window.requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      window.removeEventListener('scroll', schedule)
      if (frame !== undefined) window.cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <div className="bg-v2-canvas font-v2-sans text-v2-text">
      <header ref={bar} className="group fixed inset-x-0 top-0 z-40 h-[76px]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 border-b border-v2-hairline bg-v2-canvas/86 opacity-0 shadow-v2-glass backdrop-blur-[40px] backdrop-saturate-[1.7] group-data-[glass]:opacity-100 motion-safe:transition-opacity motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]"
        />
        <div className="mx-auto flex h-full w-[min(100%_-_2*clamp(20px,4vw,48px),1240px)] items-center justify-between">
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
        </div>
      </header>
      <div className="relative flow-root">
        <Outlet />
      </div>
      <footer className="border-t border-v2-hairline bg-v2-canvas">
        <AppFooter />
      </footer>
      <BackToTop />
    </div>
  )
}
