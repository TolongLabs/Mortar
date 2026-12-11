import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import { SelectionIsland, runBulk, useRowSelection } from '../RowSelection'

function SelectionHarness() {
  const { selectedIds, toggle, toggleAll, clear } = useRowSelection()
  return (
    <div>
      <span data-testid="selected">{selectedIds.join(',')}</span>
      <button type="button" onClick={() => toggle('BK-1')}>
        Toggle 1
      </button>
      <button type="button" onClick={() => toggle('BK-2')}>
        Toggle 2
      </button>
      <button type="button" onClick={() => toggleAll(['BK-1', 'BK-2', 'BK-3'], true)}>
        Select Page
      </button>
      <button type="button" onClick={() => toggleAll(['BK-2', 'BK-3'], false)}>
        Unselect Pair
      </button>
      <button type="button" onClick={clear}>
        Clear Hook
      </button>
    </div>
  )
}

function TableHarness({ label }: { label: string }) {
  const { selectedIds, toggle, clear } = useRowSelection()
  return (
    <div>
      <span data-testid="selected">{selectedIds.join(',')}</span>
      <button type="button" onClick={() => toggle('BK-1')}>
        Toggle 1
      </button>
      <SelectionIsland count={selectedIds.length} label={label} onClear={clear}>
        <button type="button">Export To Excel</button>
      </SelectionIsland>
    </div>
  )
}

describe('useRowSelection', () => {
  it('toggles single ids on and off', () => {
    render(<SelectionHarness />)
    expect(screen.getByTestId('selected').textContent).toBe('')

    fireEvent.click(screen.getByRole('button', { name: 'Toggle 1' }))
    expect(screen.getByTestId('selected').textContent).toBe('BK-1')

    fireEvent.click(screen.getByRole('button', { name: 'Toggle 2' }))
    expect(screen.getByTestId('selected').textContent).toBe('BK-1,BK-2')

    fireEvent.click(screen.getByRole('button', { name: 'Toggle 1' }))
    expect(screen.getByTestId('selected').textContent).toBe('BK-2')
  })

  it('adds missing ids when checked and removes only the given ids when unchecked', () => {
    render(<SelectionHarness />)

    fireEvent.click(screen.getByRole('button', { name: 'Toggle 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select Page' }))
    expect(screen.getByTestId('selected').textContent).toBe('BK-1,BK-2,BK-3')

    fireEvent.click(screen.getByRole('button', { name: 'Unselect Pair' }))
    expect(screen.getByTestId('selected').textContent).toBe('BK-1')
  })

  it('clears every selected id', () => {
    render(<SelectionHarness />)

    fireEvent.click(screen.getByRole('button', { name: 'Select Page' }))
    expect(screen.getByTestId('selected').textContent).toBe('BK-1,BK-2,BK-3')

    fireEvent.click(screen.getByRole('button', { name: 'Clear Hook' }))
    expect(screen.getByTestId('selected').textContent).toBe('')
  })
})

