/**
 * The Focus Scrim under the Add menu and the profile menu: the page dims 8%
 * (24% in dark) and blurs 10 px. The blur stays at its final radius and only
 * the opacity moves, as docs/DESIGN.md's Motion Rules set out. It takes no
 * clicks itself: the menu's own outside-click closes it.
 */

import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

export function FocusScrim({ open }: { open: boolean }) {
  const reduce = useReducedMotion()
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          aria-hidden="true"
          data-focus-scrim
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: reduce ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] } }}
          exit={{ opacity: 0, transition: { duration: 0.12, ease: [0.4, 0, 1, 1] } }}
          className="pointer-events-none fixed inset-0 z-[79] bg-v2-overlay-focus backdrop-blur-[10px]"
        />
      )}
    </AnimatePresence>,
    document.body
  )
}
