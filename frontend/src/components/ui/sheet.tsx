/**
 * Sheet: a Dialog anchored to one edge of the screen, or floating above the
 * bottom edge, for looking into a row without leaving the list. Same surface, overlay and focus trap as Dialog:
 * a solid surface with the shared scrim behind it.
 */

import * as React from 'react'
import { X } from 'lucide-react'
import { Dialog as SheetPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

const Sheet = SheetPrimitive.Root

const SheetTrigger = SheetPrimitive.Trigger

const SheetClose = SheetPrimitive.Close

const SheetPortal = SheetPrimitive.Portal

function SheetOverlay({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      className={cn(
        // z-[70] sits above AppSidebar (z-[60]) and AppNav (z-50), as Dialog does.
        'fixed inset-0 z-[70] bg-v2-overlay-modal backdrop-blur-[6px] motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=open]:fade-in-0',
        className
      )}
      {...props}
    />
  )
}

const SIDE_STYLES = {
  right:
    'inset-y-0 right-0 h-full w-[calc(100vw-2rem)] max-w-[440px] gap-4 rounded-l-v2-xl p-2 motion-safe:data-[state=closed]:slide-out-to-right motion-safe:data-[state=open]:slide-in-from-right',
  left: 'inset-y-0 left-0 h-full w-[calc(100vw-2rem)] max-w-[440px] gap-4 rounded-r-v2-xl p-2 motion-safe:data-[state=closed]:slide-out-to-left motion-safe:data-[state=open]:slide-in-from-left',
  bottom:
    'inset-x-0 bottom-0 max-h-[85vh] gap-5 rounded-v2-xl p-6 motion-safe:data-[state=closed]:slide-out-to-bottom motion-safe:data-[state=open]:slide-in-from-bottom',
  // The case panel: a card centred in the middle of the screen, as tall as its
  // content and at most 16px in from every edge (auto margins, no transform, so
  // the rise animation cannot fight the centring). It rises from below where
  // motion is welcome and only fades under reduced motion.
  floating:
    'inset-4 m-auto h-fit max-h-[calc(100dvh-2rem)] max-w-[720px] gap-5 rounded-v2-xl p-6 data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 motion-safe:data-[state=closed]:slide-out-to-bottom motion-safe:data-[state=open]:slide-in-from-bottom'
} as const

function SheetContent({
  className,
  children,
  side = 'right',
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & { side?: keyof typeof SIDE_STYLES }) {
  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        data-side={side}
        className={cn(
          'fixed z-[71] flex flex-col overflow-y-auto border border-v2-hairline bg-v2-surface font-v2-sans text-v2-text outline-none shadow-v2-overlay duration-[var(--motion-slow)] data-[state=open]:animate-in data-[state=closed]:animate-out',
          SIDE_STYLES[side],
          className
        )}
        {...props}
      >
        {children}
        <SheetPrimitive.Close className="absolute right-4 top-4 flex size-9 items-center justify-center rounded-full text-v2-text-muted transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover hover:text-v2-text focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus disabled:pointer-events-none">
          <X className="size-5" />
          <span className="sr-only">Close</span>
        </SheetPrimitive.Close>
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-1.5 pr-8', className)} {...props} />
}

function SheetFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('mt-auto flex flex-wrap justify-end gap-2', className)} {...props} />
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      className={cn('text-[17px] font-medium leading-6 tracking-[-0.17px] text-v2-text', className)}
      {...props}
    />
  )
}

function SheetDescription({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      className={cn('text-[15px] font-normal leading-[22px] text-v2-text-secondary', className)}
      {...props}
    />
  )
}

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription }
