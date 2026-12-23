import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TourStepBar } from '@/tour/TourStepBar'
import { CHAPTERS, TOUR_STEPS, chapterStart } from '@/tour/story/script'

const TOTAL = TOUR_STEPS.length
const LOANS = chapterStart('Loans')

function bar() {
  return screen.getByRole('navigation', { name: 'Tour Chapters', hidden: true })
}

function bookmark(label = `The Booking · 1 Of ${TOTAL}`) {
  return screen.getByRole('button', { name: label })
}

function renderBar(index = 0, onGoTo = vi.fn(), onEnd = vi.fn()) {
  render(<TourStepBar index={index} onGoTo={onGoTo} onEnd={onEnd} />)
  return { onGoTo, onEnd }
}

describe('TourStepBar', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is hidden by default, leaving only the bookmark tab with the chapter and step', () => {
    renderBar()
    expect(bookmark().textContent).toBe(`The Booking · 1 Of ${TOTAL}`)
    expect(bookmark().parentElement?.classList.contains('fixed')).toBe(true)
    expect(bookmark().parentElement?.classList.contains('bottom-0')).toBe(true)
    expect(bar().hasAttribute('inert')).toBe(true)
    expect(bar().classList.contains('motion-safe:transform-[translateY(0.75rem)]')).toBe(true)
    expect(bar().className).not.toContain('opacity-100')
  })

  it('is a live region, which a dialog on the page does not hide from screen readers', () => {
    renderBar()
    expect(bookmark().closest('[aria-live="off"]')).toBeTruthy()
  })

  it('names the chapter the story is in on the tab', () => {
    renderBar(LOANS)
    expect(bookmark(`Loans · ${LOANS + 1} Of ${TOTAL}`)).toBeTruthy()
  })

  it('opens when the bookmark tab receives focus', async () => {
    renderBar()
    act(() => bookmark().focus())
    await waitFor(() => expect(bar().className).toContain('opacity-100'))
    expect(bar().hasAttribute('inert')).toBe(false)
    expect(bookmark().getAttribute('aria-expanded')).toBe('true')
  })

  it('toggles open and closed on a tap of the bookmark tab', () => {
    renderBar()
    fireEvent.click(bookmark())
    expect(bar().className).toContain('opacity-100')
    fireEvent.click(bookmark())
    expect(bar().hasAttribute('inert')).toBe(true)
  })

  it('opens on hover and slides back after leaving', () => {
    vi.useFakeTimers()
    renderBar()
    const wrapper = bookmark().parentElement as HTMLElement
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
    renderBar()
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

  it('lists every chapter, marks the current one, and jumps to the start of another', () => {
    const { onGoTo } = renderBar(LOANS + 2)
    fireEvent.click(bookmark(`Loans · ${LOANS + 3} Of ${TOTAL}`))
    const nav = within(bar())
    const chapters = nav.getAllByRole('listitem').map((item) => item.textContent)
    expect(chapters).toEqual([...CHAPTERS])
    expect(nav.getByRole('button', { name: 'Loans' }).getAttribute('aria-current')).toBe('step')
    expect(nav.getByRole('button', { name: 'Sales' }).hasAttribute('aria-current')).toBe(false)
    fireEvent.click(nav.getByRole('button', { name: 'Legal' }))
    expect(onGoTo).toHaveBeenCalledWith(chapterStart('Legal'))
    fireEvent.click(nav.getByRole('button', { name: 'The Booking' }))
    expect(onGoTo).toHaveBeenLastCalledWith(0)
  })

  it('has no role switcher: one story serves every role', () => {
    renderBar()
    fireEvent.click(bookmark())
    const nav = within(bar())
    expect(nav.queryByRole('button', { name: 'Switch Role' })).toBeNull()
    expect(nav.queryByText(/Sales Admin|Loan Admin|Legal Admin/)).toBeNull()
  })

  it('ends the tour from its last control', () => {
    const { onEnd } = renderBar(3)
    fireEvent.click(bookmark(`Sales · 4 Of ${TOTAL}`))
    const controls = [...bar().querySelectorAll('button')]
    expect(controls.at(-1)?.textContent).toBe('End Tour')
    fireEvent.click(controls.at(-1)!)
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('fills its progress line in step with the story', () => {
    renderBar(TOTAL - 1)
    const fill = bar().querySelector<HTMLElement>('[aria-hidden="true"] > div')
    expect(fill?.style.transform).toBe('scaleX(1)')
    expect(fill?.classList.contains('origin-left')).toBe(true)
  })

  it('stays pinned for the step it was tapped on, and closes when the story moves on', () => {
    const { rerender } = render(<TourStepBar index={0} onGoTo={() => {}} onEnd={() => {}} />)
    fireEvent.click(bookmark())
    expect(bookmark().getAttribute('aria-controls')).toBe('tour-step-bar')
    expect(bar().hasAttribute('inert')).toBe(false)
    rerender(<TourStepBar index={1} onGoTo={() => {}} onEnd={() => {}} />)
    expect(bar().hasAttribute('inert')).toBe(true)
  })
})
