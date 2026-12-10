import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { PERSONA_STORAGE_KEY, PersonaProvider } from '@/lib/persona'
import { ThemeProvider } from '@/hooks/useTheme'
import { snapshot } from '@/pages/__tests__/mockSnapshot'
import { AppSidebar } from '../AppSidebar'

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: snapshot(), loading: false, error: null, refresh: vi.fn() }),
  useCases: () => []
}))

// The desktop shell: the `lg` query matches, and reduced motion settles every move at once.
vi.hoisted(() => {
  window.matchMedia = (query: string) =>
    ({
      matches: query.includes('min-width') || query.includes('reduce'),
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

function renderSidebar(path = '/chase') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PersonaProvider>
        <ThemeProvider>
          <AppSidebar />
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

afterEach(() => window.localStorage.clear())

describe('AppSidebar', () => {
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

  it('gives a Legal Admin Overview, Legal and Bookings', () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'legal-admin')
    renderSidebar()
    expect(hrefs()).toEqual(['/chase', '/legal', '/bookings'])
  })

  it('gives the Manager five pages', () => {
    window.localStorage.setItem('mortar.profile', 'manager')
    renderSidebar()
    expect(hrefs()).toEqual(['/chase', '/team', '/forecast', '/sales-chart', '/bookings'])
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

  it('opens Find A Booking on the slash key and goes to the picked case', () => {
    renderSidebar()
    fireEvent.keyDown(window, { key: '/' })
    const dialog = screen.getByRole('dialog', { name: 'Find A Booking' })
    fireEvent.click(within(dialog).getAllByRole('button')[0])
    expect(screen.getByTestId('location').textContent).toMatch(/^\/bookings\/BK-/)
  })
})
