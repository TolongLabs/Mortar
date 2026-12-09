import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_PROFILES, type Snapshot } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { booking, snapshot } from './mockSnapshot'

const SNAP: Snapshot = snapshot({
  bookings: [
    booking('BK-9001'),
    booking('BK-0040', { unit: 'A-15-05', priceRm: 756000 }),
    booking('BK-0001', { unit: 'B-01-01', priceRm: 480000, bookingDate: '2026-07-10' })
  ],
  events: [
    {
      id: 'EV-1',
      bookingId: 'BK-0001',
      applicationId: null,
      track: 'loan',
      kind: 'booked',
      occurredAt: '2026-07-10T10:00:00+08:00',
      recordedAt: '2026-07-10T10:05:00+08:00',
      reportedBy: 'Fixture',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'generator',
      messageId: null,
      document: null,
      note: null
    },
    {
      id: 'EV-2',
      bookingId: 'BK-0001',
      applicationId: null,
      track: 'legal',
      kind: 'spa_signed',
      occurredAt: '2026-07-28T10:00:00+08:00',
      recordedAt: '2026-07-28T10:05:00+08:00',
      reportedBy: 'Fixture',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'generator',
      messageId: null,
      document: null,
      note: null
    }
  ]
})

let current: Snapshot | null = SNAP
let currentError: string | null = null
let refreshCalls = 0

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({
    snapshot: current,
    loading: false,
    error: currentError,
    refresh: async () => {
      refreshCalls += 1
    }
  }),
  useCases: () => []
}))

import { ForecastPage } from '@/pages/ForecastPage'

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

function CurrentLocation() {
  const { search } = useLocation()
  return (
    <output aria-label="Query String" role="note">
      {search}
    </output>
  )
}

function renderPage(profile = 'sales-nurul-aina', entry = '/forecast') {
  window.localStorage.setItem('mortar.profile', profile)
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <PersonaProvider>
        <ForecastPage />
        <CurrentLocation />
      </PersonaProvider>
    </MemoryRouter>
  )
}

const documentTitles = [
  'Signing Outlook',
  'Approved, Awaiting SPA',
  'Where Bookings Are Waiting',
  'Conversion And Turnaround',
  'Lost Bookings'
]

const canonicalQuestions = [
  'Explain the SPA signing outlook and its booking-day-30 deadline.',
  'Which approved bookings are still awaiting their SPA?',
  'Where are our unsigned bookings waiting, including older bookings?',
  'What do our recorded conversion rates and completed signing times show?',
  'What do our cancelled or lapsed bookings and second-bank follow-ups show?'
]

