/**
 * The bookings table's last column: is anyone already chasing this booking?
 *
 * - An open task shows as Task Open, with what, when and who on hover.
 * - With none for this step, any open tasks on other steps show as plain text.
 * - With none at all, the cell shows the empty-value mark. Create Tasks on the
 *   action island is the one way to add tasks from the table.
 */

import type { Task } from '@mortar/core'
import { formatDate } from '@/components/case/format'
import { StatusPill } from '@/components/ui/status-pill'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

export function TaskCell({ openTask, otherOpen = 0 }: { openTask: Task | null; otherOpen?: number }) {
  if (!openTask) {
    if (otherOpen > 0) {
      return (
        <span className="text-[13px] text-muted-foreground">
          {otherOpen} Other {otherOpen === 1 ? 'Task' : 'Tasks'} Open
        </span>
      )
    }
    return <span className="text-[13px] text-muted-foreground">—</span>
  }

  const detail = `${openTask.title} · Due ${formatDate(openTask.dueOn)} · ${openTask.ownerName}`
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* The pill itself stays 22px (DESIGN.md Status Pill anatomy); padding
              on the trigger, not the pill, gets the tap target to 24px+ (issue L10). */}
          <button
            type="button"
            aria-label={`Task Open: ${detail}`}
            className="inline-flex cursor-default rounded-sm p-0.5 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus"
          >
            <StatusPill tone="info">Task Open</StatusPill>
          </button>
        </TooltipTrigger>
        <TooltipContent side="top">{detail}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
