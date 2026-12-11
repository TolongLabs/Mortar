import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { CARD, SMALL_GHOST } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import type { TourStep } from './tourSteps'

export function TourStepBar({
  steps,
  index,
  onGoTo,
  onEnd
}: {
  steps: TourStep[]
  index: number
  onGoTo: (index: number) => void
  onEnd: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const current = steps[index]
  const bar = useRef<HTMLElement>(null)
  useEffect(() => {
    bar.current?.focus({ preventScroll: true })
  }, [steps, index])

  return (
    <nav
      ref={bar}
      tabIndex={-1}
      data-tour-overlay
      aria-label="Walkthrough Progress"
      className={cn(
        CARD,
        'fixed left-1/2 top-3 z-[90] w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2 p-3 font-v2-sans text-v2-text shadow-v2-overlay outline-none focus-visible:ring-2 focus-visible:ring-v2-focus'
      )}
    >
      <div className="flex items-center gap-3">
        <div className="h-1 flex-1 overflow-hidden rounded-v2-xs bg-v2-surface-muted">
          <div
            className="h-full bg-v2-accent motion-safe:transition-[width] motion-safe:duration-[var(--motion-base)]"
            style={{ width: `${((index + 1) / steps.length) * 100}%` }}
          />
        </div>
        <span className="whitespace-nowrap text-xs">
          {index + 1} / {steps.length} · {current.label}
        </span>
        <Button type="button" variant={null} size={null} className={SMALL_GHOST} onClick={onEnd}>
          Skip
        </Button>
        <Button
          type="button"
          variant={null}
          size={null}
          aria-expanded={expanded}
          className={cn(SMALL_GHOST, 'hidden sm:inline-flex')}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? 'Hide Steps' : 'Steps'}
        </Button>
      </div>
      {expanded ? (
        <ol className="mt-2 flex flex-wrap gap-1">
          {steps.map((step, i) => (
            <li key={`${step.label}-${i}`}>
              <Button
                type="button"
                variant={null}
                size={null}
                aria-current={i === index ? 'step' : undefined}
                onClick={() => onGoTo(i)}
                className={cn(SMALL_GHOST, 'h-auto px-2 py-1 aria-[current=step]:font-semibold')}
              >
                {i + 1}. {step.label}
              </Button>
            </li>
          ))}
        </ol>
      ) : null}
    </nav>
  )
}
