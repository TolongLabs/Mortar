import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_PROFILES, summarizeCases, type Snapshot } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { TeamPage } from '../TeamPage'
import { booking, snapshot } from './mockSnapshot'

let data: Snapshot

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: data, loading: false, error: null, refresh: vi.fn() }),
  useCases: () => summarizeCases(data, data.meta.referenceDate)
}))

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname + location.search}</output>
}

function show() {
  return render(
    <MemoryRouter initialEntries={['/team']}>
      <PersonaProvider>
        <Routes>
          <Route path="/team" element={<TeamPage />} />
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </PersonaProvider>
    </MemoryRouter>
  )
}

describe('TeamPage', () => {
  beforeEach(() => {
    localStorage.setItem('mortar.profile', 'manager')
    data = snapshot({ bookings: [booking('BK-9001', { bookingDate: '2026-09-03' })] })
  })

  // The v2 hero (#257) carries two figures and one action, as its Figma frame.
  it('opens on the hero figures and the Request Follow-Up action', () => {
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'Team' })).toBeTruthy()
    expect(screen.getByText('open bookings')).toBeTruthy()
    expect(screen.getByText('overdue cases')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Request Follow-Up/ }).getAttribute('href')).toBe('/bookings?stalled=1')
    expect(screen.queryByText(/Estimated SPAs By Booking Day 30/)).toBeNull()
    expect(screen.queryByText(/Expected Signings In/)).toBeNull()
  })

  // Issue #75: money beside a name is defined as full booking prices, and the name owns the chase.
  it('defines the stalled booking value and names follow-up owners, not people at risk', () => {
    show()
    expect(screen.queryByText(/At Risk/)).toBeNull()
    expect(screen.queryByText('Waiting On Them')).toBeNull()
    expect(screen.getByRole('columnheader', { name: 'Person' })).toBeTruthy()
    expect(
      screen
        .getByRole('columnheader', { name: 'Person' })
        .closest('tr')
        ?.classList.contains('in-[thead]:bg-v2-surface-muted')
    ).toBe(true)
    expect(screen.getByRole('columnheader', { name: /Stalled Booking Value/ })).toBeTruthy()
    expect(
      screen.getByText(
        'The named person owns the chase, not necessarily the delay. Stalled value is the full booking price, not a loss estimate.'
      )
    ).toBeTruthy()
  })

  it('lists one row per staff profile, the Manager excluded', () => {
    show()
    const table = screen.getByRole('table', { name: 'Bookings each person follows up' })
    const staff = DEMO_PROFILES.filter((p) => p.persona !== 'manager')
    expect(within(table).getAllByRole('row')).toHaveLength(staff.length + 1)
    for (const person of staff) expect(within(table).getByRole('link', { name: person.name })).toBeTruthy()
    expect(within(table).queryByText('Robert Khoo')).toBeNull()
  })

  it('opens Bookings narrowed to the bookings waiting on the row’s person', () => {
    show()
    fireEvent.click(screen.getByTestId('team-row-loan-tan-mei-ling'))
    expect(screen.getByTestId('location').textContent).toBe('/bookings?waitingOn=loan-tan-mei-ling')
  })
})
