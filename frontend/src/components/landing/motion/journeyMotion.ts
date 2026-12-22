import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { all, one, restWhenCovered, SETTLE } from './feel'

/** Rows, chips and bars of one product view arrive as its card lands. */
function fillView(card: HTMLElement, scrollTrigger: ScrollTrigger.Vars) {
  const fill = gsap.timeline({ scrollTrigger })
  const rows = all(card, '[data-fill]')
  const chips = all(card, '[data-pop]')
  const bars = all(card, '[data-bar="x"]')
  const columns = all(card, '[data-bar="y"]')
  if (rows.length) fill.from(rows, { autoAlpha: 0, y: 18, stagger: 0.07, ...SETTLE }, 0)
  if (bars.length) fill.from(bars, { scaleX: 0, duration: 0.42, ease: 'power2.out', stagger: 0.07 }, 0.12)
  if (columns.length) fill.from(columns, { scaleY: 0, duration: 0.9, ease: 'expo.out', stagger: 0.08 }, 0.12)
  if (chips.length) fill.from(chips, { autoAlpha: 0, scale: 0.7, stagger: 0.07, ...SETTLE }, 0.24)
}

/** Five cards stick to the top and the next one slides over the last. */
export function buildJourney(root: HTMLElement) {
  const section = one(root, '[data-journey]')
  const title = one(section, '[data-journey-title]')
  const slots = all(section, '[data-slot]')
  // Sticky slots move while they stick, so their places come from the layout, not from where they are now.
  const top = (index: number) => {
    const before = slots.slice(0, index).reduce((sum, slot) => {
      return sum + slot.offsetHeight + parseFloat(getComputedStyle(slot).marginBottom)
    }, 0)
    return parseFloat(getComputedStyle(section).paddingTop) + title.offsetHeight + before
  }
  const at = (index: number, screen: number) => () => `top+=${Math.round(top(index) - window.innerHeight * screen)} top`

  // The title is the first card of the stack: it stays, shrinks and fades as the first card covers it.
  gsap.fromTo(
    title,
    { scale: 1, opacity: 1 },
    {
      scale: 0.9,
      opacity: 0,
      ease: 'none',
      scrollTrigger: { trigger: section, start: at(0, 0.62), end: at(0, 0.06), scrub: true, invalidateOnRefresh: true }
    }
  )

  slots.forEach((slot, index) => {
    const card = one(slot, '[data-card]')
    const drift = {
      trigger: section,
      start: at(index, 1),
      end: at(index, -1),
      scrub: true,
      invalidateOnRefresh: true
    }
    // The photo moves inside its frame, and the view moves a little slower than the photo.
    gsap.fromTo(
      one(card, '[data-card-photo] img'),
      { yPercent: -5 },
      { yPercent: 5, ease: 'none', scrollTrigger: drift }
    )
    gsap.fromTo(one(card, '[data-view]'), { yPercent: -17 }, { yPercent: 17, ease: 'none', scrollTrigger: drift })
    fillView(card, { trigger: section, start: at(index, 0.5), toggleActions: 'play none none reverse' })

    if (index < slots.length - 1) restWhenCovered([card], section, at(index + 1, -0.004))
  })
}
