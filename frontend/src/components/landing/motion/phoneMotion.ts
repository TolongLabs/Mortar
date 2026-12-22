import { gsap } from 'gsap'
import { all, hold, one, SETTLE, type Splits } from './feel'

/** Below 900 px the page only scrolls: nothing is pinned, and each block fades in once as it arrives. */
export function buildPhone(root: HTMLElement, splits: Splits) {
  // The line brightens word by word as it rises to the middle of the screen.
  const statement = one(root, '[data-statement]')
  hold(
    gsap.timeline({ scrollTrigger: { trigger: statement, start: 'top 82%', end: 'center 52%', scrub: true } }),
    splits.words(statement),
    { opacity: 0.3 },
    { opacity: 1, duration: 3, stagger: 1, ease: 'none' },
    0
  )

  all(root, '[data-pane], [data-card], [data-closing-copy], [data-footer-card]').forEach((block) => {
    gsap.from(block, {
      opacity: 0,
      y: 36,
      ...SETTLE,
      clearProps: 'all',
      scrollTrigger: { trigger: block, start: 'top 90%', once: true }
    })
  })
}
