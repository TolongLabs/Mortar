/**
 * Row selection: shared selection state and floating bulk-action island for
 * tables that let a desk act on several bookings at once.
 */

import { useCallback, useState, type JSX, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'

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

export function SelectionIsland({
  count,
  label,
  onClear,
  children
}: {
  count: number
  label: string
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
      <span className="whitespace-nowrap pr-2 text-sm font-medium">{count} Selected</span>
      {children}
      <Button size="sm" variant="ghost" aria-label="Clear Selection" onClick={onClear}>
        <X aria-hidden="true" /> Clear Selection
      </Button>
    </div>
  )
}
