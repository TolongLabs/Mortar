import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { fetchSnapshot } from '@/lib/api'

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const base = fixture.buildSnapshot()
  const snapshot = {
    ...base,
    bookings: base.bookings.map((b) =>
      b.id === 'BK-9001' ? { ...b, financing: 'bank_loan', bankApplied: 'Panel Bank A', preApproval: 'not_yet' } : b
    )
  }
  return {
    fetchSnapshot: vi.fn(async () => snapshot),
    fetchFlowView: vi.fn(async () => ({
      card: {
        id: 'waiting_for_banks',
        step: 'banks',
        sentence: 'Nothing to do. The bank is deciding.',
        button: null,
        missing: [],
        askWho: null,
        offerIds: [],
        waitingFor: null
      },
      actions: [],
      progressStep: 'banks',
      didThis: [],
      offers: [],
      banks: [],
      papers: []
    })),
    fetchSignals: vi.fn(async () => fixture.SIGNALS_9001),
    fetchRenovationPackages: vi.fn(async () => []),
    setBookingRenovation: vi.fn(),
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
    reviewEvent: vi.fn(async () => ({})),
    extractMessage: vi.fn(async () => ({})),
    postMessage: vi.fn(async () => ({ message: {}, extraction: fixture.EXTRACTION_9001, event: null })),
    postEvent: vi.fn(async () => ({})),
    postApplication: vi.fn(async () => ({})),
    updateTask: vi.fn(async () => ({}))
  }
})

vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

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
Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

function renderDetail(id = 'BK-9001') {
  return render(
    <MemoryRouter initialEntries={[`/bookings/${id}`]}>
      <ThemeProvider>
        <PersonaProvider>
          <SnapshotProvider>
            <Routes>
              <Route path="/bookings/:id" element={<BookingDetailPage />} />
            </Routes>
          </SnapshotProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}

describe('BookingDetailPage Loan Readiness display', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  it('renders recorded financing, bankApplied, and preApproval on the booking page', async () => {
    renderDetail('BK-9001')

    fireEvent.click(await screen.findByRole('button', { name: /^Booking Facts/ }))
    const heading = await screen.findByText(/Loan Readiness/)
    expect(heading).toBeTruthy()
    const toggle = screen.queryByRole('button', { name: /Loan Readiness/ })
    if (toggle && toggle.getAttribute('aria-expanded') === 'false') {
      fireEvent.click(toggle)
    }

    expect(await screen.findByText('Bank Loan')).toBeTruthy()
    expect(screen.getByText('Panel Bank A')).toBeTruthy()
    expect(screen.getByText('Not Yet')).toBeTruthy()
    expect(fetchSnapshot).toHaveBeenCalled()
  })
})
