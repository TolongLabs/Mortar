/** Bug hunt (#653): claim 10, the coral button follows the channel. Made-up data only. */
import { describe, expect, it, vi } from 'vitest'
import { act, configure, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { type CaseEvent, type Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { fetchSignals } from '@/lib/api'
import { BOOKING_ID, PROFILES, ev, mixedEvents, scenarioSnapshot, signalsWith } from './pageScenario'

const state = vi.hoisted(() => ({ snapshot: null as unknown, signals: null as unknown }))

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  return {
    fetchSnapshot: vi.fn(async () => state.snapshot),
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

async function open(events: CaseEvent[]) {
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', PROFILES.loan)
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
  await screen.findByRole('region', { name: 'Case Next Step' })
  await waitFor(() => expect(fetchSignals).toHaveBeenCalled())
  await act(async () => {
    await Promise.resolve()
  })
  return screen.getByRole('region', { name: 'Case Next Step' })
}
const coral = (card: HTMLElement) =>
  [...card.querySelectorAll('a, button')]
    .filter((el) => el.classList.contains('bg-v2-accent'))
    .map((el) => el.textContent)

describe('claim 10: the main button follows the channel', () => {
  it('a WhatsApp case does not offer Record The Call; Record An Update is the coral button', async () => {
    const card = await open(mixedEvents())
    expect(within(card).getByText('WhatsApp', { selector: 'span' })).toBeTruthy()
    expect(within(card).queryByRole('button', { name: 'Record The Call' })).toBeNull()
    expect(coral(card)).toEqual(['Record An Update'])
  })

  it('a call case has Record The Call as the coral button and Record An Update quiet', async () => {
    const card = await open([
      ...mixedEvents(),
      ev('buyer_hesitant', '2026-09-10', { track: 'sales', note: 'Not sure.' })
    ])
    expect(within(card).getByRole('button', { name: 'Record The Call' })).toBeTruthy()
    expect(coral(card)).toEqual(['Record The Call'])
  })
})
