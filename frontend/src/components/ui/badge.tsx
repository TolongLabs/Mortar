import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center rounded-v2-xs border px-2 py-0.5 text-xs font-medium transition-colors duration-[var(--motion-fast)] focus:outline-none',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-v2-neutral-bg text-v2-neutral-fg',
        secondary: 'border-transparent bg-v2-surface-muted text-v2-text-muted',
        destructive: 'border-transparent bg-v2-danger-bg text-v2-danger-fg',
        outline: 'border-v2-hairline text-v2-text'
      }
    },
    defaultVariants: {
      variant: 'default'
    }
  }
)

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
