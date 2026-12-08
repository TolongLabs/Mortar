import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { chartUnits, DEFAULT_PROJECT_SETTINGS } from '@mortar/core'
import { SalesChartGrid } from '../SalesChartGrid'

const settings = { ...DEFAULT_PROJECT_SETTINGS, blocks: ['A', 'B'], minFloor: 3, maxFloor: 4, unitsPerFloor: 2 }
const units = chartUnits(settings, [
  { code: 'A-03-01', state: 'needs_action', bookingId: 'BK-1', heldBy: 'Nurul Aina' },
  { code: 'B-03A-02', state: 'signed', bookingId: null, heldBy: 'Farah Izzati' }
])

const setup = (lit: ReadonlySet<string> | null = null) => {
  const onSelect = vi.fn()
  const rendered = render(<SalesChartGrid units={units} lit={lit} selected={null} onSelect={onSelect} />)
  return { onSelect, ...rendered }
}

describe('SalesChartGrid', () => {
  test('names every unit with its state, one table per block, top floor first', () => {
    setup()
    expect(screen.getAllByRole('table')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'A-03-01, Needs Action' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'B-03A-02, SPA Signed' })).toBeTruthy()
    const rows = screen.getAllByRole('rowheader').map((cell) => cell.textContent)
    expect(rows.slice(0, 2)).toEqual(['03A', '03'])
  })

  test('is one tab stop, moved with the arrow keys across blocks', () => {
    setup()
    const buttons = screen.getAllByRole('button')
    expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(1)
    const first = buttons.find((b) => b.tabIndex === 0)!
    expect(first.getAttribute('aria-label')).toBe('A-03A-01, Available')
    act(() => {
      first.focus()
    })
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(document.activeElement?.getAttribute('aria-label')).toBe('A-03A-02, Available')
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(document.activeElement?.getAttribute('aria-label')).toBe('A-03-02, Available')
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(document.activeElement?.getAttribute('aria-label')).toBe('B-03-01, Available')
    expect(screen.getAllByRole('button').filter((b) => b.tabIndex === 0)).toHaveLength(1)
  })

  test('selects on click and shows the tooltip on hover', () => {
    const { onSelect } = setup()
    const cell = screen.getByRole('button', { name: 'A-03-01, Needs Action' })
    fireEvent.click(cell)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ code: 'A-03-01' }))
    fireEvent.mouseEnter(cell)
    expect(screen.getByRole('tooltip').textContent).toContain('A-03-01')
    expect(screen.getByRole('tooltip').textContent).toContain('Nurul Aina’s Desk')
  })

  test('ghosts units a filter leaves out', () => {
    setup(new Set(['A-03-01']))
    expect(screen.getByRole('button', { name: 'A-03-01, Needs Action' }).dataset.lit).toBe('true')
    expect(screen.getByRole('button', { name: 'B-03A-02, SPA Signed' }).dataset.lit).toBe('false')
  })

  test('marks the selected unit as current, not as a pressed toggle', () => {
    render(<SalesChartGrid units={units} lit={null} selected="A-03-01" onSelect={vi.fn()} />)
    const cell = screen.getByRole('button', { name: 'A-03-01, Needs Action' })
    expect(cell.getAttribute('aria-current')).toBe('true')
    expect(cell.hasAttribute('aria-pressed')).toBe(false)
  })

  test('keeps one tab stop when the focused unit leaves the layout', () => {
    const { rerender } = render(<SalesChartGrid units={units} lit={null} selected={null} onSelect={vi.fn()} />)
    const last = screen.getByRole('button', { name: 'B-03-02, Available' })
    act(() => {
      last.focus()
    })
    const smaller = units.filter((u) => u.block === 'A')
    rerender(<SalesChartGrid units={smaller} lit={null} selected={null} onSelect={vi.fn()} />)
    expect(screen.getAllByRole('button').filter((b) => b.tabIndex === 0)).toHaveLength(1)
  })

  test('tells a phone that more blocks sit to the side', () => {
    setup()
    expect(screen.getByText('Swipe Sideways For More Blocks.')).toBeTruthy()
  })

  test('shows a tooltip on hover or focus and holds hover across the cell gap', () => {
    vi.useFakeTimers()
    try {
      setup()
      const a = screen.getByRole('button', { name: 'A-03-01, Needs Action' })
      const b = screen.getByRole('button', { name: 'A-03-02, Available' })
      fireEvent.mouseEnter(a)
      expect(screen.getByRole('tooltip').textContent).toContain('A-03-01')
      expect(screen.getByRole('tooltip').textContent).toContain('Nurul Aina’s Desk')
      fireEvent.mouseLeave(a)
      expect(screen.getByRole('tooltip').textContent).toContain('A-03-01')
      fireEvent.mouseEnter(b)
      expect(screen.getByRole('tooltip').textContent).toContain('A-03-02')
      expect(screen.getByRole('tooltip').textContent).toContain('No Booking Holds This Unit')
      fireEvent.mouseLeave(b)
      act(() => {
        vi.advanceTimersByTime(150)
      })
      expect(screen.queryByRole('tooltip')).toBeNull()

      act(() => {
        a.focus()
      })
      expect(screen.getByRole('tooltip').textContent).toContain('A-03-01')
      act(() => {
        b.focus()
      })
      expect(screen.getByRole('tooltip').textContent).toContain('A-03-02')
      act(() => {
        b.blur()
      })
      expect(screen.queryByRole('tooltip')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  test('clears a missing unit and separates focused cells from hovered cells', () => {
    vi.useFakeTimers()
    try {
      const { rerender } = setup()
      const a = screen.getByRole('button', { name: 'A-03-01, Needs Action' })
      const b = screen.getByRole('button', { name: 'B-03A-02, SPA Signed' })

      act(() => {
        a.focus()
      })
      expect(screen.getByRole('tooltip').textContent).toContain('A-03-01')
      fireEvent.mouseEnter(b)
      expect(screen.getByRole('tooltip').textContent).toContain('B-03A-02')

      act(() => {
        a.blur()
      })
      expect(screen.getByRole('tooltip').textContent).toContain('B-03A-02')

      rerender(
        <SalesChartGrid units={units.filter((u) => u.block === 'A')} lit={null} selected={null} onSelect={vi.fn()} />
      )
      expect(screen.queryByRole('tooltip')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  test('does not show the tooltip while a pointer button is down and clears on dragstart', () => {
    setup()
    const a = screen.getByRole('button', { name: 'A-03-01, Needs Action' })
    const b = screen.getByRole('button', { name: 'A-03-02, Available' })

    fireEvent.pointerDown(a, { buttons: 1 })
    fireEvent.mouseEnter(b, { buttons: 1 })
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.pointerUp(a, { buttons: 0 })

    fireEvent.mouseEnter(b)
    expect(screen.getByRole('tooltip').textContent).toContain('A-03-02')
    fireEvent.dragStart(b)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})
