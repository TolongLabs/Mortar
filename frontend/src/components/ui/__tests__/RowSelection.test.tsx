import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SelectionIsland, useRowSelection } from '../RowSelection'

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
})
