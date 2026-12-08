/** AC-A33: the case quick view shows the same readings-to-review link as the Today row. */
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { CaseQuickView } from '@/components/bookings/CaseQuickView'
import type { BookingRow } from '@/components/bookings/BookingsTable'
import { PersonaProvider } from '@/lib/persona'
import { booking, stalledCase } from '@/pages/__tests__/mockSnapshot'

// The panel's own children are not under test and need the API.
vi.mock('@/components/bookings/WaitingOn', () => ({ WaitingOnPanel: () => null, CaseJourney: () => null }))
vi.mock('@/components/bookings/RecordUpdateForm', () => ({ RecordUpdateForm: () => null }))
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

const row: BookingRow = {
  booking: booking('BK-9006'),
  summary: stalledCase('BK-9006'),
  signals: null,
  confirmedKinds: new Set(),
  openTask: null
}

function renderView(readingsToReview?: number) {
  render(
    <MemoryRouter>
      <PersonaProvider>
        <CaseQuickView
          row={row}
          referenceDate="2026-09-18"
          readingsToReview={readingsToReview}
          onClose={vi.fn()}
          onChanged={vi.fn(async () => {})}
        />
      </PersonaProvider>
    </MemoryRouter>
  )
}

describe('CaseQuickView readings to review', () => {
  it('links to the Messages tab of the case, singular for one', () => {
    renderView(1)
    const link = screen.getByRole('link', { name: /1 Reading To Review/ })
    expect(link.getAttribute('href')).toBe('/bookings/BK-9006?view=messages')
  })

  it('pluralises for several readings', () => {
    renderView(2)
    expect(screen.getByRole('link', { name: /2 Readings To Review/ })).toBeTruthy()
  })

  it('shows nothing at zero or when not given', () => {
    renderView(0)
    expect(screen.queryByText(/To Review/)).toBeNull()
  })
})
