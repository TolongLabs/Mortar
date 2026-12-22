import { useLayoutEffect, type RefObject } from 'react'

/**
 * The hero may wait this long, in ms, for its opening. Past that it shows finished if the motion is still loading, and
 * brings its text in without the photo if only the photo is. Either way the claim and Sign In show within 4 s.
 */
const OPENING_PATIENCE = 2500

/**
 * The gate in front of the landing's motion chunk. It marks the page before the first paint, so the scroll lengths and
 * the small opening card are there from the first frame, then loads GSAP and Lenis. Under reduced motion, or without
 * `matchMedia`, it does nothing and the page stands finished.
 */
export function useLandingMotion(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = ref.current
    if (!root || !window.matchMedia) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let cancelled = false
    let dispose: (() => void) | undefined
    const settle = () => {
      delete root.dataset.motion
      delete root.dataset.opening
    }
    const patience = window.setTimeout(() => delete root.dataset.opening, OPENING_PATIENCE)
    root.dataset.motion = 'on'
    root.dataset.opening = String(performance.now() + OPENING_PATIENCE)

    // A mount that is undone at once requests nothing. A failed chunk load (a stale deploy) leaves the page finished.
    void Promise.resolve()
      .then(() => (cancelled ? undefined : import('@/components/landing/motion/landingMotion')))
      .then((motion) => {
        // Loading the chunk already starts ScrollTrigger, so a page left before it arrived has to switch it off.
        if (cancelled) motion?.restLandingMotion()
        else dispose = motion?.startLandingMotion(root)
      })
      .catch((error: unknown) => {
        console.warn('Landing motion did not load', error)
        if (!cancelled) settle()
      })
    return () => {
      cancelled = true
      window.clearTimeout(patience)
      dispose?.()
      settle()
    }
  }, [ref])
}
