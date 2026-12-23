import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Button } from '@/components/ui/button'
import { AvatarPhoto } from '@/components/people/StaffIdentity'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { firstName } from './StoryCard'
import { dayOf } from './story/practiceCopy'
import type { TourStep } from './story/script'

const VIEWPORT_MARGIN = 16
const CAPTION_GAP = 12
const BOOKMARK_CLEARANCE = 44 // Conservative fallback before the bookmark can be measured.
/** A page's hero turns into a bar pinned to the top once it scrolls away (`HeroCard`, `data-hero-sticky`). */
const STICKY_BAR = 56 + 16

/** The bottom of the page's pinned title bar, or 0 when none shows. */
const stickyBottom = () => document.querySelector('[data-hero-sticky]')?.getBoundingClientRect().bottom ?? 0

/** An element's box, less what its scrolling parents cut off, so the light stays on what the person can see. */
function visibleBox(element: Element): DOMRect | null {
  const box = element.getBoundingClientRect()
  let { top, left, bottom, right } = box
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(parent).overflow)) continue
    const edge = parent.getBoundingClientRect()
    top = Math.max(top, edge.top)
    left = Math.max(left, edge.left)
    bottom = Math.min(bottom, edge.bottom)
    right = Math.min(right, edge.right)
  }
  return bottom > top && right > left ? new DOMRect(left, top, right - left, bottom - top) : null
}
/** The same, or where it went when it is scrolled fully away. */
const litBox = (element: Element) => visibleBox(element) ?? element.getBoundingClientRect()

/** One box around every element the selector finds, so a step can light a few rows together. */
function boxOf(
  selector: string,
  measure = (element: Element) => element.getBoundingClientRect()
): { box: DOMRect; first: Element } | null {
  const found = [...document.querySelectorAll(selector)].filter(
    (element) => !element.closest('[inert]') && element.checkVisibility?.() !== false
  )
  if (!found.length) return null
  const boxes = found.map(measure)
  const top = Math.min(...boxes.map((b) => b.top))
  const left = Math.min(...boxes.map((b) => b.left))
  const bottom = Math.max(...boxes.map((b) => b.bottom))
  const right = Math.max(...boxes.map((b) => b.right))
  return { box: new DOMRect(left, top, right - left, bottom - top), first: found[0] }
}

type Size = { width: number; height: number }
type Rect = Size & { top: number; left: number }

