import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { Button } from '@/components/ui/button'
import { CARD } from '@/components/v2/Card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PERSONAS, type Persona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import type { TourStep } from './tourSteps'

export function TourStepBar({
  steps,
  index,
  onGoTo,
  onEnd,
  persona,
  onSwitchRole
}: {
  steps: TourStep[]
  index: number
  onGoTo: (index: number) => void
  onEnd: () => void
  persona: Persona
  onSwitchRole: (persona: Persona) => void
}) {
  const [expanded, setExpanded] = useState(false)
  // A tap pins the bar for the step it was tapped on; moving to another step unpins it.
  const [pinnedAt, setPinnedAt] = useState<number | null>(null)
  const pinned = pinnedAt === index
  const setPinned = (value: boolean | ((was: boolean) => boolean)) =>
    setPinnedAt((at) => ((typeof value === 'function' ? value(at === index) : value) ? index : null))
  const [hovered, setHovered] = useState(false)
  const [focusedWithin, setFocusedWithin] = useState(false)
  // The role menu draws outside the bar, so the bar stays up while it is open.
  const [roleMenuOpen, setRoleMenuOpen] = useState(false)
  const reduce = useReducedMotion()
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const lastPointerType = useRef<string | undefined>(undefined)
  const container = useRef<HTMLDivElement>(null)
  const current = steps[index]
  const open = pinned || hovered || focusedWithin || roleMenuOpen || current?.needsClick === true

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  const cancelClose = () => clearTimeout(closeTimer.current)
  const scheduleHoverClose = () => {
    cancelClose()
    closeTimer.current = setTimeout(() => setHovered(false), 300)
  }

  return (
    <div
      ref={container}
      data-tour-overlay
      className="fixed bottom-3 left-1/2 z-[95] -translate-x-1/2"
      onMouseEnter={() => {
        if (lastPointerType.current === 'touch') return
        cancelClose()
        setHovered(true)
      }}
      onMouseLeave={scheduleHoverClose}
      onFocus={() => setFocusedWithin(true)}
      onBlur={(event) => {
        if (!(event.relatedTarget instanceof Node) || !container.current?.contains(event.relatedTarget))
          setFocusedWithin(false)
      }}
    >
      <Button
        type="button"
        variant="raised"
        size="sm"
        data-tour-bookmark=""
        aria-expanded={open}
        aria-controls="tour-step-bar"
        className="relative z-[95] rounded-t-v2-md rounded-b-none px-3 font-v2-sans text-xs whitespace-nowrap text-v2-text-secondary"
        onPointerDown={(event) => {
          lastPointerType.current = event.pointerType
          if (event.pointerType === 'touch') {
            cancelClose()
            setHovered(false)
            setPinned((value) => !value)
          }
        }}
        onClick={() => {
          if (lastPointerType.current === 'touch') {
            lastPointerType.current = undefined
            if (!pinned) {
              setFocusedWithin(false)
              setHovered(false)
            }
            return
          }
          if (pinned) {
            setPinned(false)
            setFocusedWithin(false)
            setHovered(false)
          } else setPinned(true)
        }}
      >
        Tour, Step {index + 1} Of {steps.length}
      </Button>
      <nav
        id="tour-step-bar"
        tabIndex={-1}
        data-tour-overlay
        aria-label="Walkthrough Progress"
        className={cn(
          CARD,
          'absolute bottom-full left-1/2 mb-2 w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2 px-3 py-1 font-v2-sans text-v2-text shadow-v2-overlay outline-none focus-visible:ring-2 focus-visible:ring-v2-focus motion-safe:transition-[transform,opacity,visibility] motion-safe:duration-[var(--motion-base)]',
          open
            ? 'pointer-events-auto visible translate-y-0 opacity-100'
            : cn('pointer-events-none invisible opacity-0', !reduce && 'translate-y-3')
        )}
      >
        <div className="flex items-center gap-3">
          <div className="hidden h-1 flex-1 overflow-hidden rounded-v2-xs bg-v2-surface-muted sm:block">
            <div
              className="h-full bg-v2-accent motion-safe:transition-[width] motion-safe:duration-[var(--motion-base)]"
              style={{ width: `${((index + 1) / steps.length) * 100}%` }}
            />
          </div>
          <span className="min-w-0 truncate text-xs">
            {index + 1} / {steps.length} · {current.label}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={onEnd}>
            Skip
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => onGoTo(0)} disabled={index === 0}>
            Restart
          </Button>
          <Select
            value={persona}
            open={roleMenuOpen}
            onOpenChange={setRoleMenuOpen}
            onValueChange={(value) => onSwitchRole(value as Persona)}
          >
            <SelectTrigger aria-label="Switch Role" className="h-8 w-auto gap-1 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="z-[96]">
              {PERSONAS.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            className="hidden sm:inline-flex"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? 'Hide Steps' : 'Steps'}
          </Button>
        </div>
        {expanded ? (
          <ol className="mt-2 flex max-h-32 flex-wrap gap-1 overflow-y-auto">
            {steps.map((step, i) => (
              <li key={`${step.label}-${i}`}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-current={i === index ? 'step' : undefined}
                  onClick={() => onGoTo(i)}
                  className="h-auto px-2 py-1 aria-[current=step]:font-semibold"
                >
                  {i + 1}. {step.label}
                </Button>
              </li>
            ))}
          </ol>
        ) : null}
      </nav>
    </div>
  )
}
