import { act, render, screen } from '@testing-library/react'
import toast, { Toaster } from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notify } from '@/components/ui/toastConfig'

describe('v2 toasts', () => {
  const reducedMotion = Object.assign(new EventTarget(), { matches: false })

  beforeEach(() => {
    reducedMotion.matches = false
    vi.stubGlobal('matchMedia', (query: string) => {
      expect(query).toBe('(prefers-reduced-motion: reduce)')
      return reducedMotion
    })
  })

  afterEach(() => {
    act(() => toast.remove())
    vi.unstubAllGlobals()
  })

  it('renders the shared v2 surface and typography tokens', () => {
    render(<Toaster />)
    act(() => {
      notify.info('Message saved.')
    })

    const bar = screen.getByRole('status').parentElement!
    expect(bar.style.background).toBe('var(--v2-inverse)')
    expect(bar.style.color).toBe('var(--v2-on-primary)')
    expect(bar.style.borderRadius).toBe('var(--radius-v2-lg)')
    expect(bar.style.boxShadow).toBe('var(--shadow-v2-overlay)')
    expect(bar.getAttribute('style')).not.toMatch(/var\(--(?:popover(?:-foreground)?|border|shadow-overlay)\)/)
  })

  it('stops the loading icon and keeps the toast fade when reduced motion is enabled', () => {
    render(<Toaster />)
    act(() => {
      notify.loading('Saving.')
    })

    const bar = screen.getByRole('status').parentElement!
    const icon = bar.querySelector('svg')!
    expect(icon.classList.contains('animate-spin')).toBe(true)

    act(() => {
      reducedMotion.matches = true
      reducedMotion.dispatchEvent(new Event('change'))
    })

    expect(icon.classList.contains('animate-spin')).toBe(false)
    expect(bar.classList.contains('fade-in-0')).toBe(true)
    expect([...bar.classList].filter((name) => name.includes('slide-in'))).toEqual([
      'motion-safe:slide-in-from-bottom-[12px]'
    ])
  })
})
