/** #660: the flow page loads its view again when this booking changes in the snapshot, and keeps what is on screen. */
import { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider, useSnapshot } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import type { FlowView } from '@/lib/api'

const h = vi.hoisted(() => ({
  snapshot: null as unknown,
  fetchFlowView: vi.fn(),
  refresh: async () => {}
}))

vi.mock('@/lib/api', async (importOriginal) => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  h.snapshot = calm(fixture)
  return {
    ...(await importOriginal<typeof import('@/lib/api')>()),
    fetchSnapshot: vi.fn(async () => structuredClone(h.snapshot)),
    fetchFlowView: (id: string) => h.fetchFlowView(id)
  }
})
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

/** No reading waits for a check, so the flow's own card shows. */
function calm(fixture: typeof import('@/components/bookings/__tests__/snapshotFixture')): Snapshot {
  const snapshot = structuredClone(fixture.buildSnapshot())
  snapshot.events = snapshot.events.filter((e) => e.id !== fixture.PROPOSAL_9001.id)
  snapshot.extractions = []
  return snapshot
}

function view(sentence: string, over: Partial<FlowView> = {}): FlowView {
  return {
    card: {
      id: 'drafts_saved',
      step: 'papers',
      sentence,
      button: { label: 'Submit To Banks', action: 'review_drafts' },
      missing: [],
      askWho: null,
      offerIds: [],
      waitingFor: null
    },
    actions: [{ id: 'review_drafts', label: 'Submit To Banks', main: true }],
    progressStep: 'papers',
    didThis: [],
    offers: [],
    banks: [{ bank: 'Crestline Bank', banker: 'Kelvin Teo', status: 'candidate' }],
    papers: [],
    ...over
  }
}
const toSubmit = (...banks: string[]) =>
  view('', {
    card: { ...view('').card, id: 'ready_to_submit' },
    banks: banks.map((bank) => ({ bank, banker: 'Kelvin Teo', status: 'candidate' }))
  })
const waiting = view('Nothing to do. The bank is deciding.', {
  card: { ...view('').card, id: 'waiting_for_banks', sentence: 'Nothing to do. The bank is deciding.', button: null },
  actions: [],
  banks: []
})

/** Stands in for the app shell's 5 second refresh. */
function Shell() {
  const { refreshQuietly } = useSnapshot()
  useEffect(() => {
    h.refresh = refreshQuietly
  }, [refreshQuietly])
  return null
}

/** Adds one received paper to a booking in the server's snapshot, then refreshes as the app shell does. */
async function filePaper(bookingId: string) {
  const snapshot = h.snapshot as Snapshot
  snapshot.events.push({
    ...snapshot.events[0]!,
    id: `EV-PAPER-${snapshot.events.length}`,
    bookingId,
    applicationId: null,
    kind: 'documents_received',
    status: 'confirmed',
    document: 'payslip'
  })
  await act(() => h.refresh())
}

async function mount(first = 'First answer.') {
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', 'loan-tan-mei-ling')
  render(
    <MemoryRouter initialEntries={['/bookings/BK-9001/flow']}>
      <ThemeProvider>
        <PersonaProvider>
          <SnapshotProvider>
            <Shell />
            <Routes>
              <Route path="/bookings/:id/flow" element={<BookingDetailPage />} />
            </Routes>
          </SnapshotProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
  await screen.findByText(first)
  // The card mounts once the snapshot is in, so one load is enough; the tests count from here.
  await waitFor(() => expect(h.fetchFlowView).toHaveBeenCalledTimes(1))
  h.fetchFlowView.mockClear()
}

beforeEach(async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  h.snapshot = calm(fixture)
  h.fetchFlowView.mockReset().mockResolvedValue(view('First answer.'))
})

