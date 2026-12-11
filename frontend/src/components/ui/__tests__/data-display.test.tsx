import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Pagination } from '../Pagination'
import paginationSource from '../Pagination.tsx?raw'
import sortHeaderSource from '../SortHeader.tsx?raw'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../table'
import tableSource from '../table.tsx?raw'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../tabs'
import tabsSource from '../tabs.tsx?raw'

it('uses v2 styles for table headers, body rows and either selected state', () => {
  render(
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Booking</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell>BK-0001</TableCell>
        </TableRow>
        <TableRow data-state="selected">
          <TableCell>BK-0002</TableCell>
        </TableRow>
        <TableRow aria-selected="true">
          <TableCell>BK-0003</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  )

  const header = screen.getByRole('columnheader')
  expect(header.classList.contains('text-v2-text-muted')).toBe(true)
  expect(header.closest('tr')?.classList.contains('in-[thead]:bg-v2-surface-muted')).toBe(true)
  const row = screen.getByRole('row', { name: 'BK-0001' })
  expect([...row.classList]).toEqual(expect.arrayContaining(['h-12', 'border-v2-hairline']))
  expect(
    screen.getByRole('row', { name: 'BK-0002' }).classList.contains('data-[state=selected]:bg-v2-tint-lavender')
  ).toBe(true)
  expect(screen.getByRole('row', { name: 'BK-0003' }).classList.contains('aria-selected:bg-v2-tint-lavender')).toBe(
    true
  )
})

it('marks the current page and lets readers choose another page', () => {
  const onPageChange = vi.fn()
  render(<Pagination total={48} page={2} pageCount={3} pageSize={20} onPageChange={onPageChange} />)

  expect(screen.getByRole('button', { name: '2', current: 'page' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '3' }))
  expect(onPageChange).toHaveBeenCalledWith(3)
})

it('uses v2 text for the active tab', () => {
  render(
    <Tabs defaultValue="bookings">
      <TabsList>
        <TabsTrigger value="bookings">Bookings</TabsTrigger>
        <TabsTrigger value="tasks">Tasks</TabsTrigger>
      </TabsList>
    </Tabs>
  )

  expect(screen.getByRole('tab', { selected: true }).classList.contains('data-[state=active]:text-v2-text')).toBe(true)
})

const v1Tokens = [
  'bg-muted',
  'text-muted-foreground',
  'text-foreground',
  'border-border',
  'bg-card',
  'hover:bg-muted',
  'data-[state=selected]:bg-muted',
  'bg-accent',
  'ring-ring',
  'rounded-md',
  'rounded-sm',
  'shadow-sm',
  'bg-background'
]

it.each([
  ['table.tsx', tableSource],
  ['SortHeader.tsx', sortHeaderSource],
  ['Pagination.tsx', paginationSource],
  ['tabs.tsx', tabsSource]
])('%s uses no v1 tokens', (_, source) => {
  const classes = source.split(/[\s'"`]+/)
  expect(classes.filter((name) => v1Tokens.some((token) => name === token || name.endsWith(`:${token}`)))).toEqual([])
})

it('gives a tab panel its own keyboard focus ring, which the base-layer rule cannot draw past outline-none', () => {
  render(
    <Tabs defaultValue="one">
      <TabsList>
        <TabsTrigger value="one">One</TabsTrigger>
      </TabsList>
      <TabsContent value="one">Panel</TabsContent>
    </Tabs>
  )
  const panel = screen.getByRole('tabpanel')
  for (const ring of ['focus-visible:outline-2', 'focus-visible:outline-solid', 'focus-visible:outline-v2-focus']) {
    expect(panel.className).toContain(ring)
  }
})
