import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { pickFromCaseMenu } from './openCaseMenu'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { CaseEvent, Snapshot } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { postApplication } from '@/lib/api'

// BK-9001 holds one open application, Apex Bank (APP-9001-1). In the "rejected" case
// that bank has declined, so it is no longer open but is a bank this booking already tried.
const state = vi.hoisted(() => ({ apexRejected: false }))

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const base = fixture.buildSnapshot()
  const rejection = {
    id: 'EV-9001-REJ',
    bookingId: 'BK-9001',
    applicationId: 'APP-9001-1',
    track: 'loan',
    kind: 'loan_rejected',
    occurredAt: '2026-09-10T10:00:00+08:00',
    recordedAt: '2026-09-10T10:05:00+08:00',
    reportedBy: 'Fixture',
    verifiedBy: 'Fixture',
    status: 'confirmed',
    source: 'generator',
    messageId: null,
    document: null,
    note: null
  } as CaseEvent
  const rejected: Snapshot = { ...base, events: [...base.events, rejection] }
  return {
    fetchSnapshot: vi.fn(async () => (state.apexRejected ? rejected : base)),
    fetchRenovationPackages: vi.fn(async () => []),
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
    reviewEvent: vi.fn(async () => ({})),
    extractMessage: vi.fn(async () => ({})),
    postMessage: vi.fn(async () => ({})),
    postEvent: vi.fn(async () => ({})),
    postApplication: vi.fn(async () => ({})),
    updateTask: vi.fn(async () => ({})),
    fetchBookingDocuments: vi.fn(async () => ({ documents: [] }))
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

async function openSubmittedToABank() {
  render(
    <MemoryRouter initialEntries={['/bookings/BK-9001']}>
      <PersonaProvider>
        <SnapshotProvider>
          <Routes>
            <Route path="/bookings/:id" element={<BookingDetailPage />} />
          </Routes>
        </SnapshotProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
  await pickFromCaseMenu('Add Update', 'Record An Update')
  fireEvent.click(screen.getByRole('combobox', { name: 'What Happened' }))
  fireEvent.click(await screen.findByRole('option', { name: 'Submitted To A Bank' }))
}

/** The options of the suggestion listbox opened by focusing the input labelled `label`. */
function suggestions(label: string): string[] {
  const input = screen.getByLabelText(label) as HTMLInputElement
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: input.value } })
  const id = input.getAttribute('aria-controls')
  const box = id ? document.getElementById(id) : screen.queryByRole('listbox')
  if (!box) return []
  return [...box.querySelectorAll('[role="option"]')].map((o) => (o.textContent ?? '').trim())
}

const recordButton = () => screen.getByRole('button', { name: 'Record Update' }) as HTMLButtonElement

describe('Submitted To A Bank suggestions (A38)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
    state.apexRejected = false
  })

  it('suggests the panel banks: those already on applications plus the seeded panel', async () => {
    await openSubmittedToABank()
    const banks = suggestions('Bank')
    expect(banks.some((b) => b.includes('Apex Bank'))).toBe(true)
    // A seeded panel bank that no BK-9001 application mentions.
    expect(banks.some((b) => b.includes('Sri Muda Bank'))).toBe(true)
    // Each bank is offered once.
    expect(new Set(banks.map((b) => b.toLowerCase())).size).toBe(banks.length)
  })

  it('suggests only that bank’s bankers once a bank is typed, and still accepts a new name', async () => {
    await openSubmittedToABank()
    fireEvent.change(screen.getByLabelText('Bank'), { target: { value: 'Apex Bank' } })
    const bankers = suggestions('Banker')
    expect(bankers.length).toBeGreaterThan(0)

    fireEvent.change(screen.getByLabelText('Bank'), { target: { value: 'Sri Muda Bank' } })
    const other = suggestions('Banker')
    expect(other).not.toEqual(bankers)

    fireEvent.change(screen.getByLabelText('Bank'), { target: { value: 'Harbour Bank' } })
    fireEvent.change(screen.getByLabelText('Banker'), { target: { value: 'Lim Wei Jie' } })
    expect(recordButton().disabled).toBe(false)
    fireEvent.click(recordButton())
    await waitFor(() =>
      expect(vi.mocked(postApplication)).toHaveBeenCalledWith(
        expect.objectContaining({ bookingId: 'BK-9001', bank: 'Harbour Bank', banker: 'Lim Wei Jie' })
      )
    )
  })

  it('warns and blocks submit when the bank already holds an open application, ignoring case and spacing', async () => {
    await openSubmittedToABank()
    fireEvent.change(screen.getByLabelText('Bank'), { target: { value: '  apex bank ' } })
    expect(screen.getByText(/already (has )?(an )?open|open application/i)).toBeTruthy()
    expect(recordButton().disabled).toBe(true)

    fireEvent.change(screen.getByLabelText('Bank'), { target: { value: 'Harbour Bank' } })
    expect(screen.queryByText(/already (has )?(an )?open|open application/i)).toBeNull()
  })

  it('does not call a different spelling a duplicate (no fuzzy blocking)', async () => {
    await openSubmittedToABank()
    fireEvent.change(screen.getByLabelText('Bank'), { target: { value: 'Apex' } })
    expect(screen.queryByText(/already (has )?(an )?open|open application/i)).toBeNull()
  })

  it('tells the user a bank that previously rejected this booking, without blocking a resubmission', async () => {
    state.apexRejected = true
    await openSubmittedToABank()
    fireEvent.change(screen.getByLabelText('Bank'), { target: { value: 'Apex Bank' } })
    fireEvent.change(screen.getByLabelText('Banker'), { target: { value: 'Lim Wei Jie' } })
    expect(screen.getByText(/previously rejected|rejected this booking|already rejected/i)).toBeTruthy()
    expect(screen.queryByText(/already (has )?(an )?open application/i)).toBeNull()
    expect(recordButton().disabled).toBe(false)
  })
})
