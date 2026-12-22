import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { all, hold, one, SETTLE, spring, vh } from './feel'

/** The headline splits and flies off in 3D, Before rises from behind it, then With Mortar slides out beside Before. */
export function buildCompare(root: HTMLElement) {
  const section = one(root, '[data-compare]')
  const lines = all(section, '[data-split-line]')
  // GSAP restores a whole transform on refresh, so the pane slides and its face scales.
  const [before, after] = all(section, '[data-pane]')
  const at = (share: number) => () => `top+=${vh(share)} top`

  // The title arrives a little slower than its page.
  gsap.fromTo(
    '[data-split]',
    { y: () => -vh(34), scale: 1.1, autoAlpha: 0 },
    {
      y: 0,
      scale: 1,
      autoAlpha: 1,
      ease: 'sine.out',
      scrollTrigger: { trigger: section, start: 'top 72%', end: 'top 8%', scrub: true, invalidateOnRefresh: true }
    }
  )

  const split = gsap.timeline({
    defaults: { ease: 'none', duration: 1 },
    scrollTrigger: { trigger: section, start: at(6), end: at(100), scrub: true, invalidateOnRefresh: true }
  })
  lines.forEach((line, index) => {
    const side = index ? 1 : -1
    split.fromTo(
      line,
      { x: 0, scale: 1, rotationY: 0, opacity: 1, transformPerspective: 1200 },
      { x: () => side * window.innerWidth * 1.39, scale: 1.5, rotationY: side * -60, opacity: 0 },
      0
    )
  })
  const face = one(before, '[data-pane-face]')
  split.fromTo(face, { scale: 0.7, yPercent: 10, autoAlpha: 0 }, { scale: 1, yPercent: 0, autoAlpha: 1 }, 0)

  // Before stands alone, then the pair opens in one spring. It plays back when the reader scrolls up.
  const pair = gsap.timeline({
    scrollTrigger: { trigger: section, start: at(146), toggleActions: 'play none none reverse' }
  })
  const slide = { duration: 0.95, ease: spring(0.2) }
  gsap.set(after, { autoAlpha: 0 })
  pair.set(after, { autoAlpha: 1 }, 0.01)
  pair.to('[data-pane="before"] [data-pane-in]', { opacity: 0.5, duration: 0.6, ease: 'power2.out' }, 0)
  hold(pair, before, { xPercent: 52 }, { xPercent: 0, ...slide }, 0)
  hold(pair, after, { xPercent: -52, scale: 0.8 }, { xPercent: 0, scale: 1, ...slide }, 0)
  hold(pair, '[data-pane="after"] [data-tick]', { scale: 0 }, { scale: 1, ...SETTLE, stagger: 0.07 }, 0.3)
  // A fast way up outruns that second of play, so the pair is simply closed by the time the headline is back.
  ScrollTrigger.create({ trigger: section, start: at(112), onLeaveBack: () => pair.pause(0) })
}
