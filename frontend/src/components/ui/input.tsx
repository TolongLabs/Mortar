import * as React from 'react'

import { cn } from '@/lib/utils'

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'v2-body flex h-10 w-full rounded-v2-sm border border-v2-strong bg-v2-surface px-3 py-1 text-v2-text placeholder:text-v2-text-muted',
          'outline-none focus-visible:border-v2-focus focus-visible:shadow-[inset_0_0_0_1px_var(--v2-focus)] aria-invalid:border-v2-danger-fg aria-invalid:focus-visible:shadow-[inset_0_0_0_1px_var(--v2-danger-fg)]',
          'disabled:cursor-not-allowed disabled:border-v2-hairline disabled:bg-v2-hover disabled:text-v2-text-muted',
          'file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-v2-text motion-safe:transition-colors motion-safe:duration-[var(--motion-fast)]',
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = 'Input'

export { Input }
