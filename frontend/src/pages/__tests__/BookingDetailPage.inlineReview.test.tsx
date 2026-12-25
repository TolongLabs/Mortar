/**
 * AC-A34: after Add Message returns a Mortar AI proposal, Confirm, Dispute and Dismiss sit in the same
 * Paste A Message panel, so one panel finishes the job. `Review It In Messages` is gone.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { PROPOSAL_9001 } from '@/components/bookings/__tests__/snapshotFixture'
import { postMessage, reviewEvent } from '@/lib/api'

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
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
    fetchRenovationPackages: vi.fn(async () => []),
    reviewEvent: vi.fn(async (_id: string, { decision }: { decision: string }) => ({
      ...fixture.PROPOSAL_9001,
      id: 'EV-NEW',
      status: decision === 'confirm' ? 'confirmed' : decision === 'dispute' ? 'disputed' : 'superseded'
    })),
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
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

vi.setConfig({ testTimeout: 40_000 })
configure({ asyncUtilTimeout: 10_000 })

async function openPasteMessage() {
  const trigger = await screen.findByRole('button', { name: 'Add Update' })
  fireEvent.keyDown(trigger, { key: 'Enter' })
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Paste A Message' }))
}

async function pasteMessage(withProposal: boolean) {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  vi.mocked(postMessage).mockResolvedValue({
    message: fixture.buildSnapshot().messages[0],
    extraction: fixture.EXTRACTION_9001,
    event: withProposal ? { ...PROPOSAL_9001, id: 'EV-NEW' } : null
  } as never)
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
  await openPasteMessage()
  const dialog = screen.getByRole('dialog', { name: 'Paste A Message' })
  fireEvent.change(within(dialog).getByLabelText('Message'), { target: { value: 'I emailed my latest payslips' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add Message' }))
  return dialog
}

describe('Paste A Message, inline review', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  it('offers Confirm, Dispute and Dismiss in the same panel, and no jump to Messages', async () => {
    const dialog = await pasteMessage(true)
    expect(await within(dialog).findByRole('button', { name: 'Confirm' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Dispute' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Dismiss' })).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: 'Review It In Messages' })).toBeNull()
  })

  it('names the bank a loan proposal will update, before Confirm', async () => {
    const dialog = await pasteMessage(true)
    await within(dialog).findByRole('button', { name: 'Confirm' })
    expect(within(dialog).getByText(/Updates/)).toBeTruthy()
  })

  it.each([
    ['Confirm', 'confirm'],
    ['Dispute', 'dispute'],
    ['Dismiss', 'dismiss']
  ])('%s reviews the new proposal and keeps the staff on the same panel', async (label, decision) => {
    const dialog = await pasteMessage(true)
    fireEvent.click(await within(dialog).findByRole('button', { name: label }))
    await waitFor(() => expect(reviewEvent).toHaveBeenCalledOnce())
    expect(vi.mocked(reviewEvent).mock.calls[0]![0]).toBe('EV-NEW')
    expect(vi.mocked(reviewEvent).mock.calls[0]![1]).toMatchObject({ decision })
    expect(screen.getByRole('dialog', { name: 'Paste A Message' })).toBe(dialog)
  })

  it('offers nothing to review when Mortar AI made no proposal', async () => {
    const dialog = await pasteMessage(false)
    await waitFor(() => expect(postMessage).toHaveBeenCalledOnce())
    await within(dialog)
      .findByText(/Documents? (Requested|Received)/i)
      .catch(() => null)
    expect(within(dialog).queryByRole('button', { name: 'Confirm' })).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'Review It In Messages' })).toBeNull()
  })
})
