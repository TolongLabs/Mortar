import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { ViewControls } from '@/components/sales-chart/ViewControls'

function Harness({
  initialRailHidden = false,
  showRailToggle = true,
  onZoom,
  onReset,
  onToggleRail
}: {
  initialRailHidden?: boolean
  showRailToggle?: boolean
  onZoom?: (factor: number) => void
  onReset?: () => void
  onToggleRail?: () => void
}) {
  const [railHidden, setRailHidden] = useState(initialRailHidden)
  const [zoom, setZoom] = useState(1)
  return (
    <div>
      <span data-testid="camera-zoom">{zoom}</span>
      <span data-testid="rail-state">{railHidden ? 'hidden' : 'shown'}</span>
      <ViewControls
        onZoom={(factor) => {
          setZoom((z) => z * factor)
          onZoom?.(factor)
        }}
        onReset={() => {
          setZoom(1)
          onReset?.()
        }}
        railHidden={railHidden}
        onToggleRail={() => {
          setRailHidden((hidden) => !hidden)
          onToggleRail?.()
        }}
        showRailToggle={showRailToggle}
      />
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

  it('toggles between Hide Panel and Show Panel and calls onToggleRail', () => {
    const onToggleRail = vi.fn()
    render(<Harness onToggleRail={onToggleRail} />)
    const hideButton = screen.getByRole('button', { name: 'Hide Panel' })
    expect(hideButton).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Show Panel' })).toBeNull()
    fireEvent.click(hideButton)
    expect(onToggleRail).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('rail-state').textContent).toBe('hidden')
    const showButton = screen.getByRole('button', { name: 'Show Panel' })
    expect(showButton).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Hide Panel' })).toBeNull()
    fireEvent.click(showButton)
    expect(onToggleRail).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('rail-state').textContent).toBe('shown')
  })

  it('omits the panel toggle button when showRailToggle is false', () => {
    const { rerender } = render(<Harness showRailToggle={false} initialRailHidden={false} />)
    expect(screen.getByRole('button', { name: 'Zoom In' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Zoom Out' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reset View' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Hide Panel' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Show Panel' })).toBeNull()
    rerender(
      <ViewControls
        onZoom={() => {}}
        onReset={() => {}}
        railHidden={true}
        onToggleRail={() => {}}
        showRailToggle={false}
      />
    )
    expect(screen.queryByRole('button', { name: 'Show Panel' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Hide Panel' })).toBeNull()
  })

  it('never renders an aria-modal dialog or locks the document behind a modal', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Zoom In' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reset View' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hide Panel' }))
    expect(document.querySelector('[aria-modal]')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('uses glass styling and avoids native title tooltips on every button', () => {
    render(<Harness />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(4)
    for (const button of buttons) {
      expect(button.getAttribute('title')).toBeNull()
      expect(button.className).toContain('backdrop-blur-md')
      expect(button.className).toContain('size-9')
    }
  })
})
