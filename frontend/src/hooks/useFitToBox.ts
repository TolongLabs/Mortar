/**
 * Shrinks `content` until it fits inside `box`, so a page that must not scroll
 * still shows all of it. It never enlarges.
 */
import { useLayoutEffect, useRef } from 'react'

export function useFitToBox<Box extends HTMLElement, Content extends HTMLElement>() {
  const box = useRef<Box>(null)
  const content = useRef<Content>(null)

  useLayoutEffect(() => {
    const outer = box.current
    const inner = content.current
    if (!outer || !inner || typeof ResizeObserver === 'undefined') return
    const fit = () => {
      const style = getComputedStyle(outer)
      const height = outer.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
      const width = outer.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      // `offset*` and `scroll*` ignore the transform, so this settles in one pass.
      const scale = Math.min(1, height / inner.offsetHeight, width / inner.scrollWidth)
      inner.style.transform = scale < 1 ? `scale(${scale})` : ''
    }
    const observer = new ResizeObserver(fit)
    observer.observe(outer)
    observer.observe(inner)
    fit()
    return () => observer.disconnect()
  }, [])

  return { box, content }
}
