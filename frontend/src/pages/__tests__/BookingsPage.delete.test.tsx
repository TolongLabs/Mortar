import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { profileForPersona } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { deleteBooking } from '@/lib/api'
import { BookingsPage } from '@/pages/BookingsPage'

// A23 (#75 suggestion 23): the bulk Delete reports who removed the booking by
// profile name, as every other write does, not by persona id.
Element.prototype.scrollIntoView = vi.fn()

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  return {
    fetchTellContext: vi.fn(async () => ({ offers: {}, bankers: {} })),
    fetchSnapshot: vi.fn(async () => snapshot),
    fetchSignals: vi.fn(async () => fixture.SIGNALS_9001),
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    reviewEvent: vi.fn(async () => ({})),
    extractMessage: vi.fn(async () => ({})),
    postMessage: vi.fn(async () => ({})),
    postTask: vi.fn(async () => ({})),
    deleteBooking: vi.fn(async () => ({})),
    updateTask: vi.fn(async () => ({})),
    importBookings: vi.fn(async () => ({ importId: 'IMP-TEST', bookings: [] }))
  }
})

describe('BookingsPage bulk delete reporter (A23)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  it.each(['loan-admin', 'manager'] as const)('sends the %s profile name as reportedBy', async (persona) => {
    render(
      <MemoryRouter initialEntries={['/bookings']}>
        <PersonaProvider initialPersona={persona}>
          <SnapshotProvider>
            <Routes>
              <Route path="/bookings" element={<BookingsPage />} />
            </Routes>
          </SnapshotProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    await screen.findByRole('heading', { name: 'Bookings' })
    const box = await screen.findByRole('checkbox', { name: 'Select BK-9001' })
    fireEvent.click(box)
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Selected bookings actions' })).getByRole('button', { name: 'Delete' })
    )
    const dialog = await screen.findByRole('dialog', { name: 'Delete Selected Bookings?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Bookings' }))
    const name = profileForPersona(persona).name
    expect(name).not.toBe(persona)
    await waitFor(() => expect(deleteBooking).toHaveBeenCalledWith('BK-9001', name))
  })
})
