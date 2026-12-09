/**
 * Row selection: shared selection state, sequential bulk-save runner and
 * floating bulk-action island for tables that let a desk act on several
 * bookings at once.
 */

import { useCallback, useState, type ComponentProps, type JSX, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { ApiError } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

function isUnknownWriteError(error: unknown): boolean {
  return typeof ApiError === 'function' && error instanceof ApiError && error.status === null
}

/**
 * Runs `save` sequentially over `items`, stopping at the first failure.
 * `unknown` is true when that failure was a timeout or network error, so the
 * caller knows to refresh and ask the person to check before retrying.
 */
export async function runBulk<T>(
  items: T[],
  save: (item: T) => Promise<void>,
  onError?: (error: unknown) => void
): Promise<{ done: T[]; failed: T | null; unknown: boolean }> {
  const done: T[] = []
  for (const item of items) {
    try {
      await save(item)
      done.push(item)
    } catch (error) {
      onError?.(error)
      return { done, failed: item, unknown: isUnknownWriteError(error) }
    }
  }
  return { done, failed: null, unknown: false }
}

/** Plain-language summary when a bulk action stops partway, distinguishing ambiguous writes. */
export function bulkFailureMessage({
  verb,
  singular,
  plural,
  doneCount,
  total,
  unknown,
  reason
}: {
  verb: string
  singular: string
  plural: string
  doneCount: number
  total: number
  unknown: boolean
  reason?: string
}): string {
  const noun = doneCount === 1 ? singular : plural
  if (unknown) {
    const notTried = total - doneCount - 1
    const tail = notTried > 0 ? `, and ${notTried} not tried` : ''
    return `${verb} ${doneCount} ${noun}; the last one may or may not have gone through${tail}. Check it before trying again.`
  }
  const failed = total - doneCount
  return reason
    ? `${verb} ${doneCount} ${noun}; ${failed} not ${verb.toLowerCase()}. ${reason}`
    : `${verb} ${doneCount} ${noun}; ${failed} not ${verb.toLowerCase()}.`
}

/** Moves focus after a write to the next surviving row checkbox, falling back to the list heading. */
export function focusNextCheckboxOrHeading(
  container: HTMLElement | null,
  orderedIdsBefore: readonly string[],
  removedIds: readonly string[],
  headingId: string
): void {
  const removed = new Set(removedIds)
  const firstRemoved = orderedIdsBefore.findIndex((id) => removed.has(id))
  const after = firstRemoved >= 0 ? orderedIdsBefore.slice(firstRemoved + 1) : orderedIdsBefore
  const candidateIds = after.filter((id) => !removed.has(id))
  if (container) {
    const checkboxes = [...container.querySelectorAll<HTMLButtonElement>('[role="checkbox"][data-row-id]')]
    const byId = new Map(checkboxes.map((el) => [el.dataset.rowId, el]))
    for (const id of candidateIds) {
      const el = byId.get(id)
      if (el && !el.disabled) {
        el.focus()
        return
      }
    }
    const beforeSet = new Set(orderedIdsBefore)
    const slidIn = checkboxes.find(
      (el) => !el.disabled && el.dataset.rowId && !beforeSet.has(el.dataset.rowId) && !removed.has(el.dataset.rowId)
    )
    if (slidIn) {
      slidIn.focus()
      return
    }
  }
  document.getElementById(headingId)?.focus()
}

export function useRowSelection(): {
  selectedIds: string[]
  toggle: (id: string) => void
  /** Adds every id not yet selected when checked, removes them all when unchecked. */
  toggleAll: (ids: string[], checked: boolean) => void
  clear: () => void
} {
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const toggle = useCallback((id: string) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]))
  }, [])

  const toggleAll = useCallback((ids: string[], checked: boolean) => {
    setSelectedIds((current) => {
      if (checked) return [...new Set([...current, ...ids])]
      const toRemove = new Set(ids)
      return current.filter((id) => !toRemove.has(id))
    })
  }, [])

  const clear = useCallback(() => {
    setSelectedIds([])
  }, [])

  return { selectedIds, toggle, toggleAll, clear }
}

/** An island action button that explains why it is disabled when selected rows do not all fit it. */
export function IslandAction({
  disabledReason,
  disabled,
  children,
  ...props
}: ComponentProps<typeof Button> & { disabledReason?: string }): JSX.Element {
  if (!disabledReason) {
    return (
      <Button size="sm" variant="secondary" disabled={disabled} {...props}>
        {children}
      </Button>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* Disabled buttons have pointer-events-none, so a focusable span hosts the tooltip. */}
        <span tabIndex={0} className="inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Button size="sm" variant="secondary" disabled {...props}>
            {children}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent>{disabledReason}</TooltipContent>
    </Tooltip>
  )
}

export function SelectionIsland({
  count,
  label,
  disabled,
  onClear,
  children
}: {
  count: number
  label: string
  disabled?: boolean
  onClear: () => void
  children: ReactNode
}): JSX.Element | null {
  if (count === 0) return null

  return (
    <div
      className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-md border border-border bg-card/85 px-3 py-2 shadow-[var(--shadow-overlay)] backdrop-blur-md"
      role="region"
      aria-label={label}
    >
      <TooltipProvider delayDuration={300}>
        <span className="whitespace-nowrap pr-2 text-sm font-medium">{count} Selected</span>
        {children}
        <Button size="sm" variant="ghost" aria-label="Clear Selection" disabled={disabled} onClick={onClear}>
          <X aria-hidden="true" /> Clear Selection
        </Button>
      </TooltipProvider>
    </div>
  )
}
