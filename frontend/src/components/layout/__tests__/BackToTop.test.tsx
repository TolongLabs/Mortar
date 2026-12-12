import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BackToTop } from '../BackToTop'

describe('BackToTop', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('stays out of the tab order until the first screen is behind, then scrolls to the top', () => {
    vi.useFakeTimers()
    vi.stubGlobal('innerHeight', 1000)
    vi.stubGlobal('scrollY', 0)
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    render(
      <main>
        <BackToTop />
      </main>
    )
    const button = screen.getByLabelText('Back To Top')
    expect(button.tabIndex).toBe(-1)
    expect(button.getAttribute('aria-hidden')).toBe('true')

    vi.stubGlobal('scrollY', 900)
    act(() => {
      fireEvent.scroll(window)
      vi.advanceTimersToNextFrame()
    })
    expect(button.tabIndex).toBe(0)
    expect(button.hasAttribute('aria-hidden')).toBe(false)

    fireEvent.click(button)
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }))
    expect(document.activeElement?.tagName).toBe('MAIN')
  })
})
