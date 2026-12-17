import { describe, expect, it, vi } from 'vitest'
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { type BuyerSignals, type CaseEvent, type Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { fetchSay, fetchSignals } from '@/lib/api'
import { BOOKING_ID, PROFILES, ev, mixedEvents, scenarioSnapshot, signalsWith, type ProfileKey } from './pageScenario'

const state = vi.hoisted(() => ({ snapshot: null as unknown, signals: null as unknown }))

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  return {
    fetchSnapshot: vi.fn(async () => state.snapshot),
    fetchSignals: vi.fn(async () => state.signals),
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
    fetchRenovationPackages: vi.fn(async () => []),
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

async function open(
  profile: ProfileKey,
  events: CaseEvent[],
  { signals = signalsWith(0) }: { signals?: BuyerSignals } = {}
) {
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', PROFILES[profile])
  vi.mocked(fetchSignals).mockClear()
  vi.mocked(fetchSay).mockClear()
  state.snapshot = scenarioSnapshot(events) satisfies Snapshot
  state.signals = signals
  const view = render(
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
  // The buyer signals load after the page: wait for the read and let its result land before anything is judged.
  await waitFor(() => expect(fetchSignals).toHaveBeenCalled())
  await act(async () => {
    await Promise.resolve()
  })
  return view
}

// A buyer in doubt is a call case; the papers-missing case (mixedEvents alone) is a WhatsApp case.
const callCase = () => [
  ...mixedEvents(),
  ev('buyer_hesitant', '2026-09-10', { track: 'sales', note: 'Not sure about the loan.' })
]

const card = () => screen.getByRole('region', { name: 'Case Next Step' })

describe('the case page tells me what to do inside Next Step (#653)', () => {
  it.each(['sales', 'loan', 'manager', 'legal'] as const)(
    'AC1: %s sees no What To Do dropdown and no Compare Nearby Projects',
    async (who) => {
      await open(who, mixedEvents())
      expect(screen.queryByRole('button', { name: /^What To Do/ })).toBeNull()
      expect(screen.queryByRole('combobox', { name: /What To Do/ })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Compare Nearby Projects' })).toBeNull()
      expect(screen.queryByRole('link', { name: 'Compare Nearby Projects' })).toBeNull()
    }
  )

  it('AC2: the plain action with what to say, Record The Call and Record An Update sit inside Next Step', async () => {
    await open('loan', callCase())
    const c = within(card())
    expect(c.getByText('What to say')).toBeTruthy()
    expect(c.getByRole('button', { name: 'Record The Call' })).toBeTruthy()
    expect(c.getByRole('button', { name: 'Record An Update' })).toBeTruthy()
    // Next Step keeps what it had: who the case waits on and the owner.
    expect(c.getByText(/Waiting/)).toBeTruthy()
    expect(c.getByText('Owner')).toBeTruthy()
  })

  it('has one coral button in Next Step: Record The Call', async () => {
    await open('loan', callCase())
    const coral = [...card().querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
    expect(coral.map((el) => el.textContent)).toEqual(['Record The Call'])
  })

  it('Record An Update opens the update form', async () => {
    await open('loan', mixedEvents())
    fireEvent.click(within(card()).getByRole('button', { name: 'Record An Update' }))
    expect(await screen.findByRole('combobox', { name: 'What Happened' })).toBeTruthy()
  })

  it('Record The Call opens the update form for a call with the buyer', async () => {
    await open('loan', callCase())
    fireEvent.click(within(card()).getByRole('button', { name: 'Record The Call' }))
    expect(await screen.findByRole('combobox', { name: 'What Happened' })).toBeTruthy()
    expect(screen.getByText('Buyer Contacted')).toBeTruthy()
  })

  it('shows the AI mark on the say line only when the source is ai', async () => {
    vi.mocked(fetchSay).mockResolvedValue({ say: 'Hi, a reworded line for you.', source: 'ai' })
    await open('loan', mixedEvents())
    expect(await within(card()).findByText('Hi, a reworded line for you.')).toBeTruthy()
    expect(within(card()).getByText('Mortar AI wrote this')).toBeTruthy()
  })

  it('shows the rule line and no AI mark when the AI is unavailable', async () => {
    vi.mocked(fetchSay).mockRejectedValue(new Error('AI is down'))
    await open('loan', mixedEvents())
    expect(within(card()).getByText('What to say')).toBeTruthy()
    expect(within(card()).queryByText('Mortar AI wrote this')).toBeNull()
    expect(screen.queryByText(/AI is down/)).toBeNull()
  })

  describe('Call and WhatsApp, and what the buyer said', () => {
    const concern = () =>
      ev('buyer_hesitant', '2026-09-10', { track: 'sales', note: 'I am worried the loan terms are too tight.' })

    it('offers Call and WhatsApp as quiet links to the server routes, with the buyer first name only', async () => {
      await open('loan', callCase())
      const c = within(card())
      const call = c.getByRole('link', { name: /^Call Raymond$/ })
      const whatsapp = c.getByRole('link', { name: /^WhatsApp Raymond$/ })
      expect(call.getAttribute('href')).toBe('/api/bookings/BK-9001/call')
      expect(whatsapp.getAttribute('href')).toBe('/api/bookings/BK-9001/whatsapp?kind=say')
      for (const link of [call, whatsapp]) {
        expect(link.getAttribute('target')).toBe('_blank')
        expect(link.getAttribute('rel')).toBe('noopener noreferrer')
      }
      // Quiet: neither is the coral button, which is still only Record The Call.
      const coral = [...card().querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
      expect(coral.map((el) => el.textContent)).toEqual(['Record The Call'])
      expect(call.classList.contains('bg-v2-accent')).toBe(false)
      expect(whatsapp.classList.contains('bg-v2-accent')).toBe(false)
    })

    it('reads what to say once per case load, not once per render', async () => {
      await open('loan', callCase())
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 30))
      })
      expect(fetchSay).toHaveBeenCalledTimes(1)
    })

    it('puts no phone number, tel: or wa.me link anywhere on the page', async () => {
      await open('loan', mixedEvents())
      const phone = (state.snapshot as { bookings: { buyer: { phone: string } }[] }).bookings[0].buyer.phone
      const digits = phone.replace(/\D/g, '')
      expect(document.body.textContent).not.toContain(phone)
      expect(document.body.innerHTML).not.toContain(phone)
      expect(document.body.innerHTML.replace(/\D/g, '')).not.toContain(digits)
      expect(document.body.innerHTML).not.toMatch(/tel:|wa\.me|api\.whatsapp/)
    })

    it('hides Call and WhatsApp when the buyer has no phone on record', async () => {
      window.localStorage.clear()
      window.localStorage.setItem('mortar.profile', PROFILES.loan)
      const snap = scenarioSnapshot(mixedEvents())
      snap.bookings = snap.bookings.map((b) => ({ ...b, buyer: { ...b.buyer, phone: '' } }))
      state.snapshot = snap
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
      expect(within(card()).queryByRole('link', { name: /^Call / })).toBeNull()
      expect(within(card()).queryByRole('link', { name: /^WhatsApp / })).toBeNull()
      expect(within(card()).getByRole('button', { name: 'Record An Update' })).toBeTruthy()
    })

    it('shows What they said for a buyer in doubt, and not otherwise', async () => {
      await open('loan', [...mixedEvents(), concern()])
      expect(within(card()).getByText(/^What they said:/)).toBeTruthy()
      expect(card().textContent).toContain('I am worried the loan terms are too tight.')
    })

    it('shows no What they said when the buyer is not in doubt', async () => {
      await open('loan', mixedEvents())
      expect(within(card()).queryByText(/^What they said:/)).toBeNull()
    })

    it('shortens a long concern note', async () => {
      await open('loan', [
        ...mixedEvents(),
        ev('buyer_hesitant', '2026-09-10', { track: 'sales', note: 'x'.repeat(400) })
      ])
      const said = within(card()).getByText(/^What they said:/).parentElement!.textContent!
      expect(said.length).toBeLessThan(260)
    })
  })
})
