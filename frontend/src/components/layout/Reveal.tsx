import type { ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

/** Fades a sidebar label in from 4 px left, `index` steps of 40 ms after the width starts to open. */
export function Reveal({
  show,
  index = 0,
  children,
  className
}: {
  show: boolean
  index?: number
  children: ReactNode
  className?: string
}) {
  const reduce = useReducedMotion()
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.span
          className={className}
          initial={{ opacity: 0, x: reduce ? 0 : -4 }}
          animate={{
            opacity: 1,
            x: 0,
            transition: { duration: 0.12, delay: reduce ? 0 : 0.12 + index * 0.04 }
          }}
          exit={{ opacity: 0, x: reduce ? 0 : -4, transition: { duration: reduce ? 0.12 : 0.08 } }}
        >
          {children}
        </motion.span>
      )}
    </AnimatePresence>
  )
}
