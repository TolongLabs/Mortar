import { gsap } from 'gsap'
import { all, hold, one, restWhenCovered, vh, WORD_FROM, WORD_TO, type Splits } from './feel'

/** Every distance here is a share of the window height, measured on a 900 px tall window. */
export function buildHero(root: HTMLElement, splits: Splits) {
  const room = one(root, '[data-room]')
  const scrub = (start: number, end: number) => ({
    trigger: room,
    start: () => `top+=${vh(start)} top`,
    end: () => `top+=${vh(end)} top`,
    scrub: true,
    invalidateOnRefresh: true
  })

  // The text leaves 1.75 px for each px scrolled, on top of a hero that stands still.
  gsap.to('[data-hero-copy]', { y: () => -1.75 * vh(100), ease: 'none', scrollTrigger: scrub(0, 100) })

  // The photo holds for half a window while its blurred copy covers it, then grows past its frame until it fills the
  // window. It grows toward the building, so the facade ends up behind the words.
  gsap.fromTo('[data-hero-blur]', { opacity: 0 }, { opacity: 1, ease: 'power1.out', scrollTrigger: scrub(33, 56) })
  gsap.fromTo(
    '[data-hero-zoom]',
    { scale: 1, transformOrigin: '82% 50%' },
    { scale: 1.4, ease: 'none', scrollTrigger: scrub(50, 100) }
  )

  // Words sharpen one at a time while the line rises to the centre, then the line holds.
  const words = splits.words(one(root, '[data-statement]'))
  hold(
    gsap.timeline({ scrollTrigger: scrub(58, 141) }),
    words,
    WORD_FROM,
    { ...WORD_TO, duration: 3.6, stagger: 1, ease: 'sine.inOut' },
    0
  )

  restWhenCovered(all(root, '.l-hero, .l-statement'), room, () => `top+=${vh(301)} top`)
}