describe('the flow page updates by itself', () => {
  it('loads the view once more when this booking gains a paper', async () => {
    await mount()
    h.fetchFlowView.mockResolvedValue(view('Second answer.'))
    await filePaper('BK-9001')
    expect(await screen.findByText('Second answer.')).toBeTruthy()
    expect(h.fetchFlowView).toHaveBeenCalledTimes(1)
  })

  it('does not load again for another booking or an unchanged snapshot', async () => {
    await mount()
    const other = (h.snapshot as Snapshot).bookings.find((b) => b.id !== 'BK-9001')!
    await filePaper(other.id)
    await act(() => h.refresh())
    expect(h.fetchFlowView).toHaveBeenCalledTimes(0)
  })

  it('keeps a half-typed field and its focus', async () => {
    h.fetchFlowView.mockResolvedValue(toSubmit('Crestline Bank'))
    await mount('Send The Papers To The Banks')
    const email = screen.getByLabelText<HTMLInputElement>('Banker email for Crestline Bank')
    email.focus()
    fireEvent.change(email, { target: { value: 'kel' } })
    h.fetchFlowView.mockResolvedValue(toSubmit('Crestline Bank', 'Nusantara Bank'))
    await filePaper('BK-9001')
    await screen.findByLabelText('Banker email for Nusantara Bank')
    expect(screen.getByLabelText('Banker email for Crestline Bank')).toBe(email)
    expect(email.value).toBe('kel')
    expect(document.activeElement).toBe(email)
  })

  it('keeps the open email screen and its banks, even when the card has moved on', async () => {
    h.fetchFlowView.mockResolvedValue(toSubmit('Crestline Bank'))
    await mount('Send The Papers To The Banks')
    fireEvent.click(screen.getByRole('button', { name: 'Submit To 1 Bank' }))
    const preview = screen.getByRole('group', { name: 'Email preview for Crestline Bank' })
    h.fetchFlowView.mockResolvedValue(waiting)
    await filePaper('BK-9001')
    await waitFor(() => expect(h.fetchFlowView).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('group', { name: 'Email preview for Crestline Bank' })).toBe(preview)
    expect(screen.getByRole('button', { name: 'Save All 1 As Drafts' })).toBeTruthy()
  })

  it('never moves a picked offer to another bank when the picked one is replaced', async () => {
    const offer = (id: string, bank: string): FlowView['offers'][number] => ({
      id,
      bank,
      amountRm: 468000,
      ratePct: 4.1,
      monthlyRm: 2100,
      acceptBy: '2026-12-31',
      nameUnit: 'match',
      documentId: null,
      aiRead: [],
      source: 'upload',
      receivedAt: '2026-12-10T10:00:00+08:00'
    })
    const offers = (...list: FlowView['offers']) =>
      view('First answer.', {
        card: { ...view('').card, id: 'all_answered', sentence: 'First answer.', offerIds: list.map((o) => o.id) },
        actions: [
          { id: 'pick_bank', label: 'Pick This Bank', main: true },
          { id: 'says_no', label: 'Says No', main: false }
        ],
        offers: list
      })
    h.fetchFlowView.mockResolvedValue(offers(offer('A1', 'Crestline Bank'), offer('B1', 'Nusantara Bank')))
    await mount('Which Offer Does Raymond Choose?')
    fireEvent.click(screen.getByRole('radio', { name: 'Choose Nusantara Bank' }))
    h.fetchFlowView.mockResolvedValue(offers(offer('A1', 'Crestline Bank'), offer('B2', 'Nusantara Bank')))
    await filePaper('BK-9001')
    const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
    await waitFor(() => expect(button('Pick This Bank').disabled).toBe(true))
    expect(button('Says No').disabled).toBe(true)
    expect(screen.getByRole('radio', { name: 'Choose Crestline Bank' }).getAttribute('aria-checked')).toBe('false')
    fireEvent.click(screen.getByRole('radio', { name: 'Choose Nusantara Bank' }))
    expect(button('Pick This Bank').disabled).toBe(false)
  })

  it('ignores an older answer that arrives after a newer one', async () => {
    await mount()
    let answerLate: (next: FlowView) => void = () => {}
    h.fetchFlowView.mockImplementationOnce(() => new Promise<FlowView>((resolve) => (answerLate = resolve)))
    await filePaper('BK-9001')
    h.fetchFlowView.mockResolvedValue(view('Newest answer.'))
    await filePaper('BK-9001')
    await screen.findByText('Newest answer.')
    await act(async () => answerLate(view('Older answer.')))
    expect(screen.getByText('Newest answer.')).toBeTruthy()
    expect(screen.queryByText('Older answer.')).toBeNull()
  })

  it('leaves the page as it was when a background load fails', async () => {
    await mount()
    h.fetchFlowView.mockRejectedValue(new Error('Server Is Away.'))
    await filePaper('BK-9001')
    await waitFor(() => expect(h.fetchFlowView).toHaveBeenCalledTimes(1))
    expect(screen.getByText('First answer.')).toBeTruthy()
    expect(screen.queryByText(/Server Is Away/)).toBeNull()
  })

  it('tries a failed background load again, and shows the answer', async () => {
    await mount()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      h.fetchFlowView.mockRejectedValueOnce(new Error('Server Is Away.')).mockResolvedValue(view('Second answer.'))
      await filePaper('BK-9001')
      await act(() => vi.advanceTimersByTimeAsync(5000))
      expect(screen.getByText('Second answer.')).toBeTruthy()
      await act(() => vi.advanceTimersByTimeAsync(30000))
      expect(h.fetchFlowView).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops after three more tries', async () => {
    await mount()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      h.fetchFlowView.mockRejectedValue(new Error('Server Is Away.'))
      await filePaper('BK-9001')
      for (let i = 0; i < 8; i++) await act(() => vi.advanceTimersByTimeAsync(5000))
      expect(h.fetchFlowView).toHaveBeenCalledTimes(4)
    } finally {
      vi.useRealTimers()
    }
  })
})