describe('ForecastPage', () => {
  beforeEach(() => {
    window.localStorage.clear()
    current = SNAP
    currentError = null
    refreshCalls = 0
  })

  it('shows the records date and opens Signing Outlook in the workspace', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Forecast' })).toBeTruthy()
    expect(screen.getByText('Records To 18 Sep 2026')).toBeTruthy()
    expect(screen.getByText('Expected SPAs By Day 30')).toBeTruthy()
    expect(screen.getByText('Likely Range')).toBeTruthy()
    expect(screen.getByText('Bookings In The Estimate')).toBeTruthy()
    const rail = screen.getByRole('navigation', { name: 'Reports' })
    expect(within(rail).getAllByRole('button')).toHaveLength(5)
    expect(
      within(rail)
        .getByRole('button', { name: /Signing Outlook/ })
        .getAttribute('aria-current')
    ).toBe('true')
    expect(screen.getByRole('region', { name: 'Signing Outlook' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Bookings/ })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps all five reports available to every forecast persona', () => {
    const labels = {
      manager: 'All Bookings',
      'sales-admin': 'Your Bookings',
      'loan-admin': 'Bookings Assigned To You',
      'legal-admin': 'Bookings Assigned To You'
    }

    for (const { id, persona } of DEMO_PROFILES) {
      const { unmount } = renderPage(id)
      const rail = screen.getByRole('navigation', { name: 'Reports' })
      expect(within(rail).getAllByRole('button')).toHaveLength(5)
      expect(screen.getByText(labels[persona])).toBeTruthy()
      unmount()
    }
  })

  it('uses the booking snapshot date and names project history separately from accessible cases', () => {
    current = snapshot({
      ...SNAP,
      forecastModel: {
        version: 1,
        asOf: '2026-09-16',
        refreshedAt: '2026-09-16T09:00:00+08:00',
        nextRefreshAt: '2026-09-23T09:00:00+08:00',
        groups: {},
        stages: [],
        overall: { signed: 3, resolved: 8 }
      }
    })

    renderPage()
    expect(screen.getByText('Records To 18 Sep 2026')).toBeTruthy()
    const rail = screen.getByRole('navigation', { name: 'Reports' })
    expect(
      within(rail).getByText('Rates use project-wide history to 16 Sep 2026. Case rows show your bookings only.')
    ).toBeTruthy()
  })

  it('shows unavailable forecast figures without hiding operational reports', () => {
    current = snapshot({ bookings: [booking('BK-NO-HISTORY')], applications: [], events: [] })

    renderPage()
    expect(screen.getByRole('status').textContent).toMatch(/needs more resolved booking history/i)
    expect(screen.getByRole('button', { name: /Signing Outlook/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Approved, Awaiting SPA/ })).toBeTruthy()
  })

  it('keeps supported zero separate from unavailable history', () => {
    current = snapshot({
      bookings: [booking('BK-SIGNED', { bookingDate: '2026-07-01' })],
      events: [
        {
          id: 'EV-SIGNED',
          bookingId: 'BK-SIGNED',
          applicationId: null,
          track: 'legal',
          kind: 'spa_signed',
          occurredAt: '2026-07-20T10:00:00+08:00',
          recordedAt: '2026-07-20T10:05:00+08:00',
          reportedBy: 'Fixture',
          verifiedBy: 'Nurul Aina',
          status: 'confirmed',
          source: 'generator',
          messageId: null,
          document: null,
          note: null
        }
      ]
    })

    renderPage()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getAllByText('Expected SPAs By Day 30')[0]?.parentElement?.textContent).toContain('0')
    expect(screen.getByText('Likely Range').parentElement?.textContent).toContain('0 – 0')
  })

  it('writes the selected report to the URL and shows it in place', () => {
    renderPage('sales-nurul-aina', '/forecast?keep=1')
    const trigger = screen.getByRole('button', { name: /Conversion And Turnaround/ })
    fireEvent.click(trigger)
    expect(screen.getByRole('note').textContent).toBe('?keep=1&report=conversion')
    const pane = screen.getByRole('region', { name: 'Conversion And Turnaround' })
    expect(within(pane).getByRole('tab', { name: /Signed Bookings/ })).toBeTruthy()
    expect(trigger.getAttribute('aria-current')).toBe('true')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('falls back to Signing Outlook for an unknown report', () => {
    renderPage('sales-nurul-aina', '/forecast?report=missing')
    expect(screen.getByRole('region', { name: 'Signing Outlook' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Signing Outlook/ }).getAttribute('aria-current')).toBe('true')
    expect(screen.getByRole('note').textContent).toBe('?report=missing')
  })

  it('returns focus to How This Is Counted after Escape', async () => {
    renderPage('sales-nurul-aina', '/forecast?report=lost')
    const opener = screen.getByRole('button', { name: 'How This Is Counted' })
    opener.focus()
    fireEvent.click(opener)
    const method = screen.getByRole('dialog', { name: 'How This Is Counted' })
    expect(method.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(method, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(opener))
  })

  it("sends each selected report's canonical Ask Mortar AI question", () => {
    const asked: string[] = []
    const listen = (event: Event) => asked.push((event as CustomEvent<{ question: string }>).detail.question)
    window.addEventListener('mortar:ask', listen)
    renderPage()

    for (let index = 0; index < documentTitles.length; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(documentTitles[index]!) }))
      fireEvent.click(screen.getByRole('button', { name: 'Ask Mortar AI' }))
    }

    window.removeEventListener('mortar:ask', listen)
    expect(asked).toEqual(canonicalQuestions)
  })

  it('keeps reports visible after refresh failure and retries the snapshot', () => {
    currentError = 'The server could not be reached.'
    renderPage()
    expect(screen.getByRole('alert').textContent).toMatch(/showing the last loaded data/i)
    expect(screen.getByRole('button', { name: /Lost Bookings/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(refreshCalls).toBe(1)
  })

  it('shows an empty state and retry after the first snapshot load fails', () => {
    current = null
    currentError = 'The server could not be reached.'

    renderPage()
    expect(screen.getByText('Could Not Load Your Bookings')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(refreshCalls).toBe(1)
  })
})