function captionPosition(
  rect: Rect,
  caption: Size,
  viewport: Size,
  bottomClearance: number,
  topClearance: number,
  /** The button the step lights or the part its words are about, which the caption must leave in sight. */
  keep: Rect | null
) {
  const minTop = Math.max(VIEWPORT_MARGIN, topClearance + CAPTION_GAP)
  const maxLeft = viewport.width - VIEWPORT_MARGIN - caption.width
  const maxTop = viewport.height - bottomClearance - VIEWPORT_MARGIN - caption.height
  const clamp = (value: number, max: number) => Math.max(VIEWPORT_MARGIN, Math.min(max, value))
  const centeredLeft = clamp(rect.left + (rect.width - caption.width) / 2, maxLeft)
  const below = Math.max(minTop, rect.top + rect.height + CAPTION_GAP)
  const above = Math.min(maxTop, rect.top - CAPTION_GAP - caption.height)

  const clear = (top: number, left: number) =>
    !keep ||
    left + caption.width <= keep.left ||
    left >= keep.left + keep.width ||
    top + caption.height <= keep.top ||
    top >= keep.top + keep.height
  if (below <= maxTop && clear(below, centeredLeft)) return { top: below, left: centeredLeft }
  if (above >= minTop && clear(above, centeredLeft)) return { top: above, left: centeredLeft }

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

  // Too tall to stand beside: cover part of it, at the bottom of the screen or the top, whichever leaves the button in sight.
  // Failing both, lower still, where only the open chapter list would meet it.
  const lowest = viewport.height - BOOKMARK_CLEARANCE - VIEWPORT_MARGIN - caption.height
  const ends = [clamp(below, maxTop), minTop, lowest]
  return { top: ends.find((top) => clear(top, centeredLeft)) ?? ends[0], left: centeredLeft }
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

type SpotlightProps = {
  step: TourStep
  onBack: () => void
  onNext: () => void
  canBack: boolean
  last: boolean
}

/** A step on the page: the rest of the screen softens, and the card stands beside what it talks about. */
export function Spotlight({
  step,
  onBack,
  onNext,
  canBack,
  last
}: SpotlightProps & { step: TourStep & { target: string } }) {
  const [rect, setRect] = useState<Rect | null>(null)
  const [pressRect, setPressRect] = useState<Rect | null>(null)
  const [showRect, setShowRect] = useState<Rect | null>(null)
  const [topClearance, setTopClearance] = useState(0)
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
  }, [step.body])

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
    /** The page has had its first moment to draw, and whether the target was there to scroll to. */
    let drawn = false
    let placed = false
    const measure = () => {
      const found = boxOf(step.target, litBox)
      const target = found?.first ?? null
      // It came late, such as a sample run that takes a few seconds.
      if (target && drawn && !placed) scrollToTarget()
      setTopClearance(stickyBottom())
      const press = step.press ? document.querySelector(step.press.target)?.getBoundingClientRect() : undefined
      setPressRect((current) =>
        !press
          ? null
          : current && current.top === press.top && current.left === press.left && current.width === press.width
            ? current
            : { top: press.top, left: press.left, width: press.width, height: press.height }
      )
      const show = step.show ? boxOf(step.show, litBox)?.box : undefined
      setShowRect((current) =>
        !show
          ? null
          : current &&
              current.top === show.top &&
              current.left === show.left &&
              current.width === show.width &&
              current.height === show.height
            ? current
            : { top: show.top, left: show.left, width: show.width, height: show.height }
      )
      if (target !== observedTarget) {
        observer?.disconnect()
        observedTarget = target
        if (target && typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(schedule)
          observer.observe(target)
        }
      }
      if (found) {
        const { box } = found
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
    function scrollToTarget() {
      drawn = true
      const found = boxOf(step.target)
      if (found) {
        placed = true
        const target = found.first
        const captionHeight = captionRef.current?.getBoundingClientRect().height ?? 0
        const shellHeight = target.closest('[data-content-shell]')?.clientHeight
        const availableHeight = (shellHeight || window.innerHeight - bottomClearance) - STICKY_BAR
        // Centring leaves half the spare height on each side; when neither half fits the caption,
        // scroll the target's top into view instead and give the caption the room below it.
        const tall = found.box.height > availableHeight - (VIEWPORT_MARGIN + CAPTION_GAP + captionHeight) * 2
        const show = step.show ? boxOf(step.show) : null
        const seen = show && visibleBox(show.first)
        if (show && (tall || !seen || seen.width < show.box.width)) {
          const part = show.first as HTMLElement
          const previous = part.style.scrollMarginBottom
          part.style.scrollMarginBottom = `${BOOKMARK_CLEARANCE + VIEWPORT_MARGIN}px`
          part.scrollIntoView?.({ behavior: reduce ? 'instant' : 'smooth', block: 'end', inline: 'end' })
          part.style.scrollMarginBottom = previous
          schedule()
          return
        }
        const margin = tall ? 'scrollMarginTop' : 'scrollMarginBottom'
        // The page's title bar pins itself to the top once it scrolls, so the top of a tall target keeps clear of it.
        const inset = tall ? STICKY_BAR + VIEWPORT_MARGIN : shellHeight ? 0 : bottomClearance + VIEWPORT_MARGIN
        const style = inset && target instanceof HTMLElement ? target.style : undefined
        const previousMargin = style?.[margin] ?? ''
        if (style) style[margin] = `${inset}px`
        target.scrollIntoView?.({ behavior: reduce ? 'instant' : 'smooth', block: tall ? 'start' : 'center' })
        if (style) style[margin] = previousMargin
      }
      schedule()
    }
    // Once now, and again after the page has finished moving itself, such as to a reading it opened,
    // or after parts above the target finished loading and pushed it down.
    const initial = window.setTimeout(scrollToTarget, 90)
    const settle = window.setTimeout(() => {
      const found = boxOf(step.target)
      const hidden = found && found.box.top > window.innerHeight - bottomClearance - VIEWPORT_MARGIN
      if (found && (found.box.top < stickyBottom() + CAPTION_GAP || hidden)) scrollToTarget()
    }, 700)
    schedule()
    return () => {
      clearTimeout(initial)
      clearTimeout(settle)
      cancelAnimationFrame(frame)
      mutations.disconnect()
      observer?.disconnect()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', schedule, true)
    }
  }, [step.target, step.show, step.press, reduce, bottomClearance, viewport.height])

  const captionStyle = rect
    ? captionPosition(rect, captionSize, viewport, bottomClearance, topClearance, pressRect ?? showRect)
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
      {pressRect ? (
        <motion.div
          data-tour-overlay
          data-tour-press=""
          aria-hidden="true"
          className="pointer-events-none fixed z-[85] rounded-v2-md ring-2 ring-v2-accent ring-offset-2 ring-offset-v2-surface"
          style={pressRect}
          initial={{ opacity: 0 }}
          animate={reduce ? { opacity: 1 } : { opacity: [1, 0.35, 1] }}
          transition={reduce ? { duration: 0.12 } : { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
        />
      ) : null}
      <motion.section
        {...fade}
        ref={captionRef}
        data-tour-overlay
        data-tour-card=""
        data-tour-lights={step.press ? 'target press' : 'target'}
        role="alert"
        aria-live="polite"
        className={cn(
          CARD,
          'pointer-events-auto fixed z-[90] w-[min(22rem,calc(100vw-2rem))] p-5 font-v2-sans text-v2-text shadow-v2-overlay',
          !rect && 'left-1/2 -translate-x-1/2'
        )}
        style={captionStyle}
      >
        <motion.div
          key={step.title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduce ? 0.12 : 0.2 }}
        >
          <p className="flex items-center gap-2 text-[12px] leading-4 text-v2-text-muted">
            <AvatarPhoto profile={step.who} size={24} />
            Day {dayOf(step.beat)} · {firstName(step.who)}’s Screen
          </p>
          <h2 className="mt-3 text-[17px] font-medium leading-6 tracking-[-0.01em]">{step.title}</h2>
          <p className="mt-1 v2-body text-v2-text-secondary">{step.body}</p>
        </motion.div>
        <div className="mt-4 flex justify-between gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={!canBack} onClick={onBack}>
            Back
          </Button>
          <Button type="button" variant="accent" size="sm" data-tour-next="" onClick={onNext}>
            {last ? 'Finish' : (step.press?.does ?? 'Next')}
          </Button>
        </div>
      </motion.section>
    </>
  )
}
