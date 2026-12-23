/** Today's cards once the chat has started: one button above it, and the panel that opens them again. */
import { useRef, useState } from 'react'
import { useIsDesktop } from '@/components/layout/AppSidebar'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { QueueCards } from './QueueCards'
import type { useBrief } from './useBrief'
import type { useQueue } from './useQueue'

export function TodayPanel(props: { brief: ReturnType<typeof useBrief>; queue: ReturnType<typeof useQueue> }) {
  const { queue } = props
  const desktop = useIsDesktop()
  const [open, setOpen] = useState(false)
  const from = useRef<HTMLElement>(null)
  return (
    <div className="flex shrink-0 justify-end px-4 pb-1 pt-3 lg:px-6">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-haspopup="dialog"
        aria-expanded={open}
        // The press moves no focus, so a question being typed has it back when the panel closes.
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          const { activeElement, body } = document
          from.current = activeElement === body ? e.currentTarget : (activeElement as HTMLElement)
          setOpen(true)
        }}
        className="-mr-3 text-[13px] tabular-nums text-v2-text-secondary hover:text-v2-text"
      >
        Needs You Today{queue && ` (${queue.actions.length + queue.tasks.length})`}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side={desktop ? 'right' : 'bottom'}
          aria-describedby={undefined}
          // The foot leaves the Guided Tour button its corner.
          className="gap-4 bg-v2-shell p-4 pb-20"
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            ;(e.currentTarget as HTMLElement).focus()
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            from.current?.focus({ preventScroll: true })
          }}
        >
          <SheetTitle className="flex h-9 shrink-0 items-center px-2">Today</SheetTitle>
          <QueueCards {...props} queueFirst />
        </SheetContent>
      </Sheet>
    </div>
  )
}
