import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TourStepBar } from '@/tour/TourStepBar'
import type { TourStep } from '@/tour/tourSteps'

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
    expect(bookmark().parentElement?.classList.contains('fixed')).toBe(true)
    expect(bookmark().parentElement?.classList.contains('bottom-0')).toBe(true)
    expect(bar().hasAttribute('inert')).toBe(true)
    expect(bar().classList.contains('motion-safe:transform-[translateY(0.75rem)]')).toBe(true)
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
    act(() => bookmark().focus())
    await waitFor(() => expect(bar().className).toContain('opacity-100'))
    expect(bar().hasAttribute('inert')).toBe(false)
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
    expect(bar().hasAttribute('inert')).toBe(false)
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
    expect(bar().hasAttribute('inert')).toBe(true)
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
    expect(bar().hasAttribute('inert')).toBe(true)
  })

  it('transitions only transform and opacity, and only slides when motion is allowed', () => {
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
    expect([...bar().classList].filter((name) => name.includes('transition'))).toEqual([
      'transition-[transform,opacity]'
    ])
    expect([...bar().classList].filter((name) => name.includes('translateY('))).toEqual([
      'motion-safe:transform-[translateY(0.75rem)]'
    ])
    expect(bar().hasAttribute('inert')).toBe(true)
    expect(bar().className).toContain('opacity-0')
    fireEvent.click(bookmark())
    expect([...bar().classList].filter((name) => name.includes('translateY('))).toEqual([
      'motion-safe:transform-[translateY(0)]'
    ])
    expect(bar().classList.contains('motion-reduce:duration-[var(--motion-fast)]')).toBe(true)
    expect(bar().classList.contains('transition-[transform,opacity]')).toBe(true)
    expect(bar().classList.contains('opacity-100')).toBe(true)
  })

  it('uses an icon for the step list and keeps Switch Role as the last control', () => {
    const onGoTo = vi.fn()
    render(
      <TourStepBar
        steps={steps}
        index={0}
        onGoTo={onGoTo}
        onEnd={() => {}}
        persona="sales-admin"
        onSwitchRole={() => {}}
      />
    )
    fireEvent.click(bookmark())
    const nav = within(bar())
    const show = nav.getByRole('button', { name: 'Show All Steps' })
    expect(nav.queryByText(/\bSteps\b/)).toBeNull()
    expect(show.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(show)
    const hide = nav.getByRole('button', { name: 'Hide All Steps' })
    expect(nav.queryByText(/\bSteps\b/)).toBeNull()
    expect(hide.getAttribute('aria-expanded')).toBe('true')
    expect(nav.getByRole('list')).toBeTruthy()

    const controls = [...bar().querySelectorAll('button')]
    const role = nav.getByRole('button', { name: 'Switch Role' })
    expect(controls.at(-1)).toBe(role)
    expect(controls.slice(-5, -1).map((control) => control.textContent)).toEqual(['Back', 'Next', 'Skip', 'Restart'])
    expect(nav.getByRole('button', { name: 'Back' }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(nav.getByRole('button', { name: 'Next' }))
    expect(onGoTo).toHaveBeenCalledWith(1)
    fireEvent.click(hide)
    expect(nav.queryByRole('list')).toBeNull()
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
    act(() => bookmark().focus())
    const trigger = screen.getByRole('button', { name: 'Switch Role' })
    fireEvent.keyDown(trigger, { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Manager' }))
    expect(onSwitchRole).toHaveBeenCalledWith('manager')
  })
})
