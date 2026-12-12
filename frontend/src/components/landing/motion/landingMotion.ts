import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import Lenis from 'lenis'
import { buildHero } from './heroMotion'
import { buildReveals } from './revealsMotion'
import { createSplits } from './splits'
import { buildStory } from './storyMotion'

const expoOut = (t: number) => Math.min(1, 1.001 - 2 ** (-10 * t))

export function startLandingMotion(root: HTMLElement) {
  gsap.registerPlugin(ScrollTrigger, SplitText)
  const media = gsap.matchMedia(root)
  media.add(
    { isDesktop: '(min-width: 900px)', isMobile: '(max-width: 899px)', reduce: '(prefers-reduced-motion: reduce)' },
    (context) => {
      if (context.conditions?.reduce) return
      const isDesktop = Boolean(context.conditions?.isDesktop)
      const splits = createSplits()
      let lenis: Lenis | undefined
      let tick: ((time: number) => void) | undefined
      if (isDesktop) {
        lenis = new Lenis({ duration: 0.8, easing: expoOut, autoRaf: false, anchors: true })
        lenis.on('scroll', ScrollTrigger.update)
        tick = (time: number) => lenis?.raf(time * 1000)
        gsap.ticker.add(tick)
        gsap.ticker.lagSmoothing(0)
      }
      buildHero(root, splits, isDesktop)
      buildStory(root, isDesktop)
      const cleanupReveals = buildReveals(root, splits)
      root.dataset.motion = 'on'
      let active = true
      const refresh = () => {
        if (active) ScrollTrigger.refresh()
      }
      const image = root.querySelector('[data-hero] img')
      image?.addEventListener('load', refresh)
      void document.fonts.ready.then(refresh)
      refresh()
      return () => {
        active = false
        image?.removeEventListener('load', refresh)
        cleanupReveals()
        splits.revert()
        if (tick) gsap.ticker.remove(tick)
        lenis?.destroy()
        delete root.dataset.motion
      }
    }
  )
  return () => {
    // Put back GSAP's default lag smoothing, which Lenis turned off for the landing.
    gsap.ticker.lagSmoothing(500, 33)
    media.revert()
    delete root.dataset.motion
  }
}
