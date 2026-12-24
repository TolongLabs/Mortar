import { useLayoutEffect, useRef, type HTMLAttributes } from 'react'
import { useReducedMotion } from 'framer-motion'

/** On a card or row that appears after an action: it fades in and rises 4 px once, when it enters the page. */
export const ARRIVE =
  'transition-[opacity,translate] duration-[var(--motion-base)] ease-[var(--ease-out)] starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none!'

/** The delay of the nth row to arrive, 40 ms apart, at most 6. */
export const arriveDelay = (index: number) => ({ transitionDelay: `${Math.min(index, 5) * 40}ms` })

/**
 * New content in the same place fades in and rises 4 px when `id` changes, never on first load. The element stays, so
 * focus and typed text stay too.
 */
export function Swap({
  id,
  still = false,
  ...props
}: {
  id: string | number
  /** Fade alone, `motion/fast`, for a large pane. */
  still?: boolean
} & Omit<HTMLAttributes<HTMLDivElement>, 'id'>) {
  const box = useRef<HTMLDivElement>(null)
  const shown = useRef(id)
  const reduce = useReducedMotion()
  useLayoutEffect(() => {
    if (shown.current === id) return
    shown.current = id
    if (reduce) return
    box.current?.animate?.(
      [
        { opacity: 0, translate: still ? '0 0' : '0 4px' },
        { opacity: 1, translate: '0 0' }
      ],
      {
        duration: still ? 120 : 200,
        easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)'
      }
    )
  }, [id, still, reduce])
  return <div ref={box} {...props} />
}
