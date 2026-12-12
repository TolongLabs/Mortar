import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Button } from '@/components/ui/button'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import type { TourStep } from './tourSteps'

const VIEWPORT_MARGIN = 16
const CAPTION_GAP = 12
const BOOKMARK_CLEARANCE = 44 // Conservative fallback before the bookmark can be measured.

type Size = { width: number; height: number }
type Rect = Size & { top: number; left: number }

function captionPosition(rect: Rect, caption: Size, viewport: Size, bottomClearance: number) {
  const maxLeft = viewport.width - VIEWPORT_MARGIN - caption.width
  const maxTop = viewport.height - bottomClearance - VIEWPORT_MARGIN - caption.height
  const clamp = (value: number, max: number) => Math.max(VIEWPORT_MARGIN, Math.min(max, value))
  const centeredLeft = clamp(rect.left + (rect.width - caption.width) / 2, maxLeft)
  const below = Math.max(VIEWPORT_MARGIN, rect.top + rect.height + CAPTION_GAP)
  const above = Math.min(maxTop, rect.top - CAPTION_GAP - caption.height)

  if (below <= maxTop) return { top: below, left: centeredLeft }
  if (above >= VIEWPORT_MARGIN) return { top: above, left: centeredLeft }

  const leftRoom = rect.left - CAPTION_GAP - VIEWPORT_MARGIN
  const rightRoom = viewport.width - rect.left - rect.width - CAPTION_GAP - VIEWPORT_MARGIN
  if (Math.max(leftRoom, rightRoom) >= caption.width) {
    return {
      top: clamp(rect.top + (rect.height - caption.height) / 2, maxTop),
      left: clamp(
        leftRoom >= rightRoom ? rect.left - CAPTION_GAP - caption.width : rect.left + rect.width + CAPTION_GAP,
        maxLeft
      )
    }
  }

  return { top: clamp(below, maxTop), left: centeredLeft }
}

