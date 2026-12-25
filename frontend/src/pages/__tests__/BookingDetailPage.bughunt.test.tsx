/** Bug hunt (#653): claim 10, the coral button follows the channel. Made-up data only. */
import { describe, expect, it, vi } from 'vitest'
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { type CaseEvent, type Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { fetchSignals, postEvent, postUpdateAssist, type UpdateAssist } from '@/lib/api'
import { BOOKING_ID, PROFILES, ev, mixedEvents, scenarioSnapshot, signalsWith, type ProfileKey } from './pageScenario'

const state = vi.hoisted(() => ({ snapshot: null as unknown, signals: null as unknown }))

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  return {
    fetchSnapshot: vi.fn(async () => state.snapshot),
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
    fetchSignals: vi.fn(async () => state.signals),
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
    fetchRenovationPackages: vi.fn(async () => []),
    fetchTellContext: vi.fn(async () => ({ offers: {}, bankers: {} })),
    reviewEvent: vi.fn(async () => ({})),
    extractMessage: vi.fn(async () => ({})),
    postMessage: vi.fn(),
    postEvent: vi.fn(async () => ({})),
    postApplication: vi.fn(async () => ({})),
    postTask: vi.fn(async () => ({})),
    updateTask: vi.fn(async () => ({})),
    fetchSay: vi.fn(() => new Promise(() => {})),
    postUpdateAssist: vi.fn(async () => ({ rewrite: null, followUp: null, nextSentence: null, source: 'rules' }))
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

async function open(events: CaseEvent[], profile: ProfileKey = 'loan') {
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', PROFILES[profile])
  state.snapshot = scenarioSnapshot(events) satisfies Snapshot
  state.signals = signalsWith(0)
  render(
    <MemoryRouter initialEntries={[`/bookings/${BOOKING_ID}`]}>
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
  await screen.findByRole('region', { name: 'Do This Now' })
  await waitFor(() => expect(fetchSignals).toHaveBeenCalled())
  await act(async () => {
    await Promise.resolve()
  })
  return screen.getByRole('region', { name: 'Do This Now' })
}
const coral = (card: HTMLElement) =>
  [...card.querySelectorAll('a, button')]
    .filter((el) => el.classList.contains('bg-v2-accent'))
    .map((el) => el.textContent)

describe('claim 10: the main button follows the channel', () => {
  it('a WhatsApp case does not offer Record The Call; WhatsApp is the main button and Record An Update quiet', async () => {
    const card = await open(mixedEvents())
    expect(within(card).queryByRole('button', { name: 'Record The Call' })).toBeNull()
    expect(within(card).getByRole('button', { name: 'Record An Update' })).toBeTruthy()
    const [first] = within(card).getAllByRole('link')
    expect(first!.textContent).toBe('WhatsApp Raymond Tan Wei Hong')
    expect(first!.classList.contains('bg-v2-inverse') || first!.classList.contains('bg-v2-accent')).toBe(true)
  })

  it('a call case has the call as the coral button and Record The Call quiet', async () => {
    const card = await open(
      [...mixedEvents(), ev('buyer_hesitant', '2026-09-10', { track: 'sales', note: 'Not sure.' })],
      'sales'
    )
    expect(within(card).getByRole('button', { name: 'Record The Call' })).toBeTruthy()
    expect(coral(card)).toEqual(['Call Raymond Tan Wei Hong'])
  })
})

describe('claim 2: the update sheet stays open while Mortar AI reads the note', () => {
  it('stays open while Mortar AI reads, then shows the read', async () => {
    let answer: (value: UpdateAssist | null) => void = () => {}
    vi.mocked(postUpdateAssist).mockImplementationOnce(
      () =>
        new Promise<UpdateAssist | null>((resolve) => {
          answer = resolve
        })
    )
    const card = await open(mixedEvents())
    fireEvent.click(within(card).getByRole('button', { name: 'Record An Update' }))
    const dialog = await screen.findByRole('dialog', { name: 'Record An Update' })
    fireEvent.click(within(dialog).getByRole('combobox', { name: 'What Happened' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Buyer Contacted' }))
    const note = 'Called the buyer at 3pm, no answer.'
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Note/ }), { target: { value: note } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))
    await waitFor(() => expect(postUpdateAssist).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postEvent)).not.toHaveBeenCalled()

    fireEvent.keyDown(dialog, { key: 'Escape' })
    fireEvent.click(within(dialog).getByRole('button', { name: /Close/ }))
    fireEvent.pointerDown(document.body)

    expect(screen.getByRole('dialog', { name: 'Record An Update' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Recording…' })).toBeTruthy()

    await act(async () => {
      answer({
        rewrite: 'Called the buyer, no answer. Will try again.',
        followUp: {
          title: 'Call the buyer again',
          action: 'call_buyer',
          dueOn: '2026-09-21',
          reason: '3 days on, skipping the weekend.'
        },
        nextSentence: 'Call the buyer again on Mon 21 Sep.',
        source: 'ai'
      })
    })

    const panel = await screen.findByLabelText('Mortar AI read of this update')
    expect(panel.textContent).toContain(note)
    expect(screen.getByRole('dialog', { name: 'Record An Update' })).toBeTruthy()
  })
})
