/**
 * AC5: a tour step whose target sits in a closed fold opens that fold first. The tour runs on the real
 * booking page: the person closes Timeline during the "Add Update" step, then goes Next to "Review Reading",
 * whose button lives inside Timeline.
 */
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from '@/hooks/useTheme'
import { SnapshotProvider } from '@/lib/data'
import { PersonaProvider } from '@/lib/persona'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { TourProvider, useTour } from './TourProvider'
import { TOUR_STEPS } from './tourSteps'

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  return {
    fetchSnapshot: vi.fn(async () => fixture.buildSnapshot()),
    fetchSignals: vi.fn(async () => fixture.SIGNALS_9001),
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
    fetchRenovationPackages: vi.fn(async () => []),
    reviewEvent: vi.fn(async () => ({})),
    extractMessage: vi.fn(async () => ({})),
    postMessage: vi.fn(),
    postEvent: vi.fn(async () => ({})),
    postApplication: vi.fn(async () => ({})),
    postTask: vi.fn(async () => ({})),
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

function Start() {
  const { start } = useTour()
  return (
    <button type="button" onClick={() => start()}>
      Start tour
    </button>
  )
}

describe('the tour runner and a closed fold', () => {
  it('opens Timeline before it points at Review Reading', async () => {
    window.localStorage.clear()
    window.localStorage.setItem('mortar.profile', 'loan-tan-mei-ling')
    render(
      <MemoryRouter initialEntries={['/chase']}>
        <ThemeProvider>
          <PersonaProvider>
            <SnapshotProvider>
              <TourProvider>
                <Start />
                <Routes>
                  <Route path="/bookings/:id" element={<BookingDetailPage />} />
                  <Route path="*" element={<div>Elsewhere</div>} />
                </Routes>
              </TourProvider>
            </SnapshotProvider>
          </PersonaProvider>
        </ThemeProvider>
      </MemoryRouter>
    )
    const steps = TOUR_STEPS['loan-admin']
    const addUpdate = steps.find((step) => step.target.includes('case-message'))!
    const review = steps.find((step) => step.target.includes('case-review-reading'))!
    fireEvent.click(await screen.findByRole('button', { name: 'Start tour' }))

    // Walk Next until the Add Update step is on screen.
    for (let i = 0; i < steps.length; i += 1) {
      const caption = await screen.findByRole('alert')
      if (caption.textContent?.includes(addUpdate.caption)) break
      fireEvent.click(within(caption).getByRole('button', { name: 'Next' }))
    }
    expect((await screen.findByRole('alert')).textContent).toContain(addUpdate.caption)
    const timeline = await screen.findByRole('button', { name: /^Timeline/ })

    // Close Timeline (it starts open because a reading waits), then go Next.
    if (timeline.getAttribute('aria-expanded') === 'true') fireEvent.click(timeline)
    expect(screen.getByRole('button', { name: /^Timeline/ }).getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Next' }))

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(review.caption))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Timeline/ }).getAttribute('aria-expanded')).toBe('true')
      expect(document.querySelector(review.target)).toBeTruthy()
    })
  })
})
