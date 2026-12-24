import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { ChartActions, Segmented, ViewControls } from '@/components/sales-chart/ViewControls'

function Harness({
  initialExpanded = false,
  showChartActions = true,
  onZoom,
  onReset,
  onToggleExpanded
}: {
  initialExpanded?: boolean
  showChartActions?: boolean
  onZoom?: (factor: number) => void
  onReset?: () => void
  onToggleExpanded?: () => void
}) {
  const [expanded, setExpanded] = useState(initialExpanded)
  const [zoom, setZoom] = useState(1)
  return (
    <div>
      <span data-testid="camera-zoom">{zoom}</span>
      <span data-testid="expanded-state">{expanded ? 'expanded' : 'collapsed'}</span>
      <ViewControls
        onZoom={(factor) => {
          setZoom((z) => z * factor)
          onZoom?.(factor)
        }}
        onReset={() => {
          setZoom(1)
          onReset?.()
        }}
        expanded={expanded}
      />
      {showChartActions && (
        <ChartActions
          expanded={expanded}
          onToggleExpanded={() => {
            setExpanded((current) => !current)
            onToggleExpanded?.()
          }}
        >
          <p>Use The Grid To Move Between Units</p>
        </ChartActions>
      )}
    </div>
  )
}

describe('ViewControls', () => {
  it('zooms in and out from the controls at its bottom right', () => {
    const onZoom = vi.fn()
    render(<Harness onZoom={onZoom} />)
    fireEvent.click(screen.getByRole('button', { name: 'Zoom In' }))
    expect(screen.getByTestId('camera-zoom').textContent).toBe('1.25')
    fireEvent.click(screen.getByRole('button', { name: 'Zoom Out' }))
    expect(screen.getByTestId('camera-zoom').textContent).toBe('1')
    expect(onZoom).toHaveBeenCalledTimes(2)
    expect(onZoom.mock.calls[0]?.[0]).toBe(1.25)
    expect(onZoom.mock.calls[1]?.[0]).toBe(1 / 1.25)
  })

  it('resets the view when Reset View is clicked', () => {
    const onReset = vi.fn()
    render(<Harness onReset={onReset} />)
    fireEvent.click(screen.getByRole('button', { name: 'Zoom In' }))
    expect(screen.getByTestId('camera-zoom').textContent).toBe('1.25')
    const button = screen.getByRole('button', { name: 'Reset View' })
    expect(button.getAttribute('aria-label')).toBe('Reset View')
    fireEvent.click(button)
    expect(onReset).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('camera-zoom').textContent).toBe('1')
  })

  it('toggles between Expand and Collapse and calls onToggleExpanded', () => {
    const onToggleExpanded = vi.fn()
    render(<Harness onToggleExpanded={onToggleExpanded} />)
    const expandButton = screen.getByRole('button', { name: 'Expand' })
    expect(expandButton).toBeTruthy()
    expect(expandButton.getAttribute('aria-keyshortcuts')).toBe('F')
    expect(screen.queryByRole('button', { name: 'Collapse' })).toBeNull()
    fireEvent.click(expandButton)
    expect(onToggleExpanded).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('expanded-state').textContent).toBe('expanded')
    const collapseButton = screen.getByRole('button', { name: 'Collapse' })
    expect(collapseButton).toBeTruthy()
    expect(collapseButton.getAttribute('aria-keyshortcuts')).toBe('Escape')
    expect(screen.queryByRole('button', { name: 'Expand' })).toBeNull()
    fireEvent.click(collapseButton)
    expect(onToggleExpanded).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('expanded-state').textContent).toBe('collapsed')
  })

  it('renders only zoom and reset when the chart actions are absent', () => {
    const { rerender } = render(<Harness showChartActions={false} initialExpanded={false} />)
    expect(screen.getByRole('button', { name: 'Zoom In' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Zoom Out' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reset View' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Expand' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Collapse' })).toBeNull()
    rerender(<ViewControls onZoom={() => {}} onReset={() => {}} expanded={true} />)
    expect(screen.queryByRole('button', { name: 'Collapse' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Expand' })).toBeNull()
  })

  it('never renders an aria-modal dialog or locks the document behind a modal', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Zoom In' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reset View' }))
    fireEvent.click(screen.getByRole('button', { name: 'Expand' }))
    expect(document.querySelector('[aria-modal]')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('opens Sales Chart Help as a dialog when not expanded and Escape returns focus to the Help button', async () => {
    render(<Harness />)
    const help = screen.getByRole('button', { name: 'Sales Chart Help' })
    fireEvent.click(help)
    const dialog = await screen.findByRole('dialog', { name: 'Sales Chart Help' })
    expect(within(dialog).getByText('Use The Grid To Move Between Units')).toBeTruthy()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(help)
  })

  it('uses glass styling and avoids native title tooltips on every button', () => {
    render(<Harness />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(5)
    for (const button of buttons) {
      expect(button.getAttribute('title')).toBeNull()
      expect(button.className).toContain('backdrop-blur-md')
      expect(button.className).toContain('size-9')
    }
  })
})

describe('Segmented', () => {
  it('draws one pill, under the chosen option only', () => {
    function Blocks() {
      const [block, setBlock] = useState<string | null>(null)
      return (
        <Segmented
          label="Frame the building"
          options={[
            { id: null, label: 'All' },
            { id: 'A', label: 'A', accessibleLabel: 'Block A' }
          ]}
          value={block}
          onPick={setBlock}
        />
      )
    }
    render(<Blocks />)
    const all = screen.getByRole('button', { name: 'All', pressed: true })
    const a = screen.getByRole('button', { name: 'Block A', pressed: false })
    const pills = () => [all, a].map((option) => option.querySelectorAll('[aria-hidden]').length)
    expect(pills()).toEqual([1, 0])
    a.focus()
    fireEvent.click(a)
    expect(a.getAttribute('aria-pressed')).toBe('true')
    expect(pills()).toEqual([0, 1])
    expect(document.activeElement).toBe(a)
  })
})
