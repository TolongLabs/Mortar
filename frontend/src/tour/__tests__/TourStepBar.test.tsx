import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useReducedMotion } from 'framer-motion'
import { TourStepBar } from '@/tour/TourStepBar'
import type { TourStep } from '@/tour/tourSteps'

vi.mock('framer-motion', () => ({ useReducedMotion: vi.fn() }))

// Radix Select scrolls to and captures the pointer; jsdom has neither.
Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false

const steps: TourStep[] = [
  { label: 'Overview', route: '/chase', target: '[data-tour="a"]', caption: 'One' },
  { label: 'My Queue', route: '/chase', target: '[data-tour="b"]', caption: 'Two', needsClick: true }
]

function bar() {
  return screen.getByRole('navigation', { name: 'Walkthrough Progress', hidden: true })
}

function bookmark() {
  return screen.getByRole('button', { name: 'Tour, Step 1 Of 2' })
}

describe('TourStepBar', () => {
  beforeEach(() => {
    vi.mocked(useReducedMotion).mockReturnValue(false)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('is hidden by default, leaving only the bookmark tab visible', () => {
    render(
      <TourStepBar
        steps={steps}
        index={0}
        onGoTo={() => {}}
        onEnd={() => {}}
        persona="sales-admin"
        onSwitchRole={() => {}}
      />
    )
    expect(bookmark().textContent).toBe('Tour, Step 1 Of 2')
    expect(bar().className).toContain('invisible')
    expect(bar().className).toContain('translate-y-3')
    expect(bar().className).not.toContain('opacity-100')
  })

  it('opens when the bookmark tab receives focus', async () => {
    render(
      <TourStepBar
        steps={steps}
        index={0}
        onGoTo={() => {}}
        onEnd={() => {}}
        persona="sales-admin"
        onSwitchRole={() => {}}
      />
    )
    bookmark().focus()
    fireEvent.focusIn(bookmark())
    await waitFor(() => expect(bar().className).toContain('opacity-100'))
    expect(bar().className).not.toContain('invisible')
    expect(bookmark().getAttribute('aria-expanded')).toBe('true')
  })

  it('shows open while the current step needs a click', () => {
    render(
      <TourStepBar
        steps={steps}
        index={1}
        onGoTo={() => {}}
        onEnd={() => {}}
        persona="sales-admin"
        onSwitchRole={() => {}}
      />
    )
    expect(screen.getByRole('button', { name: 'Tour, Step 2 Of 2' }).getAttribute('aria-expanded')).toBe('true')
    expect(bar().className).toContain('opacity-100')
    expect(bar().className).not.toContain('invisible')
  })

  it('toggles open and closed on a tap of the bookmark tab', () => {
    render(
      <TourStepBar
        steps={steps}
        index={0}
        onGoTo={() => {}}
        onEnd={() => {}}
        persona="sales-admin"
        onSwitchRole={() => {}}
      />
    )
    fireEvent.click(bookmark())
    expect(bar().className).toContain('opacity-100')
    fireEvent.click(bookmark())
    expect(bar().className).toContain('invisible')
  })

  it('opens on hover and slides back after leaving', () => {
    vi.useFakeTimers()
    const { container } = render(
      <TourStepBar
        steps={steps}
        index={0}
        onGoTo={() => {}}
        onEnd={() => {}}
        persona="sales-admin"
        onSwitchRole={() => {}}
      />
    )
    const wrapper = container.firstElementChild as HTMLElement
    fireEvent.mouseOver(wrapper)
    expect(bar().className).toContain('opacity-100')
    fireEvent.mouseOut(wrapper)
    act(() => {
      vi.advanceTimersByTime(299)
    })
    expect(bar().className).toContain('opacity-100')
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(bar().className).toContain('invisible')
  })

  it('renders without a slide transform under reduced motion', () => {
    vi.mocked(useReducedMotion).mockReturnValue(true)
    render(
      <TourStepBar
        steps={steps}
        index={0}
        onGoTo={() => {}}
        onEnd={() => {}}
        persona="sales-admin"
        onSwitchRole={() => {}}
      />
    )
    expect(bar().className).not.toContain('translate-y-3')
    expect(bar().className).toContain('invisible')
    expect(bar().className).toContain('opacity-0')
  })

  it('restarts at the first step', () => {
    const onGoTo = vi.fn()
    render(
      <TourStepBar
        steps={steps}
        index={1}
        onGoTo={onGoTo}
        onEnd={() => {}}
        persona="sales-admin"
        onSwitchRole={() => {}}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Restart', hidden: true }))
    expect(onGoTo).toHaveBeenCalledWith(0)
  })

  it('switches the tour to another role', async () => {
    const onSwitchRole = vi.fn()
    render(
      <TourStepBar
        steps={steps}
        index={0}
        onGoTo={() => {}}
        onEnd={() => {}}
        persona="sales-admin"
        onSwitchRole={onSwitchRole}
      />
    )
    const trigger = screen.getByRole('combobox', { name: 'Switch Role', hidden: true })
    fireEvent.keyDown(trigger, { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name: 'Manager' }))
    expect(onSwitchRole).toHaveBeenCalledWith('manager')
  })
})
