import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { summarizeCases } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { pickFromCaseMenu } from './openCaseMenu'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { buildSnapshot } from '@/components/bookings/__tests__/snapshotFixture'
import { fetchSnapshot, postEvent } from '@/lib/api'

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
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

describe('BookingDetailPage Pass To', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
    vi.mocked(fetchSnapshot).mockImplementation(async () => buildSnapshot())
  })

  afterEach(() => {
    cleanup()
  })

  it('offers Pass To inside More on an open case, and opens the dialog', async () => {
    renderDetail('BK-9001')

    const more = await screen.findByRole('button', { name: 'More' })
    expect(more.getAttribute('aria-haspopup')).toBe('menu')
    fireEvent.keyDown(more, { key: 'Enter' })
    expect(await screen.findByRole('menuitem', { name: 'Close Case' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Pass To' })).toBeNull()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Pass To' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('radio', { name: 'Loan Admin' })).toBeTruthy()
    expect(within(dialog).getByText(/lose access/i)).toBeTruthy()
  })

  it('hides Pass To when the case is closed or disbursed', async () => {
    const snapshot = buildSnapshot()
    const closed = summarizeCases(snapshot, snapshot.meta.referenceDate).find(
      (c) => c.stage === 'cancelled' || c.stage === 'lapsed'
    )
    expect(closed).toBeTruthy()

    renderDetail(closed!.bookingId)
    expect(await screen.findByRole('heading', { name: 'What Happened' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Pass To' })).toBeNull()
  })

  it('records the passed_to event through postEvent and refreshes the snapshot on confirm', async () => {
    renderDetail('BK-9001')

    await pickFromCaseMenu('More', 'Pass To')
    const dialog = await screen.findByRole('dialog')

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Loan Admin' }))
    fireEvent.change(within(dialog).getByRole('textbox', { name: /note/i }), {
      target: { value: 'Please review DSR' }
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Pass To' }))

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-9001',
          kind: 'passed_to',
          targetDesk: 'loan_admin',
          note: 'Please review DSR',
          occurredOn: '2026-09-18',
          reportedBy: 'Nurul Aina'
        })
      )
    )
    await waitFor(() => expect(vi.mocked(fetchSnapshot).mock.calls.length).toBeGreaterThanOrEqual(2))
  })

  it('keeps a passed_to hand-off out of What Happened: it is not a step that moved the case', async () => {
    const base = buildSnapshot()
    const withPass = {
      ...base,
      events: [
        ...base.events,
        {
          id: 'EV-PASS-TIMELINE',
          bookingId: 'BK-9001',
          applicationId: null,
          track: 'sales' as const,
          kind: 'passed_to' as const,
          occurredAt: '2026-09-18T11:00:00+08:00',
          recordedAt: '2026-09-18T11:00:00+08:00',
          reportedBy: 'Nurul Aina',
          verifiedBy: 'Nurul Aina',
          status: 'confirmed' as const,
          source: 'staff' as const,
          messageId: null,
          document: null,
          note: 'Sales Admin passed this to Loan Admin: Please review DSR'
        }
      ]
    }
    vi.mocked(fetchSnapshot).mockResolvedValue(withPass)

    renderDetail('BK-9001')
    await screen.findByRole('list', { name: 'What Happened' })
    expect(screen.queryByText('Sales Admin passed this to Loan Admin: Please review DSR')).toBeNull()
  })
})
