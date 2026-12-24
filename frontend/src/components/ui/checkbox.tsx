import * as React from 'react'
import { CheckIcon, MinusIcon } from 'lucide-react'
import { Checkbox as CheckboxPrimitive } from 'radix-ui'

import { cn } from '@/lib/utils'

function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'peer size-[18px] shrink-0 rounded-v2-xs border border-v2-strong bg-v2-surface motion-safe:transition-colors',
        'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus!',
        'data-[state=checked]:border-transparent data-[state=checked]:bg-v2-primary data-[state=checked]:text-v2-on-primary',
        'data-[state=indeterminate]:border-transparent data-[state=indeterminate]:bg-v2-primary data-[state=indeterminate]:text-v2-on-primary',
        'disabled:cursor-not-allowed disabled:data-[state]:border-v2-hairline disabled:data-[state]:bg-v2-hover',
        'disabled:[&+label,&+input[aria-hidden=true]+label,label:has(>&)]:text-v2-text-muted',
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        // Always there, so the tick draws on a press and stands still on first load.
        forceMount
        className="grid place-content-center [clip-path:inset(0)] data-[state=unchecked]:[clip-path:inset(0_100%_0_0)] motion-safe:not-data-[state=unchecked]:transition-[clip-path] not-data-[state=unchecked]:duration-[var(--motion-fast)] ease-[var(--ease-out)] text-current data-[state=indeterminate]:before:h-0.5 data-[state=indeterminate]:before:w-2 data-[state=indeterminate]:before:bg-v2-on-primary data-[state=indeterminate]:[&>svg]:hidden"
      >
        {props.checked === 'indeterminate' ? <MinusIcon className="size-3" /> : <CheckIcon className="size-3.5" />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
