import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { DEFAULT_PROJECT_SETTINGS, type Snapshot } from '@mortar/core'
import { PersonaProvider, type Persona } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { buildSnapshot } from '@/components/bookings/__tests__/snapshotFixture'
import { SalesChartPage } from '@/pages/SalesChartPage'

const state = vi.hoisted(() => ({ snapshot: null as Snapshot | null }))

vi.mock('@/components/sales-chart/webgl', () => ({ canUseWebGL: () => false }))
vi.mock('@/components/sales-chart/SalesChartBuilding', () => ({ default: () => <div data-testid="building" /> }))
vi.mock('@/lib/api', async () => ({
  fetchSnapshot: vi.fn(async () => state.snapshot),
  postTask: vi.fn(async () => ({})),
  postEvent: vi.fn(async () => ({})),
  postApplication: vi.fn(async () => ({}))
}))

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
Element.prototype.scrollIntoView = vi.fn()
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

// Booking prices in the fixture: BK-9001 550,000 · BK-9002 620,000 · BK-9003 480,000.
const UNITS: NonNullable<Snapshot['units']> = [
  { code: 'A-03-01', state: 'release_review', bookingId: 'BK-9001', heldBy: 'Nurul Aina' },
  { code: 'A-03-02', state: 'release_review', bookingId: 'BK-9002', heldBy: 'Nurul Aina' },
  { code: 'A-03-03', state: 'signed', bookingId: 'BK-9003', heldBy: 'Nurul Aina' },
  { code: 'A-03-03A', state: 'available', bookingId: null, heldBy: null }
]
const PATCH: Partial<Snapshot> = {
  projectSettings: { ...DEFAULT_PROJECT_SETTINGS, blocks: ['A'], minFloor: 3, maxFloor: 3, unitsPerFloor: 4 },
  units: UNITS
}

function LocationProbe() {
  const { search } = useLocation()
  return <div data-testid="location" data-search={search} />
}
const params = () => new URLSearchParams(screen.getByTestId('location').getAttribute('data-search')!)
const litCodes = () =>
  [...document.querySelectorAll('[data-lit="true"]')]
    .map((cell) => cell.getAttribute('aria-label')!.split(',')[0]!)
    .sort()

function renderPage(persona: Persona = 'manager', patch: Partial<Snapshot> = PATCH, entry = '/sales-chart') {
  state.snapshot = { ...buildSnapshot(), ...patch }
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <PersonaProvider initialPersona={persona}>
        <SnapshotProvider>
          <LocationProbe />
          <Routes>
            <Route path="/sales-chart" element={<SalesChartPage />} />
          </Routes>
        </SnapshotProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

/** RM 1,170,000 in whichever form the strip writes it: compact (RM 1.2m, RM 1.17m) or whole. */
const COMBINED_1_17M = /RM 1\.2m|RM 1\.17m|RM 1,170(,000|\.0k)/

const legend = async () => within(await screen.findByRole('list', { name: 'Unit states' }))

describe('Sales Chart clickable legend (A42)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.localStorage.setItem('mortar.salesChart.view', 'grid')
  })

  it('makes each of the six legend states a toggle button carrying its count', async () => {
    renderPage()
    const l = await legend()
    expect(l.getAllByRole('button')).toHaveLength(6)
    const signed = l.getByRole('button', { name: /SPA Signed/ })
    expect(signed.textContent).toContain('1')
    expect(signed.getAttribute('aria-pressed')).toBe('false')
  })

  it('highlights one state’s units, writes ?state= to the URL, and a second click clears it', async () => {
    renderPage()
    const l = await legend()
    fireEvent.click(l.getByRole('button', { name: /SPA Signed/ }))
    expect(params().get('state')).toBe('signed')
    expect(litCodes()).toEqual(['A-03-03'])
    expect(l.getByRole('button', { name: /SPA Signed/ }).getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(l.getByRole('button', { name: /SPA Signed/ }))
    expect(params().has('state')).toBe(false)
    expect(document.querySelector('[data-lit]')).toBeNull()
  })

  it('can highlight stock that no booking holds', async () => {
    renderPage()
    fireEvent.click((await legend()).getByRole('button', { name: /Available/ }))
    expect(litCodes()).toEqual(['A-03-03A'])
  })

  it('opens a deep link already isolating that state, and ignores an unknown state', async () => {
    const deep = renderPage('manager', PATCH, '/sales-chart?state=signed')
    await legend()
    expect(litCodes()).toEqual(['A-03-03'])
    deep.unmount()

    renderPage('manager', PATCH, '/sales-chart?state=nonsense')
    await legend()
    expect(document.querySelector('[data-lit]')).toBeNull()
  })

  it('intersects a state with the Release Review filter instead of replacing it', async () => {
    renderPage('manager', PATCH, '/sales-chart?filter=release_review')
    const l = await legend()
    expect(litCodes()).toEqual(['A-03-01', 'A-03-02'])
    fireEvent.click(l.getByRole('button', { name: /SPA Signed/ }))
    expect(litCodes()).toEqual([])
  })
})

