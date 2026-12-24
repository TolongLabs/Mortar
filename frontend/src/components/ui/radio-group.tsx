import * as React from 'react'
import { CircleIcon } from 'lucide-react'
import { RadioGroup as RadioGroupPrimitive } from 'radix-ui'

import { cn } from '@/lib/utils'

function RadioGroup({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return <RadioGroupPrimitive.Root data-slot="radio-group" className={cn('grid gap-3', className)} {...props} />
}

function RadioGroupItem({ className, children, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        'aspect-square size-[18px] shrink-0 rounded-full border border-v2-strong bg-v2-surface motion-safe:transition-colors',
        'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus!',
        'data-[state=checked]:border-v2-primary',
        'disabled:cursor-not-allowed disabled:data-[state]:border-v2-hairline disabled:data-[state]:bg-v2-hover',
        'disabled:[&+label,&+input[aria-hidden=true]+label,label:has(>&)]:text-v2-text-muted',
        className
      )}
      {...props}
    >
      {children}
      <RadioGroupPrimitive.Indicator
        data-slot="radio-group-indicator"
        // Always there, so the dot fades in on a press and stands still on first load.
        forceMount
        className="relative flex items-center justify-center ease-[var(--ease-out)] data-[state=unchecked]:opacity-0 motion-safe:data-[state=checked]:transition-opacity data-[state=checked]:duration-[var(--motion-fast)]"
      >
        <CircleIcon className="absolute top-1/2 left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-v2-primary stroke-none" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  )
}

export { RadioGroup, RadioGroupItem }
