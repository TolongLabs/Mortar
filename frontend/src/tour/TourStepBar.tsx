import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { CHAPTERS, TOUR_STEPS, chapterStart } from './story/script'
import { TOUR_TOP_Z_CLASS } from './tourLayer'

/** The label pinned to the bottom of the window, and the chapters it opens on hover, focus or tap. */
export function TourStepBar({
  index,
  onGoTo,
  onEnd
}: {
  index: number
  onGoTo: (index: number) => void
  onEnd: () => void
}) {
  // A tap pins the bar for the step it was tapped on; moving to another step unpins it.
  const [pinnedAt, setPinnedAt] = useState<number | null>(null)
  const pinned = pinnedAt === index
  const setPinned = (value: boolean | ((was: boolean) => boolean)) =>
    setPinnedAt((at) => ((typeof value === 'function' ? value(at === index) : value) ? index : null))
  const [hovered, setHovered] = useState(false)
  const [focusedWithin, setFocusedWithin] = useState(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const lastPointerType = useRef<string | undefined>(undefined)
  const container = useRef<HTMLDivElement>(null)
  const current = TOUR_STEPS[index]
  const open = pinned || hovered || focusedWithin

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  const cancelClose = () => clearTimeout(closeTimer.current)
  const scheduleHoverClose = () => {
    cancelClose()
    closeTimer.current = setTimeout(() => {
      setHovered(false)
      // Moving off with the pointer must not leave keyboard focus parked in the bar.
      const active = document.activeElement
      if (active instanceof HTMLElement && container.current?.contains(active)) active.blur()
    }, 300)
  }

  return (
    <div
      ref={container}
      data-tour-overlay
      // A dialog on the page hides everything outside it from screen readers, except live regions.
      aria-live="off"
      className={`pointer-events-auto fixed bottom-0 left-1/2 ${TOUR_TOP_Z_CLASS} -translate-x-1/2`}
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
        className={`relative ${TOUR_TOP_Z_CLASS} rounded-t-v2-md rounded-b-none px-3 font-v2-sans text-xs whitespace-nowrap text-v2-text-secondary`}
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
        {current.chapter} · {index + 1} Of {TOUR_STEPS.length}
      </Button>
      <nav
        id="tour-step-bar"
        tabIndex={-1}
        inert={!open}
        data-tour-overlay
        aria-label="Tour Chapters"
        className={cn(
          CARD,
          TOUR_TOP_Z_CLASS,
          "absolute bottom-full left-1/2 mb-2 w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2 px-3 py-1 font-v2-sans text-v2-text shadow-v2-overlay outline-none focus-visible:ring-2 focus-visible:ring-v2-focus transition-[transform,opacity] before:absolute before:inset-x-0 before:-bottom-2 before:h-2 before:content-[''] motion-reduce:duration-[var(--motion-fast)]",
          open
            ? 'pointer-events-auto opacity-100 duration-[var(--motion-base)] ease-v2-out motion-safe:transform-[translateY(0)]'
            : 'pointer-events-none opacity-0 duration-[var(--motion-fast)] ease-v2-in motion-safe:transform-[translateY(0.75rem)]'
        )}
      >
        <div aria-hidden="true" className="mx-2 mt-2 h-1 overflow-hidden rounded-v2-xs bg-v2-surface-muted">
          <div
            className="h-full origin-left bg-v2-accent motion-safe:transition-transform motion-safe:duration-[var(--motion-base)] motion-safe:ease-v2-in-out"
            style={{ transform: `scaleX(${(index + 1) / TOUR_STEPS.length})` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1 py-1">
          <ol className="flex flex-wrap">
            {CHAPTERS.map((chapter) => (
              <li key={chapter}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="px-2 aria-[current=step]:bg-v2-hover"
                  aria-current={chapter === current.chapter ? 'step' : undefined}
                  onClick={() => onGoTo(chapterStart(chapter))}
                >
                  {chapter}
                </Button>
              </li>
            ))}
          </ol>
          <Button type="button" variant="secondary" size="sm" onClick={onEnd}>
            End Tour
          </Button>
        </div>
      </nav>
    </div>
  )
}
