'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * A table wider than its container cuts column headers mid-word on a phone
 * with no hint that there is more to scroll to (issue L10). This tracks
 * whether the container can still scroll right and, only then, paints a
 * subtle fade over the cut-off edge; it clears itself once nothing overflows
 * (desktop widths) or the reader has scrolled all the way to the end.
 */
function useRightScrollCue() {
  const ref = React.useRef<HTMLDivElement>(null)
  const [canScrollRight, setCanScrollRight] = React.useState(false)

  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    // A hairline of slack absorbs sub-pixel rounding so the cue does not
    // flicker right at the fully-scrolled edge.
    const update = () => setCanScrollRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 1)
    update()
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    resizeObserver?.observe(el)
    el.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      resizeObserver?.disconnect()
      el.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])

  return [ref, canScrollRight] as const
}

// DESIGN.md bans painted gradients anywhere in the app shell, so the cue is a
// mask, not a gradient fill: it adds no colour of its own, it only fades the
// real, already-rendered edge toward transparent, which reads correctly over
// whatever surface the table happens to sit on (a card, a dialog, the page).
const RIGHT_FADE_MASK = 'linear-gradient(to right, black calc(100% - 32px), transparent)'

function Table({ className, ...props }: React.ComponentProps<'table'>) {
  const [containerRef, canScrollRight] = useRightScrollCue()
  return (
    <div
      ref={containerRef}
      data-slot="table-container"
      data-scroll-fade={canScrollRight ? 'right' : undefined}
      className="relative w-full overflow-x-auto"
      style={canScrollRight ? { maskImage: RIGHT_FADE_MASK, WebkitMaskImage: RIGHT_FADE_MASK } : undefined}
    >
      <table data-slot="table" className={cn('w-full caption-bottom font-v2-sans text-sm', className)} {...props} />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  return <thead data-slot="table-header" className={className} {...props} />
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return <tbody data-slot="table-body" className={cn('[&_tr:last-child]:border-0', className)} {...props} />
}

function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn('bg-v2-surface-muted font-medium [&>tr]:last:border-b-0', className)}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        'h-12 border-b border-v2-hairline motion-safe:transition-colors motion-safe:duration-[var(--motion-fast)] in-[tbody]:hover:bg-v2-hover',
        'in-[thead]:h-10 in-[thead]:border-0 in-[thead]:bg-v2-surface-muted in-[thead]:hover:bg-v2-surface-muted in-[thead]:[clip-path:inset(0_round_var(--radius-v2-sm))]',
        'data-[state=selected]:bg-v2-tint-lavender data-[state=selected]:shadow-[inset_2px_0_0_var(--v2-data-purple)]',
        'aria-selected:bg-v2-tint-lavender aria-selected:shadow-[inset_2px_0_0_var(--v2-data-purple)]',
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        'px-4 text-left align-middle text-xs font-medium whitespace-nowrap text-v2-text-muted first:rounded-l-v2-sm last:rounded-r-v2-sm [&>[role=checkbox]]:translate-y-[2px]',
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        'px-4 py-2 align-middle text-sm whitespace-nowrap text-v2-text [&>[role=checkbox]]:translate-y-[2px]',
        className
      )}
      {...props}
    />
  )
}

function TableCaption({ className, ...props }: React.ComponentProps<'caption'>) {
  return <caption data-slot="table-caption" className={cn('mt-4 text-xs text-v2-text-muted', className)} {...props} />
}

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption }
