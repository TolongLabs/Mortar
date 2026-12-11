import * as React from 'react'
import * as LabelPrimitive from '@radix-ui/react-label'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const labelVariants = cva([
  'font-v2-sans text-xs leading-4 font-medium text-v2-text-secondary peer-disabled:cursor-not-allowed peer-disabled:text-v2-text-muted',
  '[.flex-col:has(>_&+_:is(input:not([type=checkbox],[type=radio]),[data-slot=select-trigger],[data-slot=popover-trigger]))]:gap-y-1.5'
])

const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> & VariantProps<typeof labelVariants>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root ref={ref} className={cn(labelVariants(), className)} {...props} />
))
Label.displayName = LabelPrimitive.Root.displayName

export { Label }
