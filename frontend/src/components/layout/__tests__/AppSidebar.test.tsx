import { useEffect } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { PERSONA_PAGES, PERSONA_STORAGE_KEY, PersonaProvider, type Persona } from '@/lib/persona'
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

const GROUP_NAMES = ['Work', 'Bring In', 'Plan', 'Account'] as const
const ALL_PERSONAS: Persona[] = ['sales-admin', 'loan-admin', 'legal-admin', 'manager']

const pagesNav = () => within(screen.getByRole('navigation', { name: 'Pages' }))

function groupHeader(name: (typeof GROUP_NAMES)[number]) {
  return pagesNav().getByRole('button', { name: new RegExp(`^${name}\\b`, 'i') })
}

function groupPanel(header: HTMLElement) {
  const controlsId = header.getAttribute('aria-controls')
  if (!controlsId) throw new Error(`Missing aria-controls on group header: ${header.textContent}`)
  const panel = document.getElementById(controlsId)
  if (!panel) throw new Error(`Missing controlled panel #${controlsId}`)
  return panel
}

function expandAllGroups() {
  for (const name of GROUP_NAMES) {
    const header = groupHeader(name)
    if (header.getAttribute('aria-expanded') !== 'true') {
      fireEvent.click(header)
    }
  }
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
    'shows Work, Bring In, Plan and Account groups with icon, name and description for %s',
    (persona) => {
      window.localStorage.setItem(PERSONA_STORAGE_KEY, persona)
      window.localStorage.setItem('mortar.profile', persona)
      renderSidebar()

      for (const name of GROUP_NAMES) {
        const header = groupHeader(name)
        expect(header.getAttribute('aria-expanded')).toMatch(/^(true|false)$/)
        expect(header.getAttribute('aria-controls')).toBeTruthy()
        expect(header.querySelector('span.size-7 > svg')).not.toBeNull()
        const stripped = (header.textContent ?? '').replace(name, '').trim()
        expect(stripped.length).toBeGreaterThan(0)
      }
    }
  )

  it.each(ALL_PERSONAS)(
    'places every allowed page for %s in exactly one group, with Settings in Account and Upload Document in Bring In',
    (persona) => {
      window.localStorage.setItem(PERSONA_STORAGE_KEY, persona)
      window.localStorage.setItem('mortar.profile', persona)
      renderSidebar()
      expandAllGroups()

      const allowed = PERSONA_PAGES.filter((p) => p.personas.includes(persona)).map((p) => p.to)
      const disallowed = PERSONA_PAGES.filter((p) => !p.personas.includes(persona)).map((p) => p.to)

      const seenHrefs: string[] = []
      for (const name of GROUP_NAMES) {
        const panel = groupPanel(groupHeader(name))
        const links = within(panel).getAllByRole('link')
        expect(links.length).toBeGreaterThan(0)
        for (const link of links) {
          seenHrefs.push(link.getAttribute('href')!)
        }
      }

      expect(new Set(seenHrefs).size).toBe(seenHrefs.length)
      expect([...seenHrefs].sort()).toEqual([...allowed].sort())
      for (const forbidden of disallowed) {
        expect(seenHrefs).not.toContain(forbidden)
      }

      const accountLinks = within(groupPanel(groupHeader('Account')))
        .getAllByRole('link')
        .map((a) => a.getAttribute('href'))
      expect(accountLinks).toContain('/settings')

      const bringInLinks = within(groupPanel(groupHeader('Bring In')))
        .getAllByRole('link')
        .map((a) => a.getAttribute('href'))
      expect(bringInLinks).toContain('/documents/upload')

      expect(
        pagesNav()
          .getByRole('link', { name: /Overview/ })
          .getAttribute('aria-current')
      ).toBe('page')
    }
  )

  it('shows My Queue count on closed Work group and no chip on closed Bring In when snapshot has no pending documents', () => {
    data.cases = [stalledCase('BK-9001'), stalledCase('BK-0040')]
    renderSidebar()

    const work = groupHeader('Work')
    if (work.getAttribute('aria-expanded') === 'true') {
      fireEvent.click(work)
    }
    expect(work.getAttribute('aria-expanded')).toBe('false')
    expect(work.textContent).toContain('2')

    const bringIn = groupHeader('Bring In')
    if (bringIn.getAttribute('aria-expanded') === 'true') {
      fireEvent.click(bringIn)
    }
    expect(bringIn.getAttribute('aria-expanded')).toBe('false')
    expect(bringIn.textContent).not.toMatch(/\d+/)
  })

  it('persists each group open state in localStorage across remounts', () => {
    const first = renderSidebar()
    const account = groupHeader('Account')
    const initialExpanded = account.getAttribute('aria-expanded') === 'true'
    fireEvent.click(account)
    expect(account.getAttribute('aria-expanded')).toBe(String(!initialExpanded))
    expect(window.localStorage.length).toBeGreaterThan(0)
    first.unmount()

    const second = renderSidebar()
    expect(groupHeader('Account').getAttribute('aria-expanded')).toBe(String(!initialExpanded))
    second.unmount()

    window.localStorage.clear()
    renderSidebar()
    expect(groupHeader('Account').getAttribute('aria-expanded')).toBe(String(initialExpanded))
  })

  it('keeps Bookings highlighted on a case', () => {
    renderSidebar('/bookings/BK-9001')
    const work = groupHeader('Work')
    if (work.getAttribute('aria-expanded') !== 'true') {
      fireEvent.click(work)
    }
    expect(
      pagesNav()
        .getByRole('link', { name: /Bookings/ })
        .getAttribute('aria-current')
    ).toBe('page')
  })

  it('renders the Drop A File Or Paste A Message slot above the groups and navigates to /documents/upload on click', () => {
    renderSidebar()
    const slot = screen.getByRole('button', { name: /Drop A File Or Paste A Message/i })
    const nav = screen.getByRole('navigation', { name: 'Pages' })
    expect(slot.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    fireEvent.click(slot)
    expect(screen.getByTestId('location').textContent).toBe('/documents/upload')
  })

  it('navigates to /documents/upload with React Router state { bringIn: { files } } when files are dropped on the slot', () => {
    let navState: unknown = null
    renderSidebar('/chase', undefined, (s) => {
      navState = s
    })
    const slot = screen.getByRole('button', { name: /Drop A File Or Paste A Message/i })
    const fileA = new File(['offer'], 'offer.pdf', { type: 'application/pdf' })
    const fileB = new File(['ic'], 'ic.png', { type: 'image/png' })

    fireEvent.dragOver(slot, { dataTransfer: { files: [fileA, fileB] } })
    fireEvent.drop(slot, { dataTransfer: { files: [fileA, fileB] } })

    expect(screen.getByTestId('location').textContent).toBe('/documents/upload')
    expect(navState).toEqual({ bringIn: { files: [fileA, fileB] } })
  })

  it('hides the Drop A File Or Paste A Message slot when the active persona cannot open /documents/upload', () => {
    const uploadPage = PERSONA_PAGES.find((p) => p.to === '/documents/upload')!
    const originalPersonas = [...uploadPage.personas]
    ;(uploadPage as { personas: Persona[] }).personas = ['manager']
    try {
      window.localStorage.setItem(PERSONA_STORAGE_KEY, 'sales-admin')
      window.localStorage.setItem('mortar.profile', 'sales-admin')
      renderSidebar()
      expect(screen.queryByRole('button', { name: /Drop A File Or Paste A Message/i })).toBeNull()
    } finally {
      ;(uploadPage as { personas: readonly Persona[] }).personas = originalPersonas
    }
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
