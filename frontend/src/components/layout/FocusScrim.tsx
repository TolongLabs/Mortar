/**
 * The Focus Scrim under the Add menu, the profile menu and the notification
 * panel: the page dims 8% (24% in dark) and blurs 10 px. The blur stays at its
 * final radius and only the opacity moves, as docs/DESIGN.md's Motion Rules set
 * out. It takes no clicks itself: the menu's own outside-click closes it.
 *
 * `around` finds the trigger that opened it; pass a stable function. The scrim leaves a rounded hole over
 * that trigger, so the trigger and its menu stay in focus and only the rest of
 * the page dims and blurs.
 */

import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

/** Space around the trigger inside the hole, in px. */
const PAD = 4

/** An even-odd clip path: the whole viewport, less a rounded rectangle around `r`. */
export function holePath(r: DOMRect, radius: number, width: number, height: number): string {
  const x = r.left - PAD
  const y = r.top - PAD
  const w = r.width + PAD * 2
  const h = r.height + PAD * 2
  const k = Math.min(radius + PAD, w / 2, h / 2)
  return (
    `path(evenodd, "M0 0H${width}V${height}H0Z ` +
    `M${x + k} ${y}H${x + w - k}A${k} ${k} 0 0 1 ${x + w} ${y + k}V${y + h - k}` +
    `A${k} ${k} 0 0 1 ${x + w - k} ${y + h}H${x + k}A${k} ${k} 0 0 1 ${x} ${y + h - k}` +
    `V${y + k}A${k} ${k} 0 0 1 ${x + k} ${y}Z")`
  )
}

export function FocusScrim({ open, around }: { open: boolean; around?: () => Element | null | undefined }) {
  const reduce = useReducedMotion()
  const [clip, setClip] = useState<string | undefined>(undefined)
  useLayoutEffect(() => {
    if (!open || !around) return
    const measure = () => {
      const el = around()
      if (!el) return setClip(undefined)
      const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0
      setClip(holePath(el.getBoundingClientRect(), radius, window.innerWidth, window.innerHeight))
    }
    // The first measure waits a frame, as the menu lays out; the scrim fades in far slower than that.
    const frame = requestAnimationFrame(measure)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [open, around])
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          aria-hidden="true"
          data-focus-scrim
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: reduce ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] } }}
          exit={{ opacity: 0, transition: { duration: 0.12, ease: [0.4, 0, 1, 1] } }}
          style={clip && around ? { clipPath: clip } : undefined}
          className="pointer-events-none fixed inset-0 z-[79] bg-v2-overlay-focus backdrop-blur-[10px]"
        />
      )}
    </AnimatePresence>,
    document.body
  )
}
