import * as React from 'react'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'

import { cn } from '@/lib/utils'

const TooltipProvider = TooltipPrimitive.Provider

const Tooltip = ({ delayDuration = 300, ...props }: React.ComponentProps<typeof TooltipPrimitive.Root>) => (
  <TooltipPrimitive.Root delayDuration={delayDuration} {...props} />
)

const TooltipTrigger = TooltipPrimitive.Trigger

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, children, sideOffset = 4, ...props }, ref) => {
  const arrow = <TooltipPrimitive.Arrow width={10} height={6} className="fill-v2-inverse" />

  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        ref={ref}
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          'z-[100] whitespace-nowrap rounded-v2-sm bg-v2-inverse px-3 py-2 font-v2-sans text-[13px] font-normal leading-[18px] text-v2-on-primary motion-safe:animate-in motion-safe:fade-in-0 motion-safe:[animation-duration:var(--motion-base)] motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0',
          className
        )}
        {...props}
      >
        {props.asChild && React.isValidElement<{ children?: React.ReactNode }>(children) ? (
          React.cloneElement(children, undefined, children.props.children, arrow)
        ) : (
          <>
            {children}
            {arrow}
          </>
        )}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
})
TooltipContent.displayName = TooltipPrimitive.Content.displayName

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
