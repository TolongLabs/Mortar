import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Button } from '@/components/ui/button'
import { CARD, SMALL_SECONDARY } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import type { TourStep } from './tourSteps'

type Rect = { top: number; left: number; width: number; height: number }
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
  const reduce = useReducedMotion()
  const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: reduce ? 0.12 : 0.2 } }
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
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, true)
    const initial = window.setTimeout(() => {
      const target = document.querySelector(step.target)
      if (target && !target.closest('[inert]') && target.checkVisibility?.() !== false) {
        target.scrollIntoView?.({ behavior: reduce ? 'instant' : 'smooth', block: 'center' })
      }
      schedule()
    }, 90)
    schedule()
    return () => {
      clearTimeout(initial)
      cancelAnimationFrame(frame)
      mutations.disconnect()
      observer?.disconnect()
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule, true)
    }
  }, [step.target, reduce])

  const top = rect
    ? rect.top + rect.height + 12 + 120 < window.innerHeight
      ? rect.top + rect.height + 12
      : Math.max(16, rect.top - 132)
    : undefined
  const left = rect
    ? Math.min(Math.max(16, rect.left + rect.width / 2 - 176), Math.max(16, window.innerWidth - 368))
    : undefined
  return (
    <>
      {rect ? (
        <motion.div
          {...fade}
          data-tour-overlay
          aria-hidden="true"
          className="pointer-events-none fixed z-[90] rounded-v2-sm border-2 border-v2-focus motion-safe:transition-[top,left,width,height] motion-safe:duration-[var(--motion-base)]"
          style={{
            top: rect.top - 4,
            left: rect.left - 4,
            width: rect.width + 8,
            height: rect.height + 8
          }}
        />
      ) : null}
      <motion.section
        {...fade}
        data-tour-overlay
        role="alert"
        aria-live="polite"
        className={cn(
          CARD,
          'fixed z-[90] w-[min(22rem,calc(100vw-2rem))] p-4 font-v2-sans text-v2-text shadow-v2-overlay motion-safe:transition-[top,left] motion-safe:duration-[var(--motion-base)]',
          !rect && 'bottom-5 left-1/2 -translate-x-1/2'
        )}
        style={rect ? { top, left } : undefined}
      >
        <p className="text-sm leading-5">{step.caption}</p>
        <div className="mt-3 flex justify-between gap-2">
          <Button
            type="button"
            variant={null}
            size={null}
            className={SMALL_SECONDARY}
            disabled={!canBack}
            onClick={onBack}
          >
            Back
          </Button>
          <Button
            type="button"
            variant={null}
            size="sm"
            className="rounded-full bg-v2-accent text-v2-on-accent hover:bg-v2-accent-hover focus-visible:outline-v2-focus"
            onClick={onNext}
          >
            {last ? 'Finish' : 'Next'}
          </Button>
        </div>
      </motion.section>
    </>
  )
}
