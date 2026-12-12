import { useEffect, type RefObject } from 'react'

export function useLandingMotion(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current
    if (!root || !window.matchMedia) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reduce.matches) return
    let cancelled = false
    let dispose: (() => void) | undefined
    async function load() {
      if (cancelled || reduce.matches) return
      // A failed chunk load (a stale deploy) leaves the page in its final, readable state.
      const motion = await import('@/components/landing/motion/landingMotion').catch((error: unknown) => {
        console.warn('Landing motion did not load', error)
        return null
      })
      if (motion && !cancelled && root) dispose = motion.startLandingMotion(root)
    }
    const idle = typeof window.requestIdleCallback === 'function'
    const handle = idle ? window.requestIdleCallback(load) : window.setTimeout(load, 300)
    return () => {
      cancelled = true
      if (idle) window.cancelIdleCallback?.(handle)
      else window.clearTimeout(handle)
      dispose?.()
    }
  }, [ref])
}
