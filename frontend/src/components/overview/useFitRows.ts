import { useLayoutEffect, useRef, useState } from 'react'

/**
 * How many list rows of `rowPx` (with `gapPx` between them) fit the box the
 * ref measures, so a widget on the never-scrolling Overview shows fewer rows
 * instead of spilling (#395). With `minColPx` it also counts tile columns.
 * Before layout, and where nothing is measured (jsdom), every row shows.
 */
export function useFitRows(max: number, rowPx: number, gapPx: number, minColPx?: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(max)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    const fit = () => {
      if (!box.clientHeight) return setCount(max)
      const rows = Math.max(1, Math.floor((box.clientHeight + gapPx) / (rowPx + gapPx)))
      const cols = minColPx ? Math.max(1, Math.floor((box.clientWidth + gapPx) / (minColPx + gapPx))) : 1
      setCount(Math.min(max, rows * cols))
    }
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    fit()
    return () => observer.disconnect()
  }, [max, rowPx, gapPx, minColPx])
  return [ref, count] as const
}
