import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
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

// `screen.desktop` flips the `lg` query; reduced motion is on by default so transitions settle at once.
const screenSize = vi.hoisted(() => ({ desktop: false, reduceMotion: true }))

vi.hoisted(() => {
  window.matchMedia = (query: string) =>
    ({
      matches: query.includes('min-width')
        ? screenSize.desktop
        : query.includes('reduce')
          ? screenSize.reduceMotion
          : false,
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

function renderSidebar(mobileOpen: boolean, onMobileClose = () => {}, desktop = false) {
  screenSize.desktop = desktop
  return render(
    <MemoryRouter initialEntries={['/chase']}>
      <PersonaProvider>
        <ThemeProvider>
          <AppSidebar mobileOpen={mobileOpen} onMobileClose={onMobileClose} />
        </ThemeProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

describe('AppSidebar keyboard and drawer accessibility', () => {
  beforeEach(() => {
    screenSize.reduceMotion = true
  })

  it('shows every label without hover, and collapses to the rail from the logo tile by keyboard', async () => {
    window.localStorage.clear()
    const { container } = renderSidebar(false, () => {}, true)
    const aside = desktopAside(container)
    expect(aside.getAttribute('data-state')).toBe('expanded')
    expect(aside.style.width).toBe('232px')
    // Ensure Work group is open so Overview is visible without hover.
    const workHeader = within(screen.getByRole('navigation', { name: 'Pages' })).getByRole('button', {
      name: /^Work\b/i
    })
    if (workHeader.getAttribute('aria-expanded') !== 'true') {
      fireEvent.click(workHeader)
    }
    expect(screen.getByRole('link', { name: /Overview/ }).textContent).toContain('Overview')

    const toggle = screen.getByRole('button', { name: 'Collapse sidebar' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    act(() => toggle.focus())
    fireEvent.click(toggle)
    expect(aside.getAttribute('data-state')).toBe('collapsed')
    await vi.waitFor(() => expect(aside.style.width).toBe('72px'))
    // A collapsed link keeps its name for assistive technology.
    expect(screen.getByRole('link', { name: 'Overview' })).toBeTruthy()
    expect(window.localStorage.getItem('mortar.sidebar.collapsed')).toBe('1')

    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }))
    expect(aside.getAttribute('data-state')).toBe('expanded')
    window.localStorage.clear()
  })

  it('toggles a group panel via aria-expanded and aria-controls when its header button is activated', () => {
    window.localStorage.clear()
    renderSidebar(false, () => {}, true)
    const nav = within(screen.getByRole('navigation', { name: 'Pages' }))
    const accountHeader = nav.getByRole('button', { name: /^Account\b/i })
    const controlsId = accountHeader.getAttribute('aria-controls')
    expect(controlsId).toBeTruthy()

    const panel = document.getElementById(controlsId!)
    expect(panel).not.toBeNull()

    const wasExpanded = accountHeader.getAttribute('aria-expanded') === 'true'
    act(() => accountHeader.focus())
    fireEvent.click(accountHeader)
    expect(accountHeader.getAttribute('aria-expanded')).toBe(String(!wasExpanded))

    fireEvent.click(accountHeader)
    expect(accountHeader.getAttribute('aria-expanded')).toBe(String(wasExpanded))
  })

  it('honours prefers-reduced-motion when opening and closing a group', async () => {
    window.localStorage.clear()
    screenSize.reduceMotion = true
    renderSidebar(false, () => {}, true)
    const nav = within(screen.getByRole('navigation', { name: 'Pages' }))
    const accountHeader = nav.getByRole('button', { name: /^Account\b/i })
    const panel = document.getElementById(accountHeader.getAttribute('aria-controls')!)!
    // A zero duration lands on the first frame; the full 0.22s transition
    // would still be near its starting opacity after this wait.
    const afterOneFrame = async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10))
      })
    }

    if (accountHeader.getAttribute('aria-expanded') === 'true') {
      fireEvent.click(accountHeader)
      await afterOneFrame()
      expect(panel.style.opacity).toBe('0')
    }

    fireEvent.click(accountHeader)
    expect(accountHeader.getAttribute('aria-expanded')).toBe('true')
    await afterOneFrame()
    expect(panel.style.opacity).toBe('1')
    await vi.waitFor(() => {
      expect(panel.getAttribute('aria-hidden')).not.toBe('true')
      expect(within(panel).getByRole('link', { name: /Settings/ })).toBeTruthy()
    })

    fireEvent.click(accountHeader)
    expect(accountHeader.getAttribute('aria-expanded')).toBe('false')
    await afterOneFrame()
    expect(panel.style.opacity).toBe('0')
    expect(panel.getAttribute('aria-hidden')).toBe('true')
  })

  it('hides search, Add and Ask AI from the tab order in the collapsed rail', () => {
    window.localStorage.setItem('mortar.sidebar.collapsed', '1')
    const { container } = renderSidebar(false, () => {}, true)
    const search = screen.getByRole('button', { name: 'Search bookings', hidden: true })
    expect(search.closest('[inert]')).toBeTruthy()
    expect(desktopAside(container).getAttribute('data-state')).toBe('collapsed')
    window.localStorage.clear()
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
  beforeEach(() => {
    screenSize.desktop = false
  })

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
