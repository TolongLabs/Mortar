/** PR B: a quiet "Record Option Deposit" on the full booking page, for the work desks only. */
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
  return {
    fetchSnapshot: vi.fn(async () => snapshot),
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

function open(profile: string) {
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', profile)
  return render(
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
}

describe('the full booking page, Option Deposit entry', () => {
  it.each(['sales-nurul-aina', 'manager'])(
    '%s is offered it, and it opens the flow page with ?option=new',
    async (profile) => {
      const { unmount } = open(profile)
      const link = await screen.findByRole('link', { name: 'Record Option Deposit' })
      expect(link.getAttribute('href')).toBe('/bookings/BK-9001/flow?option=new')
      unmount()
    }
  )

  it.each(['legal-admin', 'loan-tan-mei-ling'])('%s is not offered it', async (profile) => {
    const { unmount } = open(profile)
    await screen.findByRole('link', { name: 'Open Simple View' })
    expect(screen.queryByRole('link', { name: 'Record Option Deposit' })).toBeNull()
    unmount()
  })
})
