import type { ReactNode } from 'react'

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * A chart mark that names its figure on hover: wrap one bar, point or segment.
 * The chart's own accessible label still carries every figure for keyboard and
 * screen reader users, so the mark itself stays out of the tab order.
 */
export function ChartTip({ tip, children }: { tip: string; children: ReactNode }) {
  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div>{children}</div>
        </TooltipTrigger>
        <TooltipContent side="top">{tip}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
