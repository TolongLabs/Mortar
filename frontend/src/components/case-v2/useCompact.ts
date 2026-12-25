import { useLayoutEffect, useState, type RefObject } from 'react'

export type CaseTab = 'step' | 'happened' | 'details'

/** A small phone, or one on its side, has no room for the step above a list, so the three take turns. */
export const isCompact = (width: number, height: number) => (width < 600 && height < 680) || height < 440

/** Whether `area` is too small for the step and a list together. */
export function useCompact(area: RefObject<HTMLElement | null>): boolean {
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    const box = area.current
    if (!box) return
    const measure = () => {
      const { width, height } = box.getBoundingClientRect()
      if (width && height) setCompact(isCompact(width, height))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [area])
  return compact
}
