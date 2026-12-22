/** Runs once at the start, then once per frame while the page scrolls or its window or content changes size. Returns the way to stop. */
export function followScroll(update: () => void) {
  let frame: number | undefined
  const schedule = () => {
    frame ??= window.requestAnimationFrame(() => {
      frame = undefined
      update()
    })
  }
  update()
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule)
  // An FAQ answer that opens moves the page without a scroll.
  const grown = new ResizeObserver(schedule)
  grown.observe(document.body)
  return () => {
    grown.disconnect()
    window.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
    if (frame !== undefined) window.cancelAnimationFrame(frame)
  }
}

type Ground = 'light' | 'dark' | 'coral'

/** What the page shows at a point of the window: the nearest surface there marked with `data-ground`. */
export function groundAt(x: number, y: number): Ground {
  const marked = document.elementsFromPoint?.(x, y).find((element) => element.hasAttribute('data-ground'))
  return (marked?.getAttribute('data-ground') as Ground | undefined) ?? 'light'
}
