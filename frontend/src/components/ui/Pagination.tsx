/**
 * Pagination: shared page controls for tables that can exceed one page.
 * `usePagination` holds the state and slices the rows at the requested size (15 by default) per
 * page; the caller returns to page one from its filter-change or sort-change
 * handler via `pagination.onPageChange(1)` (the page also clamps itself when
 * the row count shrinks).
 * `Pagination` returns `null` when every row fits on one page, and otherwise
 * renders the range and page controls.
 */

import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export const PAGE_SIZE = 15

export interface PaginationState {
  total: number
  page: number
  pageCount: number
  pageSize: number
  onPageChange: (page: number) => void
}

export function usePagination<T>(rows: T[], pageSize = PAGE_SIZE): { pageRows: T[]; pagination: PaginationState } {
  const [page, setPage] = useState(1)

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const current = Math.min(page, pageCount)
  const pageRows = useMemo(() => rows.slice((current - 1) * pageSize, current * pageSize), [rows, current, pageSize])

  return {
    pageRows,
    pagination: {
      total: rows.length,
      page: current,
      pageCount,
      pageSize,
      onPageChange: setPage
    }
  }
}

export function getPageSlots(page: number, pageCount: number): (number | '...')[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index + 1)

  const first = Math.max(2, Math.min(page - 1, pageCount - 2))
  const last = Math.min(pageCount - 1, Math.max(page + 1, 3))
  const slots: (number | '...')[] = [1]

  if (first > 2) slots.push('...')
  for (let pageNumber = first; pageNumber <= last; pageNumber++) slots.push(pageNumber)
  if (last < pageCount - 1) slots.push('...')

  slots.push(pageCount)
  return slots
}

export function Pagination({
  total,
  page,
  pageCount,
  pageSize,
  onPageChange,
  className
}: PaginationState & { className?: string }) {
  if (total <= pageSize) return null

  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)

  return (
    <div className={cn('flex flex-wrap items-center gap-x-1 gap-y-2 border-t border-v2-hairline px-3 py-2', className)}>
      <p className="font-v2-sans text-xs text-v2-text-muted tabular-nums">
        Showing {from} To {to} Of {total}
      </p>
      <div className="ml-auto flex flex-nowrap items-center justify-end gap-1">
        <TooltipProvider delayDuration={300}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Previous Page"
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
              >
                <ChevronLeft />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Previous Page</TooltipContent>
          </Tooltip>
          {getPageSlots(page, pageCount).map((slot, index) =>
            slot === '...' ? (
              <span key={`ellipsis-${index}`} aria-hidden="true" className="text-xs text-v2-text-muted">
                ...
              </span>
            ) : (
              <Button
                key={slot}
                type="button"
                variant={slot === page ? 'secondary' : 'ghost'}
                size="sm"
                className="px-2"
                aria-current={slot === page ? 'page' : undefined}
                onClick={() => onPageChange(slot)}
              >
                {slot}
              </Button>
            )
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Next Page"
                disabled={page >= pageCount}
                onClick={() => onPageChange(page + 1)}
              >
                <ChevronRight />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Next Page</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
    </div>
  )
}
