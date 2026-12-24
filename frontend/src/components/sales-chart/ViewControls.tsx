import { useId, useState, type ReactNode, type Ref } from 'react'
import { CircleHelp, Maximize2, Minimize2, Minus, Plus, RotateCcw } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PILL_OPTION, SlidingPill } from '@/components/ui/tabs'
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

export const CHART_KEY_HINT =
  'shrink-0 rounded-v2-xs bg-v2-surface-muted px-1 py-0.5 font-v2-mono text-[12px] leading-4 text-v2-text-secondary'

export function Segmented<T extends string | null>({
  label,
  options,
  value,
  onPick,
  glass = true,
  toolbar = false,
  touch = false,
  className,
  ref
}: {
  label: string
  options: readonly { id: T; label: string; accessibleLabel?: string; disabled?: boolean }[]
  value: T
  onPick: (id: T) => void
  glass?: boolean
  toolbar?: boolean
  /** 44 px options, for a finger. */
  touch?: boolean
  className?: string
  ref?: Ref<HTMLDivElement>
}) {
  const pill = useId()
  return (
    <div
      ref={ref}
      role="group"
      data-tour={label === 'Chart view' ? 'sales-chart-view' : undefined}
      aria-label={label}
      className={cn(
        'isolate inline-flex shrink-0 items-center p-0.5',
        glass ? BUILDING_OVERLAY_GLASS : 'rounded-full bg-v2-surface-muted',
        toolbar && 'h-10',
        className
      )}
    >
      {options.map((option) => (
        <button
          key={String(option.id)}
          type="button"
          aria-label={option.accessibleLabel}
          aria-pressed={value === option.id}
          disabled={option.disabled}
          onClick={() => onPick(option.id)}
          className={cn(
            PILL_OPTION,
            'min-w-8 shrink-0 rounded-full! px-4',
            toolbar && 'h-[34px]',
            touch && 'h-11',
            value === option.id ? 'text-v2-text' : 'text-v2-text-secondary hover:text-v2-text'
          )}
        >
          {value === option.id && <SlidingPill id={pill} chosen={value} className="rounded-full" />}
          {option.label}
        </button>
      ))}
    </div>
  )
}

function ControlButton({
  label,
  shortcut,
  expanded,
  onClick,
  children
}: {
  label: string
  shortcut?: string
  expanded?: boolean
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
          className={cn(ROUND_CONTROL, expanded && 'size-[38px]')}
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
  inToolbar = false,
  children
}: {
  expanded: boolean
  onToggleExpanded: () => void
  inToolbar?: boolean
  children: ReactNode
}) {
  const [helpOpen, setHelpOpen] = useState(false)
  const helpButton = (
    <button type="button" aria-label="Sales Chart Help" className={cn(ROUND_CONTROL, expanded && 'size-[38px]')}>
      <CircleHelp aria-hidden="true" className={expanded ? 'size-5' : 'size-4'} />
    </button>
  )
  return (
    <div
      className={cn(
        'flex shrink-0 items-center gap-2',
        !inToolbar && 'absolute right-4 top-4 z-10',
        expanded && !inToolbar && 'top-6 right-[calc(var(--sales-drawer)+1.5rem)]'
      )}
    >
      {expanded ? (
        <Popover>
          <PopoverTrigger asChild>{helpButton}</PopoverTrigger>
          <PopoverContent
            align="end"
            aria-label="Sales Chart Help"
            className="max-h-[65dvh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-v2-md bg-v2-surface text-v2-text shadow-v2-card motion-reduce:animate-none"
          >
            {children}
          </PopoverContent>
        </Popover>
      ) : (
        <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
          <DialogTrigger asChild>{helpButton}</DialogTrigger>
          <DialogContent aria-label="Sales Chart Help">
            <DialogTitle className="sr-only">Sales Chart Help</DialogTitle>
            <DialogDescription className="sr-only">Help for the Sales Chart.</DialogDescription>
            {children}
          </DialogContent>
        </Dialog>
      )}
      {expanded ? (
        <button
          type="button"
          aria-label="Collapse"
          aria-keyshortcuts="Escape"
          onClick={onToggleExpanded}
          className={cn(
            BUILDING_OVERLAY_GLASS,
            CHART_FOCUS,
            'flex h-10 items-center gap-2 px-4 text-[12px] font-medium hover:bg-v2-surface',
            inToolbar && '@max-[900px]:px-2.5'
          )}
        >
          <Minimize2 aria-hidden="true" className="size-4" />
          Collapse
          <kbd aria-hidden="true" className={CHART_KEY_HINT}>
            Esc
          </kbd>
        </button>
      ) : (
        <TooltipProvider>
          <ControlButton label="Expand" shortcut="F" onClick={onToggleExpanded}>
            <Maximize2 aria-hidden="true" className="size-4" />
          </ControlButton>
        </TooltipProvider>
      )}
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
          // 56 px up, not the frame's 24, so the window-pinned tour button in the corner never covers Reset View.
          expanded && 'bottom-14 right-[calc(var(--sales-drawer,0px)+1.5rem)]'
        )}
      >
        <ControlButton label="Zoom In" expanded={expanded} onClick={() => onZoom(ZOOM_STEP)}>
          <Plus aria-hidden="true" className="size-4" />
        </ControlButton>
        <ControlButton label="Zoom Out" expanded={expanded} onClick={() => onZoom(1 / ZOOM_STEP)}>
          <Minus aria-hidden="true" className="size-4" />
        </ControlButton>
        <ControlButton label="Reset View" expanded={expanded} onClick={onReset}>
          <RotateCcw aria-hidden="true" className="size-4" />
        </ControlButton>
      </div>
    </TooltipProvider>
  )
}
