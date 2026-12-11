import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { PERSONA_STORAGE_KEY, PersonaProvider } from '@/lib/persona'
import { ThemeProvider } from '@/hooks/useTheme'
import type { CaseSummary } from '@mortar/core'
import { snapshot, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { AppSidebar } from '../AppSidebar'

const data = vi.hoisted(() => ({ cases: [] as CaseSummary[] }))
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: snapshot(), loading: false, error: null, refresh: vi.fn() }),
  useCases: () => data.cases
}))

// The desktop shell unless a test turns `desktop` off; reduced motion settles every move at once.
const screenSize = vi.hoisted(() => ({ desktop: true }))
vi.hoisted(() => {
  window.matchMedia = (query: string) =>
    ({
      matches: query.includes('min-width') ? screenSize.desktop : query.includes('reduce'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false
    }) as unknown as MediaQueryList
})

function LocationProbe() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname + location.search}</p>
}

function renderSidebar(path = '/chase', mobileOpen?: boolean) {
  screenSize.desktop = mobileOpen === undefined
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PersonaProvider>
        <ThemeProvider>
          <AppSidebar mobileOpen={mobileOpen} onMobileClose={() => {}} />
          <Routes>
            <Route path="*" element={<LocationProbe />} />
          </Routes>
        </ThemeProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

const pages = () => within(screen.getByRole('navigation', { name: 'Pages' }))
const hrefs = () =>
  pages()
    .getAllByRole('link')
    .map((a) => a.getAttribute('href'))

afterEach(() => {
  window.localStorage.clear()
  data.cases = []
})

describe('AppSidebar', () => {
  it('keeps the closed mobile scrim inert so it cannot swallow taps', () => {
    const { container } = renderSidebar('/chase', false)
    const scrim = container.querySelector('.drawer-scrim')!

    // globals.css gates pointer events on data-open="true"; the closed wrapper
    // must stay pointer-events-none or the invisible scrim eats every tap.
    expect(scrim.getAttribute('data-open')).toBe('false')
    expect(scrim.parentElement!.className).toContain('pointer-events-none')
  })

  it('opens the scrim and drawer when mobileOpen is set', () => {
    const { container } = renderSidebar('/chase', true)
    const scrim = container.querySelector('.drawer-scrim')!

    expect(scrim.getAttribute('data-open')).toBe('true')
    expect(scrim.parentElement!.className).not.toContain('pointer-events-none')
  })

  it('gives a Sales Admin three labelled pages, Overview first', () => {
    renderSidebar()
    expect(hrefs()).toEqual(['/chase', '/bookings', '/sales-chart'])
    expect(
      pages()
        .getByRole('link', { name: /Overview/ })
        .getAttribute('aria-current')
    ).toBe('page')
    expect(hrefs()).not.toContain('/documents/upload')
  })

  it('counts My Queue beside Overview, not only the tasks due today', () => {
    // Two stalled cases are the Sales Admin's next move; no task is due.
    data.cases = [stalledCase('BK-9001'), stalledCase('BK-0040')]
    renderSidebar()
    expect(pages().getByRole('link', { name: /Overview/ }).textContent).toContain('2')
  })

  it('gives a Legal Admin Overview, Legal and Bookings', () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'legal-admin')
    renderSidebar()
    expect(hrefs()).toEqual(['/chase', '/legal', '/bookings'])
  })

  it('gives the Manager six pages, Legal last', () => {
    window.localStorage.setItem('mortar.profile', 'manager')
    renderSidebar()
    expect(hrefs()).toEqual(['/chase', '/team', '/forecast', '/sales-chart', '/bookings', '/legal'])
  })

  it('keeps Bookings highlighted on a case', () => {
    renderSidebar('/bookings/BK-9001')
    expect(
      pages()
        .getByRole('link', { name: /Bookings/ })
        .getAttribute('aria-current')
    ).toBe('page')
  })

  it('shows the Add and Ask AI buttons and the slash search, with no Simulated Data footer', () => {
    renderSidebar()
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ask Mortar AI' }).getAttribute('data-tour')).toBe('ask-mortar')
    expect(screen.getByRole('button', { name: 'Search bookings' }).getAttribute('aria-keyshortcuts')).toBe('/')
    expect(screen.queryByText(/Simulated Data/)).toBeNull()
  })

  it('turns the Light and Dark switch into one round theme button when the sidebar collapses, and back', async () => {
    renderSidebar()
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(await screen.findByRole('button', { name: /^Switch to (dark|light) theme$/ })).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('radiogroup', { name: 'Theme' })).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }))
    expect(await screen.findByRole('radiogroup', { name: 'Theme' })).toBeTruthy()
  })

  it('opens Find A Booking on the slash key and goes to the picked case', () => {
    renderSidebar()
    fireEvent.keyDown(window, { key: '/' })
    const dialog = screen.getByRole('dialog', { name: 'Find A Booking' })
    fireEvent.click(within(dialog).getAllByRole('button')[0])
    expect(screen.getByTestId('location').textContent).toMatch(/^\/bookings\/BK-/)
  })
})
