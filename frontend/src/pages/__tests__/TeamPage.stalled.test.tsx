import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { summarizeCases, type Snapshot } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { TeamPage } from '../TeamPage'
import { booking, snapshot } from './mockSnapshot'

// A27 (#75 suggestion 27): Team's Stalled Booking Value opens Bookings with Stalled Only on.
let data: Snapshot

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: data, loading: false, error: null, refresh: vi.fn() }),
  useCases: () => summarizeCases(data, data.meta.referenceDate)
}))

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname + location.search}</output>
}

describe('TeamPage Stalled Booking Value link (A27)', () => {
  beforeEach(() => {
    localStorage.setItem('mortar.profile', 'manager')
    data = snapshot({ bookings: [booking('BK-9001', { bookingDate: '2026-09-03' })] })
  })

  it('links to /bookings?stalled=1 while Open Bookings stays on /bookings', () => {
    render(
      <MemoryRouter initialEntries={['/team']}>
        <PersonaProvider>
          <Routes>
            <Route path="/team" element={<TeamPage />} />
            <Route path="*" element={<LocationProbe />} />
          </Routes>
        </PersonaProvider>
      </MemoryRouter>
    )
    expect(screen.getByRole('link', { name: /Open Bookings/ }).getAttribute('href')).toBe('/bookings')
    const stalled = screen.getByRole('link', { name: /Stalled Booking Value/ })
    expect(stalled.getAttribute('href')).toBe('/bookings?stalled=1')
    fireEvent.click(stalled)
    expect(screen.getByTestId('location').textContent).toBe('/bookings?stalled=1')
  })
})
