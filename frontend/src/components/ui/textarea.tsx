import * as React from 'react'

import { cn } from '@/lib/utils'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(
        'v2-body flex field-sizing-content min-h-16 w-full rounded-v2-sm border border-v2-strong bg-v2-surface px-3 py-2 text-v2-text placeholder:text-v2-text-muted',
        'outline-none focus-visible:border-v2-focus focus-visible:shadow-[inset_0_0_0_1px_var(--v2-focus)] aria-invalid:border-v2-danger-fg aria-invalid:focus-visible:shadow-[inset_0_0_0_1px_var(--v2-danger-fg)]',
        'disabled:cursor-not-allowed disabled:border-v2-hairline disabled:bg-v2-hover disabled:text-v2-text-muted',
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
