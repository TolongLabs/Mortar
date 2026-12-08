import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PersonaProvider } from '@/lib/persona'
import { ThemeProvider } from '@/hooks/useTheme'
import { AppNav } from '../AppNav'
import { AppSidebar } from '../AppSidebar'
import { AppLayout } from '../AppLayout'

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: null, loading: false, error: null, refresh: vi.fn() }),
  useCases: () => []
}))

vi.hoisted(() => {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false
    }) as unknown as MediaQueryList
  window.requestAnimationFrame = (callback: FrameRequestCallback) => window.setTimeout(callback, 0)
})

for (const observer of ['ResizeObserver', 'IntersectionObserver'] as const) {
  vi.stubGlobal(
    observer,
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
}

/** The mobile drawer wrapper: the element that holds the drawer's own aside. */
const drawer = (container: HTMLElement) => container.querySelector('.drawer-scrim')!.parentElement!
const desktopAside = (container: HTMLElement) => container.querySelector('aside[data-sidebar]') as HTMLElement

function renderSidebar(mobileOpen: boolean, onMobileClose = () => {}) {
  return render(
    <MemoryRouter initialEntries={['/chase']}>
      <PersonaProvider>
        <AppSidebar mobileOpen={mobileOpen} onMobileClose={onMobileClose} />
      </PersonaProvider>
    </MemoryRouter>
  )
}

describe('AppSidebar keyboard and drawer accessibility', () => {
  it('expands the desktop rail when focus enters it and collapses when focus leaves', () => {
    const { container } = renderSidebar(false)
    const aside = desktopAside(container)
    const collapsed = aside.style.width
    // The width hover already expands to: focus must reach the same state.
    fireEvent.mouseEnter(aside)
    const expanded = aside.style.width
    fireEvent.mouseLeave(aside)
    expect(expanded).not.toBe(collapsed)
    expect(aside.style.width).toBe(collapsed)

    const firstLink = aside.querySelector('a')!
    act(() => firstLink.focus())
    expect(aside.style.width).toBe(expanded)

    // Focus moving between two links inside the rail must not collapse it.
    const secondLink = aside.querySelectorAll('a')[1]
    act(() => secondLink.focus())
    expect(aside.style.width).toBe(expanded)

    fireEvent.blur(secondLink, { relatedTarget: document.body })
    expect(aside.style.width).toBe(collapsed)
  })

  it('reveals the labels on keyboard focus, not on hover alone', () => {
    const { container } = renderSidebar(false)
    const rail = desktopAside(container).outerHTML
    expect(rail).toContain('group-has-[:focus-visible]/sidebar:opacity-100')
  })

  it('takes the closed mobile drawer out of the tab order and the accessibility tree', () => {
    const { container } = renderSidebar(false)
    const wrapper = drawer(container)
    expect(wrapper.hasAttribute('inert')).toBe(true)
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')
  })

  it('makes the open mobile drawer an interactive, labelled modal dialog', () => {
    const { container } = renderSidebar(true)
    const wrapper = drawer(container)
    expect(wrapper.hasAttribute('inert')).toBe(false)
    const dialog = screen.getByRole('dialog', { name: 'Navigation' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(wrapper.contains(dialog)).toBe(true)
  })

  it('closes the open drawer on Escape and ignores Escape while it is closed', () => {
    const onClose = vi.fn()
    const open = renderSidebar(true, onClose)
    onClose.mockClear() // the route-change effect reports once on mount
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    open.unmount()

    const closedClose = vi.fn()
    renderSidebar(false, closedClose)
    closedClose.mockClear()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(closedClose).not.toHaveBeenCalled()
  })

  it('moves focus into the drawer when it opens', () => {
    const { container } = renderSidebar(true)
    expect(drawer(container).contains(document.activeElement)).toBe(true)
  })

  it('wraps Tab and Shift+Tab inside the open drawer instead of leaving it', () => {
    const { container } = renderSidebar(true)
    const wrapper = drawer(container)
    const focusable = [...wrapper.querySelectorAll<HTMLElement>('a[href], button')].filter(
      (el) => !el.closest('.drawer-scrim')
    )
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    act(() => last.focus())
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
  })
})

describe('AppLayout drawer focus return', () => {
  it('returns focus to the Open Menu button when Escape closes the drawer', async () => {
    render(
      <MemoryRouter initialEntries={['/chase']}>
        <PersonaProvider>
          <ThemeProvider>
            <AppLayout>
              <p>page</p>
            </AppLayout>
          </ThemeProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    const trigger = screen.getByRole('button', { name: 'Open menu' })
    act(() => trigger.focus())
    fireEvent.click(trigger)
    expect(screen.getByRole('dialog', { name: 'Navigation' })).toBeTruthy()

    fireEvent.keyDown(document, { key: 'Escape' })
    // The dialog stays mounted (inert) but is no longer open.
    expect(document.querySelector('.drawer-scrim')!.getAttribute('data-open')).toBe('false')
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('returns focus to the Open Menu button when the Close menu button is used', async () => {
    function Harness() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <AppSidebar mobileOpen={open} onMobileClose={() => setOpen(false)} />
          <AppNav onMenuClick={() => setOpen(true)} />
        </>
      )
    }
    render(
      <MemoryRouter initialEntries={['/chase']}>
        <PersonaProvider>
          <ThemeProvider>
            <Harness />
          </ThemeProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    const trigger = screen.getByRole('button', { name: 'Open menu' })
    act(() => trigger.focus())
    fireEvent.click(trigger)
    const close = screen.getByRole('button', { name: 'Close menu' })
    act(() => close.focus())
    fireEvent.click(close)
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger))
  })
})
