/** Today's lists in a panel: the button over a started chat that opens it, and every row in it. */
import { useRef, useState, type MouseEvent } from 'react'
import { useIsDesktop } from '@/components/layout/AppSidebar'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { Count, TodayLists } from './QueueCards'
import type { Today, TodayRow } from './useToday'

/** The list the panel was opened from, which it starts with. */
export type Lead = 'waiting' | 'needsYou'

/** Whether the panel is open, and what opens it. */
export function useTodayPanel() {
  const [open, setOpen] = useState(false)
  const [lead, setLead] = useState<Lead>('needsYou')
  const from = useRef<HTMLElement>(null)
  return {
    open,
    setOpen,
    lead,
    from,
    /** Makes a button open the panel on its list. */
    opens: (list: Lead) => ({
      type: 'button' as const,
      'aria-haspopup': 'dialog' as const,
      'aria-expanded': open,
      // The press moves no focus, so a question being typed has it back when the panel closes.
      onMouseDown: (e: MouseEvent) => e.preventDefault(),
      onClick: (e: MouseEvent<HTMLElement>) => {
        const { activeElement, body } = document
        from.current = activeElement === body ? e.currentTarget : (activeElement as HTMLElement)
        setLead(list)
        setOpen(true)
      }
    })
  }
}

export type TodayPanelState = ReturnType<typeof useTodayPanel>

export function TodayPanel({
  panel: { open, setOpen, lead, from, opens },
  today,
  onRow,
  className
}: {
  panel: TodayPanelState
  today: Today
  onRow: (row: TodayRow) => void
  className: string
}) {
  const desktop = useIsDesktop()
  return (
    <div className={className}>
      <Button {...opens('needsYou')} variant="raised" className="gap-2 pl-4 pr-1.5 text-[13px]">
        Needs You Today
        {today.needsYou && <Count>{today.needsYou.length}</Count>}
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
          <TodayLists today={today} lead={lead} onRow={onRow} />
        </SheetContent>
      </Sheet>
    </div>
  )
}
