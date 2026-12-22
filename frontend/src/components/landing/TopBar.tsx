import { useEffect, useRef } from 'react'
import { MortarMark } from '@/components/brand/MortarMark'
import { Roll, SignIn } from './Action'
import { followScroll, groundAt } from './pageScroll'

const LINKS = [
  ['How It Works', '#how-it-works'],
  ['Mortar AI', '#mortar-ai'],
  ['The Team', '#the-team'],
  ['FAQ', '#faq']
] as const

/** How far the page scrolls while the pill turns from white to glass. */
const HAND_OFF = 500
const EARLY = 14

/**
 * The floating pill and its Sign In. The pill is white over the opening photo and turns to glass as the first page
 * slides over it. Both leave when the closing section brings its own Sign In.
 */
export function TopBar() {
  const bar = useRef<HTMLElement>(null)
  const pill = useRef<HTMLDivElement>(null)
  const glass = useRef<HTMLSpanElement>(null)
  const white = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return
    const watch = (selector: string, rootMargin: string, change: (entry: IntersectionObserverEntry) => void) => {
      const observer = new IntersectionObserver(([entry]) => change(entry), { rootMargin })
      const target = document.querySelector(selector)
      if (target) observer.observe(target)
      return observer
    }
    // The margin starts the exit before the closing Sign In comes into view. The closing one waits for it (landing.css).
    const closing = watch('[data-close-sign-in]', '0px 0px 45% 0px', ({ isIntersecting, boundingClientRect }) =>
      bar.current?.toggleAttribute('data-away', isIntersecting || boundingClientRect.bottom < 0)
    )
    // A thin strip of the window at the height of the bar.
    const coral = watch('[data-team]', '-7% 0px -92% 0px', ({ isIntersecting }) =>
      bar.current?.toggleAttribute('data-on-coral', isIntersecting)
    )
    return () => {
      closing.disconnect()
      coral.disconnect()
    }
  }, [])

  useEffect(
    () =>
      followScroll(() => {
        const page = document.querySelector('[data-compare]')
        if (!page || !pill.current || !glass.current || !white.current) return
        const slid = (window.innerHeight - page.getBoundingClientRect().top) / HAND_OFF
        const share = Math.min(1, Math.max(0, slid))
        // Eased at both ends, so the change has no visible start or stop.
        const eased = share * share * (3 - 2 * share)
        white.current.style.opacity = (1 - eased).toFixed(3)
        // The glass settles in behind the white first, so the page never shows through both at once.
        glass.current.style.opacity = Math.min(1, share * 6).toFixed(3)
        pill.current.toggleAttribute('data-glass', eased > 0.2)
        const { offsetWidth: wide, offsetHeight: tall } = pill.current
        const { offsetLeft: left, offsetTop: top } = bar.current!
        // Read just outside the pill, so its tint has turned before an edge slides under it.
        const under = [top - EARLY, top + tall + EARLY].flatMap((y) =>
          [0.06, 0.94].map((at) => groundAt(left + wide * at, Math.max(0, y)))
        )
        pill.current.dataset.over = under.find((ground) => ground !== 'light') ?? 'light'
      }),
    []
  )

  return (
    <header ref={bar} className="l-bar">
      <div ref={pill} className="l-pill">
        <span ref={glass} aria-hidden="true" className="l-pill-back l-glass" />
        <span ref={white} aria-hidden="true" className="l-pill-back l-pill-white" />
        <a href="#top" aria-label="Mortar, Back To Top" className="l-brand">
          <span aria-hidden="true">
            <MortarMark />
          </span>
          Mortar
        </a>
        <nav aria-label="Page" className="l-links">
          {LINKS.map(([label, href]) => (
            <a key={href} href={href}>
              <Roll>{label}</Roll>
            </a>
          ))}
        </nav>
      </div>
      <SignIn />
    </header>
  )
}