describe('SelectionIsland', () => {
  it('renders nothing when count is zero', () => {
    const { container } = render(
      <SelectionIsland count={0} label="Selected bookings actions" onClear={() => {}}>
        <button type="button">Export To Excel</button>
      </SelectionIsland>
    )
    expect(container.firstChild).toBeNull()
    expect(screen.queryByRole('region', { name: 'Selected bookings actions' })).toBeNull()
  })

  it('shows the count, children and Clear Selection at count two', () => {
    const onClear = vi.fn()
    render(
      <SelectionIsland count={2} label="Selected bookings actions" onClear={onClear}>
        <button type="button">Export To Excel</button>
      </SelectionIsland>
    )

    const region = screen.getByRole('region', { name: 'Selected bookings actions' })
    expect(region.textContent).toContain('2 Selected')
    expect(screen.getByRole('button', { name: 'Export To Excel' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Clear Selection' }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })

  it('disables Clear Selection while busy', () => {
    const onClear = vi.fn()
    render(
      <SelectionIsland count={2} label="Selected bookings actions" disabled onClear={onClear}>
        <button type="button" disabled>
          Create Tasks
        </button>
      </SelectionIsland>
    )

    const clearButton = screen.getByRole('button', { name: 'Clear Selection' }) as HTMLButtonElement
    expect(clearButton.disabled).toBe(true)
    fireEvent.click(clearButton)
    expect(onClear).not.toHaveBeenCalled()
  })

  it('is a rounded-full inverse pill on two different tables', () => {
    render(
      <div>
        <TableHarness label="Bookings table actions" />
        <TableHarness label="Legal table actions" />
      </div>
    )

    const toggleButtons = screen.getAllByRole('button', { name: 'Toggle 1' })
    for (const [index, name] of ['Bookings table actions', 'Legal table actions'].entries()) {
      fireEvent.click(toggleButtons[index])
      const region = screen.getByRole('region', { name })
      expect(region.className).toContain('rounded-full')
      expect(region.className).toContain('bg-v2-inverse')
      expect(region.className).toContain('shadow-v2-overlay')
      expect(region.className).toContain('h-12')
      expect(region.className).toContain('bottom-6')
    }
  })

  it('is absent with no selection and present after one row is selected', () => {
    render(<TableHarness label="Selected bookings actions" />)
    expect(screen.queryByRole('region', { name: 'Selected bookings actions' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Toggle 1' }))
    const region = screen.getByRole('region', { name: 'Selected bookings actions' })
    expect(region.textContent).toContain('1 Selected')
  })

  it('clears the selection from the close button', () => {
    render(<TableHarness label="Selected bookings actions" />)
    fireEvent.click(screen.getByRole('button', { name: 'Toggle 1' }))
    expect(screen.getByTestId('selected').textContent).toBe('BK-1')

    fireEvent.click(screen.getByRole('button', { name: 'Clear Selection' }))
    expect(screen.getByTestId('selected').textContent).toBe('')
  })

  it('clears the selection on Escape when focus is in the bar', () => {
    render(<TableHarness label="Selected bookings actions" />)
    fireEvent.click(screen.getByRole('button', { name: 'Toggle 1' }))
    expect(screen.getByTestId('selected').textContent).toBe('BK-1')

    const closeButton = screen.getByRole('button', { name: 'Clear Selection' })
    closeButton.focus()
    fireEvent.keyDown(closeButton, { key: 'Escape' })
    expect(screen.getByTestId('selected').textContent).toBe('')
  })
})

describe('runBulk', () => {
  it('runs sequentially and returns all items when every save succeeds', async () => {
    let resolveFirst!: () => void
    const first = new Promise<void>((resolve) => {
      resolveFirst = resolve
    })
    const started: string[] = []
    const save = vi.fn((item: string) => {
      started.push(item)
      return item === 'A' ? first : Promise.resolve()
    })

    const pending = runBulk(['A', 'B'], save)
    expect(started).toEqual(['A'])

    resolveFirst()
    const result = await pending
    expect(started).toEqual(['A', 'B'])
    expect(result).toEqual({ done: ['A', 'B'], failed: null, unknown: false })
  })

  it('stops at the first definite failure without calling later items', async () => {
    const save = vi
      .fn<(item: string) => Promise<void>>()
      .mockResolvedValueOnce()
      .mockRejectedValueOnce(new ApiError('Database unavailable', 503))
      .mockResolvedValueOnce()

    const result = await runBulk(['A', 'B', 'C'], save)
    expect(save).toHaveBeenCalledTimes(2)
    expect(result).toEqual({ done: ['A'], failed: 'B', unknown: false })
  })

  it('marks unknown true when a timeout or network ApiError occurs', async () => {
    const save = vi
      .fn<(item: string) => Promise<void>>()
      .mockResolvedValueOnce()
      .mockRejectedValueOnce(new ApiError('Took Too Long, Try Again.', null))

    const result = await runBulk(['A', 'B', 'C'], save)
    expect(save).toHaveBeenCalledTimes(2)
    expect(result).toEqual({ done: ['A'], failed: 'B', unknown: true })
  })
})
