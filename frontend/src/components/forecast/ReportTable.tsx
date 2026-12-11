import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { InsightBooking } from '@mortar/core'
import { formatRm } from '@/components/case'
import { PAGE_SIZE, Pagination, usePagination } from '@/components/ui/Pagination'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/utils'
import { BookingReference, REPORT_CARD } from './ReportPane'

type ReportTab = {
  id: string
  label: string
  count: number
  sort: string
  content: ReactNode
}

export function ReportTableTabs({ tabs }: { tabs: readonly [ReportTab, ...ReportTab[]] }) {
  const [selected, setSelected] = useState(tabs[0].id)
  const active = tabs.find((tab) => tab.id === selected) ?? tabs[0]

  return (
    <Tabs value={active.id} onValueChange={setSelected} className="min-h-0 min-w-0 gap-3 lg:overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <TabsList aria-label="Report Rows" className="max-w-full flex-wrap gap-0 rounded-md bg-muted p-0.5">
          {tabs.map(({ id, label, count }) => (
            <TabsTrigger
              key={id}
              value={id}
              className="h-7 gap-2 rounded-sm text-xs after:hidden data-[state=active]:bg-card data-[state=active]:shadow-card"
            >
              {label}
              <span className="text-muted-foreground tabular-nums">{count}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        <p className="text-[13px] text-muted-foreground">{active.sort}</p>
      </div>
      {tabs.map(({ id, content }) => (
        <TabsContent key={id} value={id} className="flex min-h-0 min-w-0 flex-col">
          {content}
        </TabsContent>
      ))}
    </Tabs>
  )
}

type ReportColumn<Row> = { label: string; numeric?: boolean; cell: (row: Row) => ReactNode }

export const unitColumn: ReportColumn<Pick<InsightBooking, 'bookingId' | 'unit'>> = {
  label: 'Unit',
  cell: (row) => <BookingReference {...row} />
}

export const assignedToColumn: ReportColumn<Pick<InsightBooking, 'assigneeName'>> = {
  label: 'Assigned To',
  cell: ({ assigneeName }) => assigneeName ?? '\u2014'
}

export const valueColumn: ReportColumn<Pick<InsightBooking, 'priceRm'>> = {
  label: 'Value',
  numeric: true,
  cell: ({ priceRm }) => formatRm(priceRm)
}

const ROW_HEIGHT = 44

function useRowsThatFit(total: number) {
  const ref = useRef<HTMLDivElement>(null)
  const desktop = useMediaQuery('(min-width: 1024px)')
  const [pageSize, setPageSize] = useState(PAGE_SIZE)

  useEffect(() => {
    const element = ref.current
    if (!desktop || !element || typeof ResizeObserver === 'undefined') return
    const table = element.querySelector('table')
    const scroller = table?.parentElement
    const card = scroller?.parentElement
    if (!table?.tHead || !scroller || !card) return
    const header = table.tHead

    const observer = new ResizeObserver(() => {
      const borders = card.offsetHeight - card.clientHeight
      const scrollbar = scroller.offsetHeight - scroller.clientHeight
      const footer = card.clientHeight - scroller.offsetHeight
      const bodyHeight = element.clientHeight - header.offsetHeight - borders - scrollbar
      const fullRows = Math.floor(bodyHeight / ROW_HEIGHT)
      const needsPagination = total > Math.min(PAGE_SIZE, Math.max(3, fullRows))
      const rows = needsPagination ? Math.floor((bodyHeight - footer) / ROW_HEIGHT) : fullRows
      setPageSize(Math.max(3, Math.min(PAGE_SIZE, rows)))
    })
    observer.observe(element)
    observer.observe(card)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [desktop, total])

  return { ref, pageSize: desktop ? pageSize : PAGE_SIZE }
}

export function ReportTable<Row extends { bookingId: string }>({
  rows,
  columns,
  empty
}: {
  rows: Row[]
  columns: ReportColumn<Row>[]
  empty: string
}) {
  const { ref, pageSize } = useRowsThatFit(rows.length)
  const { pageRows, pagination } = usePagination(rows, pageSize)

  return (
    <div ref={ref} className="min-h-0 min-w-0 lg:flex-1 lg:overflow-y-auto">
      <div className={cn(REPORT_CARD, 'overflow-hidden')}>
        <Table>
          <TableHeader>
            <TableRow className="h-9 hover:bg-transparent">
              {columns.map(({ label, numeric }) => (
                <TableHead
                  key={label}
                  scope="col"
                  // A long label may take two lines, so every column fits the card at 1280.
                  className={cn('h-auto whitespace-normal px-2.5 py-2 2xl:px-4', numeric && 'text-right')}
                >
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((row) => (
              <TableRow key={row.bookingId} className="h-11">
                {columns.map(({ label, numeric, cell }) => (
                  <TableCell
                    key={label}
                    className={cn('px-2.5 py-0 2xl:px-4', numeric ? 'text-right tabular-nums' : 'whitespace-normal')}
                  >
                    {cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {pageRows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columns.length} className="whitespace-normal text-muted-foreground">
                  {empty}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        <Pagination {...pagination} />
      </div>
    </div>
  )
}
