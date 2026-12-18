/**
 * The case's action panel: Record An Update or Paste A Message in
 * the floating case panel, over the case they belong to. The page owns which
 * one is open and passes the form in as children; closing returns
 * focus to the button that opened it.
 */

import type { ReactNode } from 'react'
import type { Booking } from '@mortar/core'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'

export type CaseAction = 'record' | 'message'

const TITLES: Record<CaseAction, string> = {
  record: 'Record An Update',
  message: 'Paste A Message'
}

export function CaseActionSheet({
  action,
  booking,
  onClose,
  closeBlocked = false,
  opener,
  children
}: {
  action: CaseAction | null
  booking: Booking
  onClose: () => void
  /** While the form inside is saving or being read, every close request is refused. */
  closeBlocked?: boolean
  /** The button that opened the panel; focus returns there on close (there is no Sheet trigger). */
  opener?: () => HTMLElement | null
  children: ReactNode
}) {
  return (
    <Sheet open={action !== null} onOpenChange={(open) => (open || closeBlocked ? undefined : onClose())}>
      {action ? (
        <SheetContent
          side="floating"
          className="gap-5 p-4 md:p-6"
          onEscapeKeyDown={(event) => {
            if (closeBlocked) event.preventDefault()
          }}
          onPointerDownOutside={(event) => {
            if (closeBlocked) event.preventDefault()
          }}
          onInteractOutside={(event) => {
            if (closeBlocked) event.preventDefault()
          }}
          onCloseAutoFocus={(event) => {
            const target = opener?.()
            if (!target) return
            event.preventDefault()
            target.focus()
          }}
        >
          <SheetHeader>
            <SheetTitle className="text-base leading-6">{TITLES[action]}</SheetTitle>
            <SheetDescription className="text-[13px] leading-[18px]">
              <span className="font-v2-mono font-medium text-v2-text">{booking.unit}</span> · {booking.buyer.name}
            </SheetDescription>
          </SheetHeader>
          {children}
        </SheetContent>
      ) : null}
    </Sheet>
  )
}