/** A soft, rounded hole in the veil: a window-sized SVG mask, white where the veil shows. */
function veilMask(hole: { top: number; left: number; width: number; height: number }) {
  const w = window.innerWidth
  const h = window.innerHeight
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><filter id="f" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter><rect width="100%" height="100%" fill="white"/><rect x="${hole.left}" y="${hole.top}" width="${hole.width}" height="${hole.height}" rx="12" fill="black" filter="url(#f)"/></svg>`
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
  return {
    maskImage: url,
    WebkitMaskImage: url,
    maskMode: 'luminance',
    maskSize: '100% 100%',
    WebkitMaskSize: '100% 100%'
  } as const
}

export function Spotlight({
  step,
  onBack,
  onNext,
  canBack,
  last
}: {
  step: TourStep
  onBack: () => void
  onNext: () => void
  canBack: boolean
  last: boolean
}) {
  const [rect, setRect] = useState<Rect | null>(null)
  const captionRef = useRef<HTMLElement>(null)
  const [captionSize, setCaptionSize] = useState<Size>({ width: 0, height: 0 })
  const [bottomClearance, setBottomClearance] = useState(BOOKMARK_CLEARANCE)
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))
  const reduce = useReducedMotion()
  const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: reduce ? 0.12 : 0.2 } }
  useLayoutEffect(() => {
    const caption = captionRef.current
    if (!caption) return
    const measure = () => {
      const { width, height } = caption.getBoundingClientRect()
      setCaptionSize((current) => (current.width === width && current.height === height ? current : { width, height }))
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(caption)
    return () => observer?.disconnect()
  }, [step.caption])

  useLayoutEffect(() => {
    const bar = document.getElementById('tour-step-bar')
    const bookmark = document.querySelector('[data-tour-bookmark]')
    if (!bar) return
    const measure = () => {
      // Expanding the bar is a pure overlay: keep the clearance from the collapsed bar.
      if (document.getElementById('tour-step-list')) return
      // The hidden nav has the same height, so opening it never moves the caption.
      const gap = parseFloat(getComputedStyle(bar).marginBottom) || 0
      const tabClearance = bookmark?.getBoundingClientRect().height || BOOKMARK_CLEARANCE
      setBottomClearance(tabClearance + bar.getBoundingClientRect().height + gap)
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(bar)
    if (bookmark) observer?.observe(bookmark)
    return () => observer?.disconnect()
  }, [])

  useLayoutEffect(() => {
    const shell = document.querySelector<HTMLElement>('[data-content-shell]')
    if (!shell) return
    // Keep the scrollport above the controls so even a tall target can scroll clear of them.
    const previousMargin = shell.style.marginBlockEnd
    shell.style.marginBlockEnd = `${bottomClearance}px`
    return () => {
      shell.style.marginBlockEnd = previousMargin
    }
  }, [bottomClearance])

  useEffect(() => {
    let frame = 0
    let observer: ResizeObserver | undefined
    let observedTarget: Element | null = null
    const measure = () => {
      let target = document.querySelector(step.target)
      // A target inside an inactive tab panel: open that tab, then measure again.
      const panel = target?.closest('[role="tabpanel"][data-state="inactive"]')
      const trigger = panel ? document.getElementById(panel.getAttribute('aria-labelledby') ?? '') : null
      if (trigger) {
        trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
        schedule()
        return
      }
      // A hidden target is no target: the caption sits at the bottom instead of boxing the corner.
      if (target?.closest('[inert]') || target?.checkVisibility?.() === false) target = null
      if (target !== observedTarget) {
        observer?.disconnect()
        observedTarget = target
        if (target && typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(schedule)
          observer.observe(target)
        }
      }
      if (target) {
        const box = target.getBoundingClientRect()
        const next = {
          top: box.top,
          left: box.left,
          width: box.width,
          height: box.height
        }
        setRect((current) =>
          current && Object.keys(next).every((key) => current[key as keyof Rect] === next[key as keyof Rect])
            ? current
            : next
        )
      } else setRect((current) => (current === null ? current : null))
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    const mutations = new MutationObserver((records) => {
      if (records.some((record) => !(record.target as Element).closest?.('[data-tour-overlay]'))) schedule()
    })
    mutations.observe(document.body, { childList: true, subtree: true, attributes: true })
    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight })
      schedule()
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', schedule, true)
    const initial = window.setTimeout(() => {
      const target = document.querySelector(step.target)
      if (target && !target.closest('[inert]') && target.checkVisibility?.() !== false) {
        const captionHeight = captionRef.current?.getBoundingClientRect().height ?? 0
        const shellHeight = target.closest('[data-content-shell]')?.clientHeight
        const availableHeight = shellHeight || window.innerHeight - bottomClearance
        // Centring leaves half the spare height on each side; when neither half fits the caption,
        // scroll the target's top into view instead and give the caption the room below it.
        const tall =
          target.getBoundingClientRect().height > availableHeight - (VIEWPORT_MARGIN + CAPTION_GAP + captionHeight) * 2
        const margin = tall ? 'scrollMarginTop' : 'scrollMarginBottom'
        const inset = tall ? VIEWPORT_MARGIN : shellHeight ? 0 : bottomClearance + VIEWPORT_MARGIN
        const style = inset && target instanceof HTMLElement ? target.style : undefined
        const previousMargin = style?.[margin] ?? ''
        if (style) style[margin] = `${inset}px`
        target.scrollIntoView?.({ behavior: reduce ? 'instant' : 'smooth', block: tall ? 'start' : 'center' })
        if (style) style[margin] = previousMargin
      }
      schedule()
    }, 90)
    schedule()
    return () => {
      clearTimeout(initial)
      cancelAnimationFrame(frame)
      mutations.disconnect()
      observer?.disconnect()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', schedule, true)
    }
  }, [step.target, reduce, bottomClearance, viewport.height])

  const captionStyle = rect
    ? captionPosition(rect, captionSize, viewport, bottomClearance)
    : { bottom: bottomClearance + VIEWPORT_MARGIN }
  const pad = 8
  const hole = rect
    ? { top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }
    : null
  return (
    <>
      {hole ? (
        <div
          data-tour-overlay
          data-tour-veil=""
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[80] bg-v2-overlay-focus backdrop-blur-[3px] animate-in fade-in-0 [animation-duration:var(--motion-base)] [animation-timing-function:var(--ease-v2-out)] motion-reduce:[animation-duration:var(--motion-fast)]"
          style={veilMask(hole)}
        />
      ) : null}
      {hole ? (
        <div
          data-tour-overlay
          data-tour-focus=""
          aria-hidden="true"
          className="pointer-events-none invisible fixed z-[80]"
          style={hole}
        />
      ) : null}
      <motion.section
        {...fade}
        ref={captionRef}
        data-tour-overlay
        role="alert"
        aria-live="polite"
        className={cn(
          CARD,
          'pointer-events-auto fixed z-[90] w-[min(22rem,calc(100vw-2rem))] p-4 font-v2-sans text-v2-text shadow-v2-overlay',
          !rect && 'left-1/2 -translate-x-1/2'
        )}
        style={captionStyle}
      >
        <motion.p
          key={`${step.target}-${step.caption}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduce ? 0.12 : 0.2 }}
          className="text-sm leading-5"
        >
          {step.caption}
        </motion.p>
        <div className="mt-3 flex justify-between gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={!canBack} onClick={onBack}>
            Back
          </Button>
          <Button type="button" variant="accent" size="sm" onClick={onNext}>
            {last ? 'Finish' : 'Next'}
          </Button>
        </div>
      </motion.section>
    </>
  )
}
