import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { getPageSlots, Pagination, usePagination } from '../Pagination'

function Harness({ rows }: { rows: number[] }) {
  const { pageRows, pagination } = usePagination(rows)
  return (
    <>
      <ul>
        {pageRows.map((row) => (
          <li key={row}>{`Row ${row}`}</li>
        ))}
      </ul>
      <button type="button" onClick={() => pagination.onPageChange(1)}>
        Reset Page
      </button>
      <Pagination {...pagination} />
    </>
  )
}

const rows = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

describe('Pagination page slots', () => {
  it.each([
    { page: 1, pageCount: 10, slots: [1, 2, 3, '...', 10] },
    { page: 5, pageCount: 10, slots: [1, '...', 4, 5, 6, '...', 10] },
    { page: 10, pageCount: 10, slots: [1, '...', 8, 9, 10] },
    { page: 4, pageCount: 7, slots: [1, 2, 3, 4, 5, 6, 7] }
  ])('shows the expected slots for page $page of $pageCount', ({ page, pageCount, slots }) => {
    expect(getPageSlots(page, pageCount)).toEqual(slots)

    const { container } = render(
      <Pagination total={pageCount * 15} page={page} pageCount={pageCount} pageSize={15} onPageChange={vi.fn()} />
    )
    const renderedSlots = Array.from(container.querySelectorAll('button, span[aria-hidden="true"]')).slice(1, -1)

    expect(renderedSlots.map((slot) => slot.textContent)).toEqual(slots.map(String))
    expect(screen.queryByRole('button', { name: '...' })).toBeNull()
    expect(screen.getByRole('button', { name: String(page) }).getAttribute('aria-current')).toBe('page')
  })
})

describe('usePagination + Pagination', () => {
  it('pages a 30-row list 15 at a time with no rows-per-page control', () => {
    render(<Harness rows={rows(30)} />)

    expect(screen.getByText('Showing 1 To 15 Of 30')).toBeTruthy()
    expect(screen.queryByText('Row 16')).toBeNull()
    expect(screen.getByRole('button', { name: 'Previous Page' })).toHaveProperty('disabled', true)
    expect(screen.queryByLabelText('Rows Per Page')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Next Page' }))

    expect(screen.getByText('Showing 16 To 30 Of 30')).toBeTruthy()
    expect(screen.getByText('Row 30')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Next Page' })).toHaveProperty('disabled', true)
  })

  it('clamps the page when the row count shrinks', () => {
    const { rerender } = render(<Harness rows={rows(40)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Next Page' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next Page' }))
    expect(screen.getByText('Showing 31 To 40 Of 40')).toBeTruthy()

    rerender(<Harness rows={rows(20)} />)

    expect(screen.getByText('Showing 16 To 20 Of 20')).toBeTruthy()
  })

  it('returns to page one when the caller resets, e.g. on a filter change', () => {
    render(<Harness rows={rows(40)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Next Page' }))
    expect(screen.getByText('Showing 16 To 30 Of 40')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Reset Page' }))

    expect(screen.getByText('Showing 1 To 15 Of 40')).toBeTruthy()
  })

  it('hides the pagination bar for 0, 14 and 15 rows and shows it for 16 rows', () => {
    const { rerender } = render(<Harness rows={rows(0)} />)

    for (const count of [0, 14, 15]) {
      rerender(<Harness rows={rows(count)} />)
      if (count > 0) expect(screen.getByText(`Row ${count}`)).toBeTruthy()
      expect(screen.queryByText(/Showing /)).toBeNull()
      expect(screen.queryByRole('button', { name: 'Previous Page' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Next Page' })).toBeNull()
      expect(screen.queryByLabelText('Rows Per Page')).toBeNull()
    }

    rerender(<Harness rows={rows(16)} />)
    expect(screen.getByText('Showing 1 To 15 Of 16')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Previous Page' })).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: 'Next Page' })).toHaveProperty('disabled', false)
  })
})
