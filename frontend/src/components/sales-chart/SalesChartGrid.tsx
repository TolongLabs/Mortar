/**
 * The Sales Chart's Grid view: one table per block, top floor first, a cell per
 * unit in its state's tone. The whole chart is one tab stop; arrow keys move
 * between cells and across blocks, Enter selects. It is the chart's accessible
 * form and the fallback when the Building view cannot draw.
 */
import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { ChartUnit } from '@mortar/core'
import { cn } from '@/lib/utils'
import { STATE_LABELS } from './salesChart'
import { UNIT_FILL, UnitMark } from './unitTone'
import { UnitTooltip, type TooltipAnchor } from './UnitTooltip'

type SalesChartGridProps = {
  units: ChartUnit[]
  /** Units the active filter lights; `null` when no filter is on. */
  lit: ReadonlySet<string> | null
  selected: string | null
  onSelect: (unit: ChartUnit) => void
}

interface BlockGrid {
  block: string
  unitLabels: string[]
  /** Rows top floor first; each row's cells unit 1 first. */
  rows: { floorLabel: string; cells: ChartUnit[] }[]
}

const STEPS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1]
}

function toBlocks(units: ChartUnit[]): BlockGrid[] {
  const blocks = new Map<string, Map<number, ChartUnit[]>>()
  for (const unit of units) {
    const floors = blocks.get(unit.block) ?? new Map<number, ChartUnit[]>()
    const row = floors.get(unit.floor) ?? []
    row.push(unit)
    floors.set(unit.floor, row)
    blocks.set(unit.block, floors)
  }
  return [...blocks].map(([block, floors]) => {
    const rows = [...floors.entries()]
      .sort(([a], [b]) => b - a)
      .map(([, cells]) => ({ floorLabel: cells[0]!.floorLabel, cells: [...cells].sort((a, b) => a.unit - b.unit) }))
    return { block, unitLabels: rows[0]?.cells.map((cell) => cell.unitLabel) ?? [], rows }
  })
}

