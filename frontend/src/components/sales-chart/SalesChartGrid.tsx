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
  onHover: (unit: ChartUnit | null) => void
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

/** Memoised: hovering re-renders the page, and 936 cells need not follow when their props hold still. */
export const SalesChartGrid = memo(function SalesChartGrid({
  units,
  lit,
  selected,
  onSelect,
  onHover
}: SalesChartGridProps) {
  const blocks = useMemo(() => toBlocks(units), [units])
  const [focus, setFocus] = useState<string | null>(null)
  const [tooltip, setTooltip] = useState<{
    unit: ChartUnit
    anchor: TooltipAnchor
    panel: { width: number; height: number }
  } | null>(null)
  const refs = useRef(new Map<string, HTMLButtonElement>())
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const activeTarget = useRef<{ unit: ChartUnit; cell: HTMLButtonElement } | null>(null)
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => void (clearTimer.current && clearTimeout(clearTimer.current)), [])

  // A focused unit that left the layout (settings changed) falls back to the first cell.
  const known = focus !== null && units.some((u) => u.code === focus)
  const focusCode = (known ? focus : null) ?? blocks[0]?.rows[0]?.cells[0]?.code ?? null

  const showTooltip = (unit: ChartUnit, cell: HTMLButtonElement) => {
    if (clearTimer.current) {
      clearTimeout(clearTimer.current)
      clearTimer.current = null
    }
    activeTarget.current = { unit, cell }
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
  const scheduleClearTooltip = () => {
    if (clearTimer.current) clearTimeout(clearTimer.current)
    clearTimer.current = setTimeout(() => {
      activeTarget.current = null
      setTooltip(null)
    }, 150)
  }

  const handleScroll = () => {
    const active = activeTarget.current
    const container = scrollRef.current
    if (!active || !container) {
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
      unit: active.unit,
      anchor: { x: left + cellRect.width / 2, top, bottom },
      panel: { width, height }
    })
  }

  const liveUnit = tooltip ? (units.find((u) => u.code === tooltip.unit.code) ?? tooltip.unit) : null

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
      <div ref={scrollRef} onScroll={handleScroll} className="flex h-full gap-8 overflow-auto p-4">
        {blocks.map((grid, b) => (
          <table key={grid.block} className="shrink-0 border-separate border-spacing-[2px]">
            <caption className="pb-2 text-left text-xs font-semibold text-foreground">
              Block {grid.block}
              <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">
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
                    className="w-[18px] pb-0.5 text-center font-mono text-[9px] font-normal text-muted-foreground"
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
                    className="pr-1.5 text-right font-mono text-[10px] font-normal tabular-nums text-muted-foreground"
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
                            onHover(unit)
                            showTooltip(unit, event.currentTarget)
                          }}
                          onBlur={() => {
                            onHover(null)
                            scheduleClearTooltip()
                          }}
                          onMouseEnter={(event) => {
                            onHover(unit)
                            showTooltip(unit, event.currentTarget)
                          }}
                          onMouseLeave={() => {
                            onHover(null)
                            scheduleClearTooltip()
                          }}
                          onKeyDown={(event) => move(b, r, c, event)}
                          className={cn(
                            'flex size-[18px] items-center justify-center rounded-[3px] outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-ring',
                            ghost ? 'bg-muted' : UNIT_FILL[unit.state],
                            unit.code === selected && 'ring-2 ring-foreground ring-offset-1 ring-offset-card'
                          )}
                        >
                          {!ghost && <UnitMark state={unit.state} />}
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
          <p className="sticky left-0 self-end text-xs text-muted-foreground sm:hidden">
            Swipe Sideways For More Blocks.
          </p>
        ) : null}
      </div>
      {tooltip && liveUnit ? <UnitTooltip unit={liveUnit} anchor={tooltip.anchor} panel={tooltip.panel} /> : null}
    </div>
  )
})
