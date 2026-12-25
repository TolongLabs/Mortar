/** AC7 at page level: a kept paper waiting for review is the one thing to do now, with its file named. */
import { describe, expect, it, vi } from 'vitest'
import { configure, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  // Only the kept paper is waiting: take out the fixture's message proposal so the count is exactly one.
  snapshot.events = snapshot.events.filter((e) => e.id !== fixture.PROPOSAL_9001.id)
  snapshot.extractions = []
  snapshot.events.push({
    ...fixture.PROPOSAL_9001,
    id: 'EV-9001-KEPT',
    kind: 'loan_approved',
    source: 'document',
    messageId: null,
    reportedBy: 'Nurul Aina',
    document: null,
    note: 'Read from approval-letter.pdf.'
  })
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
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
    fetchRenovationPackages: vi.fn(async () => []),
    reviewEvent: vi.fn(async () => ({})),
    extractMessage: vi.fn(async () => ({})),
    postMessage: vi.fn(),
    postEvent: vi.fn(async () => ({})),
    postApplication: vi.fn(async () => ({})),
    updateTask: vi.fn(async () => ({}))
  }
})
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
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
Element.prototype.scrollIntoView = () => {}
vi.setConfig({ testTimeout: 40_000 })
configure({ asyncUtilTimeout: 10_000 })

describe('a kept paper on the booking page', () => {
  it('is the one thing to do now, with its file named', async () => {
    window.localStorage.clear()
    window.localStorage.setItem('mortar.profile', 'loan-tan-mei-ling')
    render(
      <MemoryRouter initialEntries={['/bookings/BK-9001']}>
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
    expect(await screen.findByRole('region', { name: 'Do This Now' })).toBeTruthy()
    expect(screen.getByText(/Approve The Loan\?$/)).toBeTruthy()
    expect(screen.getByText(/approval-letter\.pdf/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Confirm/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Dismiss/ })).toBeTruthy()
  })
})
