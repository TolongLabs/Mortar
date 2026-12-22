import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'

/**
 * A damped spring as a GSAP ease. `bounce` runs from 0 (no overshoot) to 1. The curve is scaled so the spring has
 * settled when the tween ends, so a 0.8 s tween feels like a spring that arrives in about 0.46 s.
 */
export function spring(bounce: number) {
  const damping = 1 - bounce
  const decay = 6.5
  const wave = (decay / damping) * Math.sqrt(1 - damping ** 2)
  return (time: number) =>
    time >= 1 ? 1 : 1 - Math.exp(-decay * time) * (Math.cos(wave * time) + (decay / wave) * Math.sin(wave * time))
}

export const SETTLE = { ease: spring(0.29), duration: 0.8 }

/**
 * Where a word starts before it settles into its line. Reveals fade with `opacity` alone: `autoAlpha` would also set
 * `visibility: hidden`, and the Tab key and screen readers would skip everything the reader has not scrolled to.
 */
export const WORD_FROM = { opacity: 0, scale: 0.9, y: 10, filter: 'blur(6px)' }
export const WORD_TO = { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }

/**
 * Adds a tween whose first frame shows at once. GSAP draws the start of a late or staggered `fromTo` only when the
 * timeline reaches it, so without this the target would sit finished until then.
 */
export function hold(
  timeline: gsap.core.Timeline,
  targets: gsap.TweenTarget,
  from: gsap.TweenVars,
  to: gsap.TweenVars,
  at: number
) {
  gsap.set(targets, from)
  return timeline.fromTo(targets, from, { immediateRender: false, ...to }, at)
}

/** Stops drawing elements once the page has covered them, and draws them again on the way back. */
export function restWhenCovered(covered: HTMLElement[], trigger: HTMLElement, start: () => string) {
  const show = (visible: boolean) => covered.forEach((element) => (element.style.visibility = visible ? '' : 'hidden'))
  ScrollTrigger.create({
    trigger,
    start,
    end: 'max',
    onEnter: () => show(false),
    onLeaveBack: () => show(true),
    onKill: () => show(true)
  })
}

export type Splits = { words: (element: Element) => HTMLElement[]; revert: () => void }

/** Splits text into words and puts the text back when the motion ends. */
export function createSplits(): Splits {
  const made: SplitText[] = []
  return {
    words(element) {
      const split = new SplitText(element, { type: 'words', aria: 'none' })
      made.push(split)
      return split.words as HTMLElement[]
    },
    revert: () => made.forEach((split) => split.revert())
  }
}

export const one = <T extends HTMLElement>(root: ParentNode, selector: string) => root.querySelector<T>(selector)!
export const all = <T extends HTMLElement>(root: ParentNode, selector: string) =>
  gsap.utils.toArray<T>(root.querySelectorAll<T>(selector))

/** One percent of the window's height, read again on every refresh. */
export const vh = (share: number) => (window.innerHeight * share) / 100
