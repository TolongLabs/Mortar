import { useEffect, useRef } from 'react'
import { Link, Outlet } from 'react-router-dom'
import { MortarMark } from '@/components/brand/MortarMark'
import { Button } from '@/components/ui/button'
import { AppFooter } from './AppFooter'

/** Wraps the landing and FAQ with the fixed site bar and a footer in document flow. */
export function SiteShell() {
  const bar = useRef<HTMLElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const header = bar.current
    const marker = sentinel.current
    if (!header || !marker) return
    if (!('IntersectionObserver' in window)) {
      header.setAttribute('data-glass', '')
      return
    }

    const observer = new IntersectionObserver(([entry]) => {
      header.toggleAttribute('data-glass', !entry.isIntersecting)
    })
    observer.observe(marker)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="bg-v2-canvas font-v2-sans text-v2-text">
      <header
        ref={bar}
        className="group fixed inset-x-0 top-0 z-40 flex h-16 items-center justify-between px-2 sm:px-4"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 border-b border-v2-glass-edge bg-v2-canvas opacity-0 shadow-v2-glass backdrop-blur-[24px] group-data-[glass]:opacity-100 supports-[backdrop-filter:blur(1px)]:bg-v2-glass-float motion-safe:transition-opacity motion-safe:duration-[var(--motion-base)] motion-safe:ease-v2-out motion-reduce:transition-none!"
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
          <Button asChild variant="secondary" size="sm">
            <Link to="/sign-in">Open Mortar</Link>
          </Button>
        </nav>
      </header>
      <div className="relative flow-root">
        <div
          id="site-sentinel"
          ref={sentinel}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 size-px"
        />
        <Outlet />
      </div>
      <footer className="border-t border-v2-hairline bg-v2-canvas">
        <AppFooter />
      </footer>
    </div>
  )
}
