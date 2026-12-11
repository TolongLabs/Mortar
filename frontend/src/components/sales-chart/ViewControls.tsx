import type { ReactNode } from 'react'
import { CircleHelp, Maximize2, Minimize2, Minus, Plus, RotateCcw } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

const ZOOM_STEP = 1.25

export const BUILDING_OVERLAY_GLASS =
  'rounded-full border border-v2-glass-edge bg-v2-glass-float shadow-v2-glass backdrop-blur-md'
export const CHART_FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-v2-focus focus-visible:ring-offset-2'
const ROUND_CONTROL = cn(
  BUILDING_OVERLAY_GLASS,
  CHART_FOCUS,
  'grid size-9 shrink-0 place-items-center text-v2-text hover:bg-v2-surface'
)

export function Segmented<T extends string | null>({
  label,
  options,
  value,
  onPick,
  glass = true
}: {
  label: string
  options: readonly { id: T; label: string; accessibleLabel?: string; disabled?: boolean }[]
  value: T
  onPick: (id: T) => void
  glass?: boolean
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('inline-flex p-0.5', glass ? BUILDING_OVERLAY_GLASS : 'rounded-full bg-v2-surface-muted')}
    >
      {options.map((option) => (
        <button
          key={option.label}
          type="button"
          aria-label={option.accessibleLabel}
          aria-pressed={value === option.id}
          disabled={option.disabled}
          onClick={() => onPick(option.id)}
          className={cn(
            CHART_FOCUS,
            'h-7 min-w-8 rounded-full px-2.5 text-[12px] font-medium hover:text-v2-text disabled:opacity-50',
            value === option.id ? 'bg-v2-hover text-v2-text shadow-v2-card' : 'text-v2-text-secondary'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function ControlButton({
  label,
  shortcut,
  onClick,
  children
}: {
  label: string
  shortcut?: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-keyshortcuts={shortcut}
          onClick={onClick}
          className={ROUND_CONTROL}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent className="rounded-full bg-v2-inverse text-v2-on-primary">
        {shortcut ? `${label} (${shortcut === 'Escape' ? 'Esc' : shortcut})` : label}
      </TooltipContent>
    </Tooltip>
  )
}

export function ChartActions({
  expanded,
  onToggleExpanded,
  children
}: {
  expanded: boolean
  onToggleExpanded: () => void
  children: ReactNode
}) {
  return (
    <div className="absolute right-4 top-4 z-10 flex gap-2">
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" aria-label="Sales Chart Help" className={ROUND_CONTROL}>
            <CircleHelp aria-hidden="true" className="size-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label="Sales Chart Help"
          className="max-h-[65dvh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-v2-md bg-v2-surface text-v2-text shadow-v2-card motion-reduce:animate-none"
        >
          {children}
        </PopoverContent>
      </Popover>
      <TooltipProvider>
        <ControlButton
          label={expanded ? 'Collapse' : 'Expand'}
          shortcut={expanded ? 'Escape' : 'F'}
          onClick={onToggleExpanded}
        >
          {expanded ? (
            <Minimize2 aria-hidden="true" className="size-4" />
          ) : (
            <Maximize2 aria-hidden="true" className="size-4" />
          )}
        </ControlButton>
      </TooltipProvider>
    </div>
  )
}

export function ViewControls({
  onZoom,
  onReset,
  expanded
}: {
  onZoom: (factor: number) => void
  onReset: () => void
  expanded?: boolean
}) {
  return (
    <TooltipProvider>
      <div
        className={cn(
          'absolute bottom-4 right-4 z-[4] flex flex-col gap-2',
          expanded && '@[760px]:right-[calc(var(--sales-rail)+2rem)]'
        )}
      >
        <ControlButton label="Zoom In" onClick={() => onZoom(ZOOM_STEP)}>
          <Plus aria-hidden="true" className="size-4" />
        </ControlButton>
        <ControlButton label="Zoom Out" onClick={() => onZoom(1 / ZOOM_STEP)}>
          <Minus aria-hidden="true" className="size-4" />
        </ControlButton>
        <ControlButton label="Reset View" onClick={onReset}>
          <RotateCcw aria-hidden="true" className="size-4" />
        </ControlButton>
      </div>
    </TooltipProvider>
  )
}
