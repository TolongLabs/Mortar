/**
 * Floating tooltip for a unit cell or 3D unit under the pointer or keyboard
 * focus. Measures its own rendered size and clamps inside the chart panel.
 */
import { createContext, useContext, useLayoutEffect, useRef, useState, type JSX } from 'react'
import type { ChartUnit } from '@mortar/core'
import { cn } from '@/lib/utils'
import { STATE_LABELS } from './salesChart'
import { UNIT_FILL } from './unitTone'

const PANEL_MARGIN = 8
export const ChartEvidenceAge = createContext<ReadonlyMap<string, number> | null>(null)

export type TooltipAnchor = { x: number; top: number; bottom: number }

/** Where the tooltip sits: centred on x, above `top`, or below `bottom` when there is no room above; always 8px inside the panel. */
export function tooltipPosition(
  anchor: TooltipAnchor,
  size: { width: number; height: number },
  panel: { width: number; height: number }
): { left: number; top: number } {
  const above = anchor.top - size.height - PANEL_MARGIN
  const preferredTop = above < PANEL_MARGIN ? anchor.bottom + PANEL_MARGIN : above
  const maxTop = Math.max(PANEL_MARGIN, panel.height - size.height - PANEL_MARGIN)
  const top = Math.min(Math.max(PANEL_MARGIN, preferredTop), maxTop)
  const maxLeft = Math.max(PANEL_MARGIN, panel.width - size.width - PANEL_MARGIN)
  const left = Math.min(Math.max(PANEL_MARGIN, anchor.x - size.width / 2), maxLeft)
  return { left, top }
}

export function UnitTooltip({
  unit,
  anchor,
  panel
}: {
  unit: ChartUnit
  anchor: TooltipAnchor
  panel: { width: number; height: number }
}): JSX.Element {
  const evidenceAge = useContext(ChartEvidenceAge)?.get(unit.bookingId ?? '')
  const ref = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    const width = rect.width || node.offsetWidth
    const height = rect.height || node.offsetHeight
    setSize((current) => (current.width === width && current.height === height ? current : { width, height }))
  }, [unit.code, unit.state, unit.heldBy, panel.width, evidenceAge])

  const pos = tooltipPosition(anchor, size, panel)
  const maxWidth = panel.width > 0 ? Math.max(0, panel.width - PANEL_MARGIN * 2) : undefined

  return (
    <div
      ref={ref}
      role="tooltip"
      style={{ left: pos.left, top: pos.top, maxWidth }}
      className="pointer-events-none absolute z-[5] rounded-v2-sm bg-v2-inverse px-3 py-1.5 text-v2-on-primary shadow-v2-card"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="font-v2-mono text-[12px] font-medium">{unit.code}</span>
        <span className="flex items-center gap-1.5 text-xs font-medium">
          <span aria-hidden="true" className={cn('size-2 rounded-full', UNIT_FILL[unit.state])} />
          {STATE_LABELS[unit.state]}
        </span>
        <p className="break-words text-[12px] opacity-80">
          {unit.state === 'needs_action' && evidenceAge !== undefined
            ? `No update for ${evidenceAge} ${evidenceAge === 1 ? 'day' : 'days'}`
            : unit.state === 'available' || unit.heldBy === null
              ? 'No Booking Holds This Unit'
              : `${unit.heldBy}’s Desk`}
        </p>
      </div>
    </div>
  )
}
