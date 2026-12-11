/**
 * Sortable column header for the desk tables. One button per header: the
 * first click sorts in the column's natural direction, the second flips it,
 * the third clears back to the table's default ranking, so the reader can
 * always get back without reloading. `aria-sort` names the live state.
 */

import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TableHead } from '@/components/ui/table'
import { cn } from '@/lib/utils'

export type SortDir = 'asc' | 'desc'
export type SortState<K extends string> = { key: K; dir: SortDir } | null

/** The state after a click on `key`: first direction, then the other, then off. */
export function nextSort<K extends string>(current: SortState<K>, key: K, first: SortDir = 'desc'): SortState<K> {
  if (current?.key !== key) return { key, dir: first }
  return current.dir === first ? { key, dir: first === 'desc' ? 'asc' : 'desc' } : null
}

export function SortHeader<K extends string>({
  label,
  columnKey,
  sort,
  onSort,
  className
}: {
  label: string
  columnKey: K
  sort: SortState<K>
  onSort: (key: K) => void
  className?: string
}) {
  const active = sort?.key === columnKey
  const Icon = !active ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <TableHead className={className} aria-sort={!active ? 'none' : sort.dir === 'asc' ? 'ascending' : 'descending'}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onSort(columnKey)}
        className={cn(
          'h-auto gap-1 rounded-v2-xs p-0 font-v2-sans text-xs font-medium hover:bg-transparent hover:text-v2-text [&_svg]:size-3.5',
          'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus',
          active ? 'text-v2-text' : 'text-v2-text-muted',
          className?.includes('text-right') && 'flex-row-reverse'
        )}
      >
        {label}
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      </Button>
    </TableHead>
  )
}
