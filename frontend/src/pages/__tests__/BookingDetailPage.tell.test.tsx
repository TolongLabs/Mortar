import { describe, expect, it, vi } from 'vitest'
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { callName, type BuyerSignals, type CaseEvent, type NextAction, type Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { fetchSay, fetchSignals, postUpdateAssist } from '@/lib/api'
import { pickFromCaseMenu } from './openCaseMenu'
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
  {
    signals = signalsWith(0),
    buyerName,
    suggestion
  }: { signals?: BuyerSignals; buyerName?: string; suggestion?: { action: NextAction; confidence: number } } = {}
) {
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', PROFILES[profile])
  vi.mocked(fetchSignals).mockClear()
  vi.mocked(fetchSay).mockClear()
  const snap = scenarioSnapshot(events) satisfies Snapshot
  const withSuggestion = suggestion
    ? {
        ...snap,
        nextActions: [
          {
            bookingId: BOOKING_ID,
            action: {
              value: suggestion.action,
              probabilities: { [suggestion.action]: suggestion.confidence },
              confidence: suggestion.confidence
            },
            owner: { value: 'loan_admin', probabilities: { loan_admin: 0.9 }, confidence: 0.9 },
            urgency: { score: 2, confidence: 0.9 },
            meta: { source: 'cache', stale: false, latencyMs: null }
          }
        ]
      }
    : snap
  state.snapshot = buyerName
    ? {
        ...withSuggestion,
        bookings: snap.bookings.map((b) => (b.id === BOOKING_ID ? { ...b, buyer: { ...b.buyer, name: buyerName } } : b))
      }
    : withSuggestion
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
  await screen.findByRole('region', { name: 'Do This Now' })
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

const card = () => screen.getByRole('region', { name: 'Do This Now' })

describe('the case page tells me what to do in Do This Now (#653)', () => {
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

  it('AC2: the plain action, what to say and Record The Call sit in one card, with whose step it is', async () => {
    await open('loan', callCase())
    const c = within(card())
    expect(c.getByRole('button', { name: 'What To Say' })).toBeTruthy()
    expect(c.getByRole('button', { name: 'Record The Call' })).toBeTruthy()
    expect(c.getByText(/^Call Raymond/, { selector: 'p' })).toBeTruthy()
    expect(c.getByText(/A concern is waiting/)).toBeTruthy()
    expect(c.getByText(state.snapshot!.bookings.find((b) => b.id === BOOKING_ID)!.salesOwner)).toBeTruthy()
  })

  it('has one coral button, for the person whose step it is: the call', async () => {
    await open('sales', callCase())
    const coral = [...card().querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
    expect(coral.map((el) => el.textContent)).toEqual(['Call Raymond Tan Wei Hong'])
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
    fireEvent.click(within(card()).getByRole('button', { name: 'What To Say' }))
    expect(await within(card()).findByText('Hi, a reworded line for you.')).toBeTruthy()
    expect(within(card()).getByText('Mortar AI wrote this')).toBeTruthy()
  })

  it('shows the rule line and no AI mark when the AI is unavailable', async () => {
    vi.mocked(fetchSay).mockRejectedValue(new Error('AI is down'))
    await open('loan', mixedEvents())
    fireEvent.click(within(card()).getByRole('button', { name: 'What To Say' }))
    await waitFor(() =>
      expect(within(card()).getByRole('button', { name: 'Copy' }).hasAttribute('disabled')).toBe(false)
    )
    expect(within(card()).queryByText('Mortar AI wrote this')).toBeNull()
    expect(screen.queryByText(/AI is down/)).toBeNull()
  })

  describe('Call and WhatsApp, and what the buyer said', () => {
    const concern = () =>
      ev('buyer_hesitant', '2026-09-10', { track: 'sales', note: 'I am worried the loan terms are too tight.' })

    it('offers Call and WhatsApp as links to the server routes, named with callName', async () => {
      await open('loan', callCase())
      const c = within(card())
      const who = callName(state.snapshot!.bookings.find((b) => b.id === BOOKING_ID)!.buyer.name)
      const call = c.getByRole('link', { name: `Call ${who}` })
      const whatsapp = c.getByRole('link', { name: `WhatsApp ${who}` })
      expect(call.getAttribute('href')).toBe('/api/bookings/BK-9001/call')
      expect(whatsapp.getAttribute('href')).toBe('/api/bookings/BK-9001/whatsapp?kind=say')
      for (const link of [call, whatsapp]) {
        expect(link.getAttribute('target')).toBe('_blank')
        expect(link.getAttribute('rel')).toBe('noopener noreferrer')
      }
      // It is the sales desk's step, so for anyone else nothing is coral.
      const coral = [...card().querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
      expect(coral.map((el) => el.textContent)).toEqual([])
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

    it.each([
      ['Ahmad Faisal bin Abdullah', 'Ahmad Faisal'],
      ['Kavitha a/p Subramaniam', 'Kavitha'],
      ['Tan Wei Ming', 'Tan Wei Ming']
    ])('names the buyer %s as %s on both links (callName, not the first word)', async (full, expected) => {
      await open('loan', callCase(), { buyerName: full })
      const c = within(card())
      expect(c.getByRole('link', { name: `Call ${expected}` })).toBeTruthy()
      expect(c.getByRole('link', { name: `WhatsApp ${expected}` })).toBeTruthy()
    })

    describe.each([
      ['Mortar AI wins', 0.95, /^Now: Chase /],
      ['the rule stays', 0.2, /^Now: Call /]
    ] as const)("the update panel's Now line when %s", (_label, confidence, expected) => {
      it('shows the instruction the card shows, never the losing one', async () => {
        vi.mocked(postUpdateAssist).mockResolvedValueOnce({
          rewrite: null,
          followUp: { title: 'Call again', action: 'call_buyer', dueOn: '2026-09-21', reason: 'Soon.' },
          nextSentence: 'Call again on Mon 21 Sep.',
          source: 'ai'
        })
        await open('loan', callCase(), { suggestion: { action: 'chase_banker', confidence } })
        const cardText = card().textContent!
        await pickFromCaseMenu('Add Update', 'Record An Update')
        fireEvent.click(await screen.findByRole('combobox', { name: 'What Happened' }))
        fireEvent.click(await screen.findByRole('option', { name: 'Buyer Contacted' }))
        fireEvent.change(screen.getByRole('textbox', { name: /Note/ }), { target: { value: 'Spoke to the buyer.' } })
        fireEvent.click(screen.getByRole('button', { name: 'Record Update' }))
        const panel = await screen.findByLabelText('Mortar AI read of this update')
        const now = within(panel).getByText(/^Now: /)
        expect(now.textContent).toMatch(expected)
        // The card and the panel agree.
        const parts = now.textContent!.replace(/^Now: |\.$/g, '').split(': ')
        for (const part of parts) expect(cardText.toLowerCase()).toContain(part.toLowerCase())
      })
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
      await screen.findByRole('region', { name: 'Do This Now' })
      expect(within(card()).queryByRole('link', { name: /^Call / })).toBeNull()
      expect(within(card()).queryByRole('link', { name: /^WhatsApp / })).toBeNull()
      expect(within(card()).getByRole('button', { name: 'Record An Update' })).toBeTruthy()
    })

    it('shows What they said for a buyer in doubt, and not otherwise', async () => {
      await open('loan', [...mixedEvents(), concern()])
      const said = within(card()).getByRole('figure')
      expect(within(said).getByText('I am worried the loan terms are too tight.')).toBeTruthy()
      expect(within(said).getByText('Raymond Tan Wei Hong')).toBeTruthy()
    })

    it('shows no What they said when the buyer is not in doubt', async () => {
      await open('loan', mixedEvents())
      expect(within(card()).queryByRole('figure')).toBeNull()
    })

    it('shortens a long concern note', async () => {
      await open('loan', [
        ...mixedEvents(),
        ev('buyer_hesitant', '2026-09-10', { track: 'sales', note: 'x'.repeat(400) })
      ])
      const said = within(card()).getByRole('figure').textContent!
      expect(said.length).toBeLessThan(260)
    })
  })
})
