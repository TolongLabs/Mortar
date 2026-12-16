import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * A closed-by-default fold. A closed fold keeps its body out of the page, so nothing inside it takes a Tab stop
 * or a screen reader's attention. The toggle is a native button: Enter and Space open it.
 * Pass `open` and `onOpenChange` to let the page open it (a link, the guided tour); leave them out and it keeps
 * its own state, starting from `defaultOpen`.
 */
export function Disclosure({
  title,
  count,
  children,
  open: controlled,
  onOpenChange,
  defaultOpen = false,
  tour,
  className
}: {
  title: string
  /** A short count shown after the title. */
  count?: ReactNode
  children: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  defaultOpen?: boolean
  /** The Guided Tour anchor, set on the toggle. */
  tour?: string
  className?: string
}) {
  const [own, setOwn] = useState(defaultOpen)
  const id = useId()
  const open = controlled ?? own
  const toggle = () => {
    setOwn(!open)
    onOpenChange?.(!open)
  }
  return (
    <div className={cn('border-b border-v2-hairline last:border-b-0', className)}>
      <button
        type="button"
        data-tour={tour}
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
        className="flex min-h-12 w-full items-center gap-3 rounded-v2-xs py-2 text-left text-sm text-v2-text outline-none hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus"
      >
        <span className="min-w-0 flex-1">{title}</span>
        {count !== undefined && count !== null && (
          <span className="text-[13px] tabular-nums text-v2-text-secondary">{count}</span>
        )}
        <ChevronDown
          aria-hidden="true"
          className={cn('size-4 shrink-0 text-v2-text-muted motion-safe:transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div id={id} className="pb-4">
          {children}
        </div>
      )}
    </div>
  )
}
