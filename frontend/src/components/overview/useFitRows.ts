import { useLayoutEffect, useRef, useState } from 'react'

/**
 * How many list rows of `rowPx` (with `gapPx` between them) fit the box the
 * ref measures, so a widget on the never-scrolling Overview shows fewer rows
 * instead of spilling (#395).
 * Before layout, and where nothing is measured (jsdom), every row shows.
 */
export function useFitRows(max: number, rowPx: number, gapPx: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(max)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    const fit = () => {
      if (!box.clientHeight) return setCount(max)
      setCount(Math.min(max, Math.max(1, Math.floor((box.clientHeight + gapPx) / (rowPx + gapPx)))))
    }
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    fit()
    return () => observer.disconnect()
  }, [max, rowPx, gapPx])
  return [ref, count] as const
}

/**
 * How many of a list's items fit the box around it, from their real heights, so a row with a long name is shown whole
 * or not at all. Spread `list` on the list, and set `hidden` on every item from `shown` on. The items share the room
 * that is left, up to `tallest` px each. Where nothing is measured (jsdom), every item shows.
 */
export function useFitItems<List extends HTMLElement>(count: number, tallest = 0) {
  const ref = useRef<List>(null)
  const [shown, setShown] = useState(count)
  useLayoutEffect(() => {
    const list = ref.current
    const box = list?.parentElement
    if (!list || !box) return
    const fit = () => {
      const items = [...list.children] as HTMLElement[]
      const hidden = items.map((item) => item.hidden)
      for (const item of items) item.hidden = false
      const room = box.clientHeight
      const past = room ? items.findIndex((item) => item.offsetTop + item.offsetHeight > room + 1) : -1
      items.forEach((item, i) => (item.hidden = hidden[i]!))
      setShown(past === -1 ? count : past)
    }
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    observer.observe(list)
    // The web font changes the rows' heights and not the box's, so the observer misses it. jsdom has no `fonts`.
    document.fonts?.addEventListener('loadingdone', fit)
    fit()
    return () => {
      observer.disconnect()
      document.fonts?.removeEventListener('loadingdone', fit)
    }
    // After every render: a live update can change a row's text and not the number of rows.
  })
  return { list: { ref, style: { minHeight: `min(100%, ${shown * tallest}px)` } }, shown }
}
