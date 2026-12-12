import { useEffect, useRef, useState } from 'react'
import { List } from 'lucide-react'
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
      className="fixed bottom-0 left-1/2 z-[95] -translate-x-1/2"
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
        inert={!open}
        data-tour-overlay
        aria-label="Walkthrough Progress"
        className={cn(
          CARD,
          'absolute bottom-full left-1/2 mb-2 w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2 px-3 py-1 font-v2-sans text-v2-text shadow-v2-overlay outline-none focus-visible:ring-2 focus-visible:ring-v2-focus transition-[transform,opacity] motion-reduce:duration-[var(--motion-fast)]',
          open
            ? 'pointer-events-auto opacity-100 duration-[var(--motion-base)] ease-v2-out motion-safe:transform-[translateY(0)]'
            : 'pointer-events-none opacity-0 duration-[var(--motion-fast)] ease-v2-in motion-safe:transform-[translateY(0.75rem)]'
        )}
      >
        <div className="flex flex-wrap items-center gap-x-2">
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1">
            <div className="hidden h-1 flex-1 overflow-hidden rounded-v2-xs bg-v2-surface-muted sm:block">
              <div
                className="h-full origin-left bg-v2-accent motion-safe:transition-transform motion-safe:duration-[var(--motion-base)] motion-safe:ease-v2-in-out"
                style={{ transform: `scaleX(${(index + 1) / steps.length})` }}
              />
            </div>
            <span className="min-w-0 flex-1 truncate text-xs sm:flex-initial">
              {index + 1} / {steps.length} · {current.label}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={expanded ? 'Hide All Steps' : 'Show All Steps'}
              aria-expanded={expanded}
              aria-controls="tour-step-list"
              onClick={() => setExpanded((v) => !v)}
            >
              <List aria-hidden="true" />
            </Button>
          </div>
          {expanded ? (
            <ol id="tour-step-list" className="my-2 flex max-h-32 basis-full flex-wrap gap-1 overflow-y-auto">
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
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:ml-auto sm:flex-initial">
            <div className="flex min-w-0 flex-1 flex-wrap">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="px-2"
                onClick={() => onGoTo(index - 1)}
                disabled={index === 0}
              >
                Back
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="px-2"
                onClick={() => onGoTo(index + 1)}
                disabled={index === steps.length - 1}
              >
                Next
              </Button>
              <Button type="button" variant="ghost" size="sm" className="px-2" onClick={onEnd}>
                Skip
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="px-2"
                onClick={() => onGoTo(0)}
                disabled={index === 0}
              >
                Restart
              </Button>
            </div>
            <Select
              value={persona}
              open={roleMenuOpen}
              onOpenChange={setRoleMenuOpen}
              onValueChange={(value) => onSwitchRole(value as Persona)}
            >
              <SelectTrigger aria-label="Switch Role" size="sm" className="ml-auto shrink-0 gap-1 text-xs">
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
          </div>
        </div>
      </nav>
    </div>
  )
}