describe('Sales Chart matched-units strip (A42)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.localStorage.setItem('mortar.salesChart.view', 'grid')
  })

  it('shows no strip while nothing narrows the chart', async () => {
    renderPage()
    await legend()
    expect(screen.queryByRole('region', { name: 'Matched Units' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^A-03-01,/ }))
    expect(screen.getByRole('region', { name: 'Selected Unit' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Matched Units' })).toBeNull()
  })

  it('lists the matched units with their count and combined full booking price', async () => {
    renderPage('manager', PATCH, '/sales-chart?filter=release_review')
    const strip = await screen.findByRole('region', { name: 'Matched Units' })
    expect(within(strip).getByText('2')).toBeTruthy()
    expect(within(strip).getByRole('heading', { name: 'Matched Units' })).toBeTruthy()
    expect(strip.textContent).toMatch(/full booking price/i)
    expect(strip.textContent).toMatch(COMBINED_1_17M)
    expect(within(strip).getByRole('button', { name: /A-03-01/ })).toBeTruthy()
    expect(within(strip).getByRole('button', { name: /A-03-02/ })).toBeTruthy()
    expect(within(strip).queryByRole('button', { name: /A-03-03/ })).toBeNull()
    // Buyer and price sit on each row.
    expect(strip.textContent).toContain('Raymond Tan Wei Hong')
    expect(strip.textContent).toMatch(/RM 550(\.0)?k|RM 550,000/)
  })

  it('opens the unit’s card when a row is clicked, without hunting through the grid', async () => {
    renderPage('manager', PATCH, '/sales-chart?filter=release_review')
    const strip = await screen.findByRole('region', { name: 'Matched Units' })
    fireEvent.click(within(strip).getByRole('button', { name: /A-03-02/ }))
    const card = screen.getByRole('region', { name: 'Selected Unit' })
    expect(card.textContent).toContain('A-03-02')
  })

  it('follows a legend state too', async () => {
    renderPage('manager', PATCH, '/sales-chart?state=signed')
    const strip = await screen.findByRole('region', { name: 'Matched Units' })
    expect(strip.textContent).toMatch(/RM 480(\.0)?k|RM 480,000/)
    expect(within(strip).getAllByRole('button')).toHaveLength(1)
  })

  it('does not draw a strip for a state with no booked units, and never shows a made-up price', async () => {
    renderPage('manager', PATCH, '/sales-chart?state=available')
    await legend()
    expect(document.body.textContent).not.toMatch(/NaN|undefined|RM 0\b/)
    const strip = screen.queryByRole('region', { name: 'Matched Units' })
    if (strip) expect(within(strip).queryAllByRole('button')).toHaveLength(0)
  })

  it('lists only units a Sales Admin can open, naming no other desk’s buyer or price', async () => {
    renderPage(
      'sales-admin',
      {
        ...PATCH,
        units: [
          ...UNITS.slice(0, 2),
          { code: 'A-03-03A', state: 'release_review', bookingId: null, heldBy: 'Farah Izzati' }
        ]
      },
      '/sales-chart?filter=release_review'
    )
    const strip = await screen.findByRole('region', { name: 'Matched Units' })
    expect(within(strip).queryByRole('button', { name: /A-03-03A/ })).toBeNull()
    expect(strip.textContent).toMatch(COMBINED_1_17M)
  })
})
