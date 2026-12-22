import { useEffect, useRef, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { TOP_EVENT } from './landingEvents'
import { followScroll, groundAt } from './pageScroll'

const GAP = 12

/** Whether a link or a control of the page lies under this square. */
function coversControl(left: number, top: number, size: number) {
  const controls = document.querySelectorAll('[data-landing] main :is(a, button), [data-footer] a')
  return Array.from(controls).some((control) => {
    const box = control.getBoundingClientRect()
    return box.right > left && box.left < left + size && box.bottom > top && box.top < top + size
  })
}

/** A round glass button for the way back up. The ring around it fills with the page's scroll progress. */
export function ToTop() {
  const button = useRef<HTMLButtonElement>(null)
  const [shown, setShown] = useState(false)

  useEffect(
    () =>
      followScroll(() => {
        const node = button.current
        if (!node) return
        const { scrollY, innerHeight, innerWidth } = window
        const reach = document.documentElement.scrollHeight - innerHeight
        // A zoomed page can stop a fraction of a pixel short of its end.
        const progress = reach - scrollY < 1 ? 1 : Math.max(0, scrollY / reach)
        node.style.setProperty('--l-progress', progress.toFixed(4))

        // On a narrow window the wordmark runs under the button, so the button rides up on top of it.
        const word = document.querySelector('[data-wordmark]')?.getBoundingClientRect()
        const { offsetLeft: left, offsetTop: top, offsetWidth: size } = node
        const meets = word && word.right > left && word.top - GAP < top + size
        const lift = meets ? Math.round(top + size + GAP - word.top) : 0
        node.style.setProperty('--l-lift', `${lift}px`)
        // A phone has no spare edge beside its rows, so there the button steps aside for whatever can be tapped.
        const inTheWay = innerWidth < 900 && coversControl(left, top - lift, size)
        setShown(scrollY > innerHeight && !inTheWay)
        node.dataset.over = groundAt(Math.min(innerWidth - 1, left + size / 2), top + size / 2 - lift)
      }),
    []
  )

  const climb = () => {
    const root = button.current?.closest<HTMLElement>('[data-landing]')
    if (!root) return
    // Lenis takes the trip where it runs. Elsewhere the browser scrolls, and jumps under reduced motion.
    if (root.dispatchEvent(new Event(TOP_EVENT, { cancelable: true }))) {
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true
      window.scrollTo({ top: 0, behavior: still ? 'instant' : 'smooth' })
    }
    // The button leaves on the way, so focus goes to the top of the page with the reader.
    root.focus({ preventScroll: true })
  }

  return (
    <button
      ref={button}
      type="button"
      aria-label="Back to top"
      className="l-top l-glass"
      data-shown={shown || undefined}
      inert={!shown}
      onClick={climb}
    >
      <svg aria-hidden="true" viewBox="0 0 52 52" className="l-ring">
        <circle cx="26" cy="26" r="24.75" />
        <circle cx="26" cy="26" r="24.75" pathLength="1" data-ring />
      </svg>
      <ArrowUp aria-hidden="true" />
    </button>
  )
}
