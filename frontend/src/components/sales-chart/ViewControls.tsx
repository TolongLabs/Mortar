/**
 * Floating view controls at the bottom right of the Building view: zoom in,
 * zoom out, reset view and, on desktop when outside a unit, a toggle for the
 * right-hand details panel.
 */
import type { ReactNode } from 'react'
import { Minus, PanelRightClose, PanelRightOpen, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

const ZOOM_STEP = 1.25

export const BUILDING_OVERLAY_GLASS =
  'rounded-md border border-border bg-card/85 shadow-[var(--shadow-overlay)] backdrop-blur-md'

function ControlButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          onClick={onClick}
          className={cn(
            BUILDING_OVERLAY_GLASS,
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
          )}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="left">{label}</TooltipContent>
    </Tooltip>
  )
}

export function ViewControls({
  onZoom,
  onReset,
  railHidden,
  onToggleRail,
  showRailToggle
}: {
  /** Multiplies the view's zoom: above 1 zooms in, below 1 zooms out. */
  onZoom: (factor: number) => void
  onReset: () => void
  railHidden: boolean
  onToggleRail: () => void
  showRailToggle: boolean
}) {
  return (
    <TooltipProvider>
      <div className="absolute bottom-3 right-3 z-[2] flex flex-col gap-2">
        <ControlButton label="Zoom In" onClick={() => onZoom(ZOOM_STEP)}>
          <Plus aria-hidden="true" />
        </ControlButton>
        <ControlButton label="Zoom Out" onClick={() => onZoom(1 / ZOOM_STEP)}>
          <Minus aria-hidden="true" />
        </ControlButton>
        <ControlButton label="Reset View" onClick={onReset}>
          <RotateCcw aria-hidden="true" />
        </ControlButton>
        {showRailToggle ? (
          <ControlButton label={railHidden ? 'Show Panel' : 'Hide Panel'} onClick={onToggleRail}>
            {railHidden ? <PanelRightOpen aria-hidden="true" /> : <PanelRightClose aria-hidden="true" />}
          </ControlButton>
        ) : null}
      </div>
    </TooltipProvider>
  )
}
