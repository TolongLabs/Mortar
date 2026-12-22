import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import Lenis from 'lenis'
import { TOP_EVENT } from '../landingEvents'
import { buildCompare } from './compareMotion'
import { buildEnding } from './endingMotion'
import { createSplits } from './feel'
import { buildHero } from './heroMotion'
import { buildJourney } from './journeyMotion'
import { buildOpening } from './openingMotion'
import { buildPhone } from './phoneMotion'
import { buildPanels, buildReveals } from './revealsMotion'

const expoOut = (time: number) => Math.min(1, 1.001 - 2 ** (-10 * time))
/** Even in the middle and soft at both ends, so a long trip never outruns the eye more than it must. */
const climbEase = (time: number) => time * time * (3 - 2 * time)
const glide = (time: number) => (time < 0.5 ? 8 * time ** 4 : 1 - (-2 * time + 2) ** 4 / 2)

/** Smooths the wheel only. Touch, the keyboard and the browser's own scrolling stay native. */
function startLenis(root: HTMLElement) {
  const lenis = new Lenis({
    duration: 0.8,
    easing: expoOut,
    autoRaf: false,
    anchors: { duration: 1.4, easing: glide }
  })
  lenis.on('scroll', ScrollTrigger.update)
  const tick = (time: number) => lenis.raf(time * 1000)
  gsap.ticker.add(tick)
  gsap.ticker.lagSmoothing(0)
  // Dragging the hairline scrolls the page natively, so any glide still under way has to let go first.
  const letGo = (event: PointerEvent) => {
    if (event.target instanceof Element && event.target.closest('[data-scroll-line]')) lenis.reset()
  }
  root.addEventListener('pointerdown', letGo)
  // The trip to the top takes the same time from anywhere. A wheel or a finger takes over from where the page is.
  let climbing = false
  const climb = (event: Event) => {
    event.preventDefault()
    climbing = true
    lenis.scrollTo(0, { duration: 1.2, easing: climbEase, onComplete: () => (climbing = false) })
  }
  const takeOver = () => {
    if (climbing) lenis.reset()
    climbing = false
  }
  root.addEventListener(TOP_EVENT, climb)
  window.addEventListener('wheel', takeOver, { capture: true, passive: true })
  window.addEventListener('touchstart', takeOver, { capture: true, passive: true })
  return () => {
    root.removeEventListener('pointerdown', letGo)
    root.removeEventListener(TOP_EVENT, climb)
    window.removeEventListener('wheel', takeOver, { capture: true })
    window.removeEventListener('touchstart', takeOver, { capture: true })
    gsap.ticker.remove(tick)
    gsap.ticker.lagSmoothing(500, 33)
    lenis.destroy()
  }
}

/** Whether ScrollTrigger was switched off. Loading it switches it on, and registering it again does not. */
let off = false
let visiting = false

/** Left on, ScrollTrigger runs a frame loop, a timer and its page listeners for as long as the app stays open. */
export function restLandingMotion() {
  // A visit left early may finish loading after a newer one has started.
  if (visiting) return
  ScrollTrigger.disable()
  off = true
}

export function startLandingMotion(root: HTMLElement) {
  gsap.registerPlugin(ScrollTrigger, SplitText)
  if (off) ScrollTrigger.enable()
  off = false
  visiting = true
  const media = gsap.matchMedia(root)
  media.add(
    {
      isDesktop: '(min-width: 900px)',
      isMobile: '(max-width: 899px)',
      reduce: '(prefers-reduced-motion: reduce)'
    },
    (context) => {
      if (context.conditions?.reduce) {
        delete root.dataset.motion
        return
      }
      root.dataset.motion = 'on'
      const splits = createSplits()
      const ends = [buildOpening(root, splits), startLenis(root)]
      if (context.conditions?.isDesktop) {
        buildHero(root, splits)
        buildCompare(root)
        buildJourney(root)
        buildPanels(root)
        ends.push(buildEnding(root, splits))
      } else {
        buildPhone(root, splits)
      }
      buildReveals(root, splits)
      let active = true
      void document.fonts.ready.then(() => active && ScrollTrigger.refresh())
      return () => {
        active = false
        ends.forEach((end) => end?.())
        splits.revert()
      }
    }
  )
  return () => {
    media.revert()
    visiting = false
    restLandingMotion()
  }
}
