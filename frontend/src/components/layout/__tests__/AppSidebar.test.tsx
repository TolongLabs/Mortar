import { useEffect } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { PERSONA_PAGES, PERSONA_STORAGE_KEY, PersonaProvider, sidebarGroupsFor, type Persona } from '@/lib/persona'
import { ThemeProvider } from '@/hooks/useTheme'
import type { CaseSummary } from '@mortar/core'
import { snapshot, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { AppSidebar } from '../AppSidebar'
import { SIDEBAR_GROUP_TITLES } from '../SidebarGroup'

const data = vi.hoisted(() => ({ cases: [] as CaseSummary[] }))
const SNAP = snapshot()
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchTellContext: vi.fn(async () => ({ offers: {}, bankers: {} }))
}))
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: vi.fn() }),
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

function LocationProbe({ onState }: { onState?: (state: unknown) => void }) {
  const location = useLocation()
  useEffect(() => {
    onState?.(location.state)
  }, [location.state, onState])
  return <p data-testid="location">{location.pathname + location.search}</p>
}

function renderSidebar(path = '/chase', mobileOpen?: boolean, onState?: (state: unknown) => void) {
  screenSize.desktop = mobileOpen === undefined
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PersonaProvider>
        <ThemeProvider>
          <AppSidebar mobileOpen={mobileOpen} onMobileClose={() => {}} />
          <Routes>
            <Route path="*" element={<LocationProbe onState={onState} />} />
          </Routes>
        </ThemeProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

const ALL_PERSONAS: Persona[] = ['sales-admin', 'loan-admin', 'legal-admin', 'manager']

const pagesNav = () => within(screen.getByRole('navigation', { name: 'Pages' }))

const hrefsIn = (group: HTMLElement) =>
  within(group)
    .getAllByRole('link')
    .map((a) => a.getAttribute('href'))

function signInAs(persona: Persona) {
  window.localStorage.setItem(PERSONA_STORAGE_KEY, persona)
  window.localStorage.setItem('mortar.profile', persona)
}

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

  it.each(ALL_PERSONAS)(
    'shows Work, Bring In and Plan as quiet labels with no tile, description or fold for %s',
    (persona) => {
      signInAs(persona)
      renderSidebar()

      const groups = pagesNav().getAllByRole('group')
      expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(
        sidebarGroupsFor(persona).map((g) => SIDEBAR_GROUP_TITLES[g.id])
      )
      for (const group of groups) {
        expect(within(group).queryByRole('button')).toBeNull()
        expect(group.querySelector('svg')).toBeNull()
        expect(group.querySelector('[aria-hidden="true"]')?.textContent).toBe(group.getAttribute('aria-label'))
      }
      expect(pagesNav().queryByRole('group', { name: 'Account' })).toBeNull()
      expect(
        screen.queryByText(/Bookings to chase today|Letters and WhatsApps in|What will sign this quarter|Your profile/)
      ).toBeNull()
    }
  )

  it.each(ALL_PERSONAS)(
    'places every page %s may open, except Settings, in exactly one group, with Upload Document in Bring In',
    (persona) => {
      signInAs(persona)
      renderSidebar()

      const allowed = PERSONA_PAGES.filter((p) => p.personas.includes(persona) && p.to !== '/settings').map((p) => p.to)
      const disallowed = PERSONA_PAGES.filter((p) => !p.personas.includes(persona)).map((p) => p.to)
      const seen = pagesNav()
        .getAllByRole('group')
        .flatMap((group) => hrefsIn(group))

      expect(new Set(seen).size).toBe(seen.length)
      expect([...seen].sort()).toEqual([...allowed].sort())
      for (const forbidden of disallowed) {
        expect(seen).not.toContain(forbidden)
      }
      expect(seen).not.toContain('/settings')
      expect(hrefsIn(pagesNav().getByRole('group', { name: 'Bring In' }))).toContain('/documents/upload')
      expect(hrefsIn(pagesNav().getByRole('group', { name: 'Plan' }))).toContain('/forecast')
      expect(
        pagesNav()
          .getByRole('link', { name: /Overview/ })
          .getAttribute('aria-current')
      ).toBe('page')
    }
  )

  it("orders the Manager's Work links Overview, Sales Chart, Bookings, Legal, and Plan links Team, Forecast", () => {
    signInAs('manager')
    renderSidebar()
    expect(hrefsIn(pagesNav().getByRole('group', { name: 'Work' }))).toEqual([
      '/chase',
      '/sales-chart',
      '/bookings',
      '/legal'
    ])
    expect(hrefsIn(pagesNav().getByRole('group', { name: 'Plan' }))).toEqual(['/team', '/forecast', '/what-works'])
  })

  it('keeps every link open on first load, so Team and Forecast need no click', () => {
    signInAs('manager')
    renderSidebar()
    for (const name of [/Team/, /Forecast/]) {
      const link = pagesNav().getByRole('link', { name })
      expect(link.closest('[inert]')).toBeNull()
      expect(link.closest('[aria-hidden="true"]')).toBeNull()
    }
    expect(window.localStorage.getItem('mortar.sidebar.groups')).toBeNull()
  })

  it('counts the cases Overview lists for the desk beside Overview, once the bankers are in', async () => {
    // Two buyers in doubt to call.
    data.cases = [stalledCase('BK-9001', { buyerConcern: true }), stalledCase('BK-0040', { buyerConcern: true })]
    renderSidebar()
    const overview = pagesNav().getByRole('link', { name: /Overview/ })
    expect(overview.textContent).toBe('Overview')
    await waitFor(() => expect(overview.textContent).toContain('2'))
    expect(within(pagesNav().getByRole('group', { name: 'Work' })).getByRole('link', { name: /Overview/ })).toBe(
      overview
    )
  })

  it('keeps Bookings highlighted on a case', () => {
    renderSidebar('/bookings/BK-9001')
    expect(
      pagesNav()
        .getByRole('link', { name: /^Bookings/ })
        .getAttribute('aria-current')
    ).toBe('page')
  })

  it.each(ALL_PERSONAS)('has no Drop A File Or Paste A Message slot for %s', (persona) => {
    signInAs(persona)
    renderSidebar()
    expect(screen.queryByRole('button', { name: /Drop A File Or Paste A Message/i })).toBeNull()
    expect(screen.queryByText(/Drop A File Or Paste A Message/)).toBeNull()
  })

  it('swaps the group labels for hairlines in the collapsed rail and keeps the group names', async () => {
    renderSidebar()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    await waitFor(() => expect(pagesNav().queryByText('Bring In')).toBeNull())
    expect(pagesNav().getAllByRole('group')).toHaveLength(3)
    expect(document.querySelectorAll('[data-group] .h-px')).toHaveLength(2)
    expect(pagesNav().getByRole('group', { name: 'Plan' })).toBeTruthy()
  })

  it('shows the Add and Ask buttons and the slash search, with no Simulated Data footer', () => {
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

  it('swaps the two words for one button to Mortar AI when the sidebar collapses, and back', () => {
    renderSidebar()
    const inert = (el: Element) => el.closest('[inert]') !== null
    const one = () => screen.getByRole('link', { name: 'Go To Mortar AI' })
    const words = () => screen.getByRole('navigation', { name: 'Switch view' })
    expect([inert(words()), inert(one())]).toEqual([false, true])
    expect(words().querySelector('svg, img')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect([inert(words()), inert(one())]).toEqual([true, false])
    expect(one().getAttribute('href')).toBe('/ai')
    expect(one().querySelector('img')!.getAttribute('src')).toBe('/ai-mascot-avatar.png')
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }))
    expect([inert(words()), inert(one())]).toEqual([false, true])
  })

  it('opens Find A Booking on the slash key while the drawer is closed, not while it is open', () => {
    const { unmount } = renderSidebar('/chase', false)
    fireEvent.keyDown(window, { key: '/' })
    expect(screen.getByRole('dialog', { name: 'Find A Booking' })).toBeTruthy()
    unmount()
    renderSidebar('/chase', true)
    fireEvent.keyDown(window, { key: '/' })
    expect(screen.queryByRole('dialog', { name: 'Find A Booking' })).toBeNull()
  })

  it('opens Find A Booking on the slash key and goes to the picked case', () => {
    renderSidebar()
    fireEvent.keyDown(window, { key: '/' })
    const dialog = screen.getByRole('dialog', { name: 'Find A Booking' })
    fireEvent.click(within(dialog).getAllByRole('button')[0])
    expect(screen.getByTestId('location').textContent).toMatch(/^\/bookings\/BK-/)
  })
})
