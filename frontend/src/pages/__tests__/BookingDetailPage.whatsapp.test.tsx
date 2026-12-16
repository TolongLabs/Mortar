/** T8 at page level: the dialogs the page opens pass the right kind, recipient and phone to Open WhatsApp. */
import { describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { CaseEvent } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { postEvent, postTask } from '@/lib/api'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { BOOKING_ID, PROFILES, calmEvents, mixedEvents, scenarioSnapshot, type ProfileKey } from './pageScenario'

const state = vi.hoisted(() => ({ snapshot: null as unknown }))

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  return {
    fetchSnapshot: vi.fn(async () => state.snapshot),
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

async function open(profile: ProfileKey, events: CaseEvent[], maskedPhone?: string) {
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', PROFILES[profile])
  state.snapshot = scenarioSnapshot(events, undefined, maskedPhone)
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
  await screen.findByText('Next Step')
}
const link = () => screen.queryByRole('link', { name: 'Open WhatsApp' })

describe('Open WhatsApp as the page wires it', () => {
  it.each(['sales', 'loan'] as const)('%s: Ask For All Missing opens the papers link', async (who) => {
    await open(who, mixedEvents())
    fireEvent.click(screen.getByRole('button', { name: 'Ask For All Missing' }))
    expect(link()?.getAttribute('href')).toBe(`/api/bookings/${BOOKING_ID}/whatsapp?kind=papers&lang=en`)
    fireEvent.click(screen.getByRole('button', { name: 'Bahasa Malaysia' }))
    expect(link()?.getAttribute('href')).toBe(`/api/bookings/${BOOKING_ID}/whatsapp?kind=papers&lang=ms`)
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeTruthy()
  })

  it('Copy Message to the buyer opens the follow-up link', async () => {
    await open('sales', mixedEvents())
    fireEvent.click(screen.getByRole('button', { name: 'Copy Message' }))
    expect(link()?.getAttribute('href')).toBe(`/api/bookings/${BOOKING_ID}/whatsapp?kind=followup&lang=en`)
  })

  it('Copy Message to a banker has no Open WhatsApp link', async () => {
    // Every paper is on file, so the only reason left is Apex Bank not deciding: the message goes to the banker.
    await open('loan', calmEvents())
    fireEvent.click(screen.getByRole('button', { name: 'Copy Message' }))
    expect(screen.getByText(/To the banker/)).toBeTruthy()
    expect(link()).toBeNull()
    expect(screen.queryByText('Check The Phone Number')).toBeNull()
  })

  it('a masked phone with fewer than nine digits shows Check The Phone Number, never a link', async () => {
    await open('sales', mixedEvents(), '+•• ••-•• 12')
    fireEvent.click(screen.getByRole('button', { name: 'Ask For All Missing' }))
    expect(link()).toBeNull()
    expect(screen.getByText('Check The Phone Number')).toBeTruthy()
  })

  it('the page shows the masked phone it was given and nothing else about the link', async () => {
    await open('sales', mixedEvents(), '+•• ••-••• 4701')
    fireEvent.click(screen.getByRole('button', { name: 'Ask For All Missing' }))
    expect(link()).toBeTruthy()
    expect(document.body.innerHTML).not.toMatch(/wa\.me/)
  })

  it('clicking Open WhatsApp records nothing: no event and no task', async () => {
    await open('sales', mixedEvents())
    fireEvent.click(screen.getByRole('button', { name: 'Ask For All Missing' }))
    const a = link()!
    // jsdom cannot open a tab; stop the navigation so only the page's own handlers are measured.
    a.addEventListener('click', (event) => event.preventDefault())
    vi.mocked(postEvent).mockClear()
    vi.mocked(postTask).mockClear()
    fireEvent.click(a)
    await Promise.resolve()
    expect(postEvent).not.toHaveBeenCalled()
    expect(postTask).not.toHaveBeenCalled()
    expect(screen.queryByText(/sent/i)).toBeNull()
  })
})