/** Memoised: 936 cells need not re-render when their props hold still. */
export const SalesChartGrid = memo(function SalesChartGrid({ units, lit, selected, onSelect }: SalesChartGridProps) {
  const blocks = useMemo(() => toBlocks(units), [units])
  const [focus, setFocus] = useState<string | null>(null)
  const [tooltip, setTooltip] = useState<{
    unit: ChartUnit
    anchor: TooltipAnchor
    panel: { width: number; height: number }
  } | null>(null)
  const refs = useRef(new Map<string, HTMLButtonElement>())
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const hoveredTarget = useRef<{ unit: ChartUnit; cell: HTMLButtonElement } | null>(null)
  const focusedTarget = useRef<{ unit: ChartUnit; cell: HTMLButtonElement } | null>(null)
  const unitsRef = useRef(units)
  const pointerDownRef = useRef(false)
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelClearTimer = () => {
    if (clearTimer.current) {
      clearTimeout(clearTimer.current)
      clearTimer.current = null
    }
  }

  useEffect(() => {
    unitsRef.current = units
    const codes = new Set(units.map((u) => u.code))
    if (hoveredTarget.current && !codes.has(hoveredTarget.current.unit.code)) hoveredTarget.current = null
    if (focusedTarget.current && !codes.has(focusedTarget.current.unit.code)) focusedTarget.current = null
    setTooltip((current) => (current && !codes.has(current.unit.code) ? null : current))
  }, [units])

  useEffect(() => {
    const suppress = () => {
      pointerDownRef.current = true
      cancelClearTimer()
      hoveredTarget.current = null
      focusedTarget.current = null
      setTooltip(null)
    }
    const clearDrag = () => {
      cancelClearTimer()
      hoveredTarget.current = null
      focusedTarget.current = null
      setTooltip(null)
    }
    const release = (event: PointerEvent) => {
      if ((event.buttons ?? 0) === 0) pointerDownRef.current = false
    }
    const reset = () => {
      pointerDownRef.current = false
    }
    window.addEventListener('pointerdown', suppress, true)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', reset)
    window.addEventListener('blur', reset)
    window.addEventListener('dragstart', clearDrag, true)
    return () => {
      cancelClearTimer()
      window.removeEventListener('pointerdown', suppress, true)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', reset)
      window.removeEventListener('blur', reset)
      window.removeEventListener('dragstart', clearDrag, true)
    }
  }, [])

  // A focused unit that left the layout (settings changed) falls back to the first cell.
  const known = focus !== null && units.some((u) => u.code === focus)
  const focusCode = (known ? focus : null) ?? blocks[0]?.rows[0]?.cells[0]?.code ?? null

  const showTooltip = (unit: ChartUnit, cell: HTMLButtonElement) => {
    const container = scrollRef.current
    if (!container) return
    const cellRect = cell.getBoundingClientRect()
    const boxRect = container.getBoundingClientRect()
    setTooltip({
      unit,
      anchor: {
        x: cellRect.left - boxRect.left + cellRect.width / 2,
        top: cellRect.top - boxRect.top,
        bottom: cellRect.bottom - boxRect.top
      },
      panel: {
        width: container.clientWidth || boxRect.width,
        height: container.clientHeight || boxRect.height
      }
    })
  }

  // Leaving one cell for the next crosses a 2px gap; wait a beat before clearing so the tooltip does not blink.
  const scheduleClearPointerTooltip = (code: string) => {
    if (hoveredTarget.current?.unit.code !== code) return
    cancelClearTimer()
    clearTimer.current = setTimeout(() => {
      hoveredTarget.current = null
      const activeFocus = focusedTarget.current
      if (activeFocus && !pointerDownRef.current && document.activeElement === activeFocus.cell) {
        const live = unitsRef.current.find((u) => u.code === activeFocus.unit.code)
        if (live) {
          showTooltip(live, activeFocus.cell)
          return
        }
      }
      setTooltip(null)
    }, 150)
  }

  const handleScroll = () => {
    const active = hoveredTarget.current ?? focusedTarget.current
    const container = scrollRef.current
    if (!active || !container) {
      setTooltip(null)
      return
    }
    const live = unitsRef.current.find((u) => u.code === active.unit.code)
    if (!live) {
      if (hoveredTarget.current?.unit.code === active.unit.code) hoveredTarget.current = null
      if (focusedTarget.current?.unit.code === active.unit.code) focusedTarget.current = null
      setTooltip(null)
      return
    }
    const cellRect = active.cell.getBoundingClientRect()
    const boxRect = container.getBoundingClientRect()
    const top = cellRect.top - boxRect.top
    const bottom = cellRect.bottom - boxRect.top
    const left = cellRect.left - boxRect.left
    const right = cellRect.right - boxRect.left
    const width = container.clientWidth || boxRect.width
    const height = container.clientHeight || boxRect.height
    if (bottom < 0 || top > height || right < 0 || left > width) {
      setTooltip(null)
      return
    }
    setTooltip({
      unit: live,
      anchor: { x: left + cellRect.width / 2, top, bottom },
      panel: { width, height }
    })
  }

  const liveUnit = tooltip ? (units.find((u) => u.code === tooltip.unit.code) ?? null) : null

  const move = (b: number, r: number, c: number, event: KeyboardEvent) => {
    const delta = STEPS[event.key]
    if (!delta) return
    event.preventDefault()
    let [block, col] = [b, c + delta[1]]
    const row = r + delta[0]
    const width = (i: number) => blocks[i]?.unitLabels.length ?? 0
    if (col < 0 && block > 0) [block, col] = [block - 1, width(block - 1) - 1]
    if (col >= width(block) && block < blocks.length - 1) [block, col] = [block + 1, 0]
    const target = blocks[block]?.rows[row]?.cells[col]
    if (!target) return
    setFocus(target.code)
    refs.current.get(target.code)?.focus()
  }

  return (
    <div className="relative h-full">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex h-full items-start justify-start gap-5 overflow-auto px-6 pb-4 pt-1 @[670px]:justify-center"
      >
        {blocks.map((grid, b) => (
          <table key={grid.block} className="shrink-0 border-separate border-spacing-[2px]">
            <caption className="pb-2 text-left text-xs font-medium text-v2-text">
              Block {grid.block}
              <span className="ml-1.5 font-normal tabular-nums text-v2-text-muted">
                {grid.rows.length * grid.unitLabels.length} Units
              </span>
            </caption>
            <thead>
              <tr>
                <td>
                  <span className="sr-only">Floor</span>
                </td>
                {grid.unitLabels.map((label) => (
                  <th
                    key={label}
                    scope="col"
                    className="w-3 pb-0.5 text-center font-v2-mono text-[9px] font-normal text-v2-text-muted"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.rows.map((row, r) => (
                <tr key={row.floorLabel}>
                  <th
                    scope="row"
                    className="pr-1.5 text-right font-v2-mono text-[10px] font-normal tabular-nums text-v2-text-muted"
                  >
                    {row.floorLabel}
                  </th>
                  {row.cells.map((unit, c) => {
                    const ghost = lit !== null && !lit.has(unit.code)
                    return (
                      <td key={unit.code} className="p-0">
                        <button
                          ref={(node) => {
                            if (node) refs.current.set(unit.code, node)
                            else refs.current.delete(unit.code)
                          }}
                          type="button"
                          tabIndex={unit.code === focusCode ? 0 : -1}
                          aria-label={`${unit.code}, ${STATE_LABELS[unit.state]}`}
                          aria-current={unit.code === selected ? 'true' : undefined}
                          data-lit={lit === null ? undefined : String(!ghost)}
                          onClick={() => onSelect(unit)}
                          onFocus={(event) => {
                            setFocus(unit.code)
                            if (pointerDownRef.current) return
                            cancelClearTimer()
                            focusedTarget.current = { unit, cell: event.currentTarget }
                            showTooltip(unit, event.currentTarget)
                          }}
                          onBlur={() => {
                            if (focusedTarget.current?.unit.code !== unit.code) return
                            focusedTarget.current = null
                            const activeHover = hoveredTarget.current
                            if (activeHover && !pointerDownRef.current) {
                              const live = unitsRef.current.find((u) => u.code === activeHover.unit.code)
                              if (live) {
                                showTooltip(live, activeHover.cell)
                                return
                              }
                            }
                            setTooltip(null)
                          }}
                          onMouseEnter={(event) => {
                            if ((event.buttons ?? 0) !== 0 || pointerDownRef.current) return
                            cancelClearTimer()
                            hoveredTarget.current = { unit, cell: event.currentTarget }
                            showTooltip(unit, event.currentTarget)
                          }}
                          onMouseLeave={() => scheduleClearPointerTooltip(unit.code)}
                          onKeyDown={(event) => move(b, r, c, event)}
                          className={cn(
                            'flex size-3 items-center justify-center rounded-[2px] outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-v2-focus',
                            ghost ? 'bg-v2-surface-muted' : UNIT_FILL[unit.state],
                            unit.code === selected && 'ring-2 ring-v2-text ring-offset-1 ring-offset-v2-surface'
                          )}
                        >
                          {!ghost && <UnitMark state={unit.state} className="max-w-1" />}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
        {blocks.length > 1 ? (
          <p className="sticky left-0 self-end text-xs text-v2-text-muted sm:hidden">Swipe Sideways For More Blocks.</p>
        ) : null}
      </div>
      {tooltip && liveUnit ? <UnitTooltip unit={liveUnit} anchor={tooltip.anchor} panel={tooltip.panel} /> : null}
    </div>
  )
})
