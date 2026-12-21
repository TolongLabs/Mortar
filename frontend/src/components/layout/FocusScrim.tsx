/**
 * The Focus Scrim under the Add menu, the profile menu and the notification
 * panel: the page dims 8% (24% in dark) and blurs 10 px. The blur stays at its
 * final radius and only the opacity moves, as docs/DESIGN.md's Motion Rules set
 * out. It takes no clicks itself: the menu's own outside-click closes it.
 *
 * `around` finds the trigger that opened it; pass a stable function. The scrim leaves a rounded hole over
 * that trigger, so the trigger and its menu stay in focus and only the rest of
 * the page dims and blurs. Any `[data-scrim-keep]` element inside the trigger
 * (a badge that overhangs it) gets its own hole, with no padding.
 */

import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

/** One rounded rectangle, as a black SVG shape, for the scrim mask. */
export function holeShape(r: DOMRect, radius: number): string {
  const k = Math.min(radius, r.width / 2, r.height / 2)
  return `<rect x="${r.left}" y="${r.top}" width="${r.width}" height="${r.height}" rx="${k}" fill="#000"/>`
}

/** A CSS mask: white (dimmed and blurred) across the viewport, black where each hole is. Black holes union, so overlaps stay sharp. */
export function scrimMask(width: number, height: number, holes: string[]): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#fff"/>${holes.join('')}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

export function FocusScrim({ open, around }: { open: boolean; around?: () => Element | null | undefined }) {
  const reduce = useReducedMotion()
  const [mask, setMask] = useState<string | undefined>(undefined)
  useLayoutEffect(() => {
    if (!open || !around) return
    const measure = () => {
      const el = around()
      if (!el) return setMask(undefined)
      const nodes = [el, ...el.querySelectorAll('[data-scrim-keep]')]
      const holes = nodes.map((node) =>
        holeShape(node.getBoundingClientRect(), parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0)
      )
      setMask(scrimMask(window.innerWidth, window.innerHeight, holes))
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
          style={mask && around ? { maskImage: mask, WebkitMaskImage: mask, maskMode: 'luminance' } : undefined}
          className="pointer-events-none fixed inset-0 z-[79] bg-v2-overlay-focus backdrop-blur-[10px]"
        />
      )}
    </AnimatePresence>,
    document.body
  )
}
