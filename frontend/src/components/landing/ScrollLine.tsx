import { useEffect, useRef } from 'react'

const EDGE = 12
const FADE_AFTER = 800

/**
 * The landing's hairline scrollbar. It shows while the page scrolls, widens under a pointer and can be dragged. The
 * page still scrolls natively, so it is hidden from assistive technology.
 */
export function ScrollLine() {
  const line = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const thumb = line.current
    if (!thumb) return
    const page = document.documentElement
    const travel = () => window.innerHeight - thumb.offsetHeight - 2 * EDGE
    const reach = () => page.scrollHeight - window.innerHeight
    let fade: number | undefined
    let grab: number | undefined

    const place = () => {
      const share = reach() > 0 ? window.scrollY / reach() : 0
      thumb.style.transform = `translate3d(0, ${Math.min(1, Math.max(0, share)) * travel()}px, 0)`
    }
    const onScroll = () => {
      place()
      thumb.toggleAttribute('data-on', true)
      window.clearTimeout(fade)
      fade = window.setTimeout(() => thumb.toggleAttribute('data-on', false), FADE_AFTER)
    }
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      event.preventDefault()
      grab = event.clientY - thumb.getBoundingClientRect().top
      thumb.setPointerCapture(event.pointerId)
      thumb.toggleAttribute('data-held', true)
    }
    const onMove = (event: PointerEvent) => {
      if (grab === undefined) return
      const share = (event.clientY - grab - EDGE) / travel()
      window.scrollTo({ top: share * reach(), behavior: 'instant' })
    }
    const onUp = () => {
      grab = undefined
      thumb.toggleAttribute('data-held', false)
    }

    place()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', place)
    thumb.addEventListener('pointerdown', onDown)
    thumb.addEventListener('pointermove', onMove)
    thumb.addEventListener('lostpointercapture', onUp)
    return () => {
      window.clearTimeout(fade)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', place)
      thumb.removeEventListener('pointerdown', onDown)
      thumb.removeEventListener('pointermove', onMove)
      thumb.removeEventListener('lostpointercapture', onUp)
    }
  }, [])

  return <div ref={line} className="l-line" aria-hidden="true" data-scroll-line />
}
