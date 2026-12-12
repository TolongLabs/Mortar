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

  it('rises above the footer wordmark once it is on screen', () => {
    vi.useFakeTimers()
    vi.stubGlobal('innerHeight', 800)
    vi.stubGlobal('scrollY', 0)
    render(
      <main>
        <BackToTop />
        <div>
          <p data-poster-word>Mortar</p>
        </div>
      </main>
    )
    const button = screen.getByLabelText('Back To Top')
    const word = document.querySelector('[data-poster-word]')!.parentElement!
    const scrollWith = (top: number) => {
      word.getBoundingClientRect = () => ({ top }) as DOMRect
      act(() => {
        fireEvent.scroll(window)
        vi.advanceTimersToNextFrame()
      })
    }
    scrollWith(2000)
    expect(button.style.bottom).toBe('')
    scrollWith(700)
    expect(button.style.bottom).toBe('112px')
  })
})
