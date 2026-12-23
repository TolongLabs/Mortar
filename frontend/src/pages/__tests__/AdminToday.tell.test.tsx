/** #652: Today tells a lay user what to do. The action wording and order come from @mortar/core (C1); the page draws them. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { callName, DEMO_PROFILES, type CaseSummary, type Snapshot, type Task } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider, usePersona } from '@/lib/persona'
import { nextAction as jevNextAction, booking, snapshot, stalledCase } from './mockSnapshot'

Element.prototype.scrollIntoView = vi.fn()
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

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  postTask: vi.fn(),
  updateTask: vi.fn(),
  fetchNextAction: vi.fn(),
  fetchTellContext: vi.fn(),
  fetchSay: vi.fn(),
  postEvent: vi.fn(),
  postApplication: vi.fn()
}))
/** What the mocked core returns per booking: the page must draw these, in the order rankQueue gives. */
const core = vi.hoisted(() => ({ actions: {} as Record<string, Record<string, unknown>> }))

let SNAP: Snapshot
let CASES: CaseSummary[]

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: mocks.refresh }),
  useCases: () => CASES
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  fetchTellContext: mocks.fetchTellContext,
  postTask: mocks.postTask,
  updateTask: mocks.updateTask,
  fetchNextAction: mocks.fetchNextAction,
  fetchSay: mocks.fetchSay,
  postEvent: mocks.postEvent,
  postApplication: mocks.postApplication
}))
// Stand-ins with the contract's shapes, so these tests prove the PAGE draws the core's answer and order. C1's own tests prove the rules.
vi.mock('@mortar/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mortar/core')>()),
  nextAction: (_summary: CaseSummary, b: { id: string }) => core.actions[b.id],
  rankQueue: (list: { urgency: number; bookingId: string }[]) =>
    [...list].sort((a, b) => b.urgency - a.urgency || a.bookingId.localeCompare(b.bookingId)),
  inQueue: (summary: CaseSummary, tasks: Task[], today: string) =>
    !tasks.some((t) => t.bookingId === summary.bookingId && t.status === 'open' && t.dueOn > today)
}))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}))

import { ChasePage } from '@/pages/ChasePage'

const NAMES = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX']
// urgency order is NOT the days order: BK-0003 first, then 0001, 0005, 0002, 0006, 0004.
const URGENCY: Record<string, number> = {
  'BK-0003': 90,
  'BK-0001': 80,
  'BK-0005': 70,
  'BK-0002': 60,
  'BK-0006': 50,
  'BK-0004': 40
}
const KIND: Record<string, ['call' | 'whatsapp', string]> = {
  'BK-0003': ['call', 'Call'],
  'BK-0001': ['call', 'Call'],
  'BK-0005': ['whatsapp', 'WhatsApp'],
  'BK-0002': ['call', 'Call'],
  'BK-0006': ['whatsapp', 'WhatsApp'],
  'BK-0004': ['call', 'Call']
}
const WHY: Record<string, string> = {
  'BK-0003': 'Loan offer ends in 4 days',
  'BK-0001': 'Buyer is doubting',
  'BK-0005': 'Papers missing',
  'BK-0002': 'Bank is silent',
  'BK-0006': 'Signing date not set',
  'BK-0004': 'High-value unit'
}

function data(count = 6) {
  const ids = NAMES.slice(0, count).map((_, i) => `BK-000${i + 1}`)
  SNAP = snapshot({
    bookings: ids.map((id, i) =>
      booking(id, {
        unit: `A-0${i + 1}-01`,
        priceRm: 400000 + i * 10000,
        buyer: { ...booking(id).buyer, name: `SAMPLE BUYER ${NAMES[i]}`, ic: '000000-00-XXXX' }
      })
    ),
    nextActions: [],
    tasks: []
  })
  CASES = ids.map((id, i) =>
    stalledCase(id, {
      daysSinceEvidence: 30 - i * 4,
      stallReasons: [`No Update For ${30 - i * 4} Days`],
      applications: [{ id: `APP-${i}`, bank: 'Crestline Bank', status: 'submitted' }]
    })
  )
  core.actions = Object.fromEntries(
    ids.map((id, i) => {
      const [channel, label] = KIND[id]
      return [
        id,
        {
          bookingId: id,
          kind: channel,
          channel,
          who: `SAMPLE BUYER ${NAMES[i]}`,
          sentence: `${label} SAMPLE BUYER ${NAMES[i]}: ${WHY[id].toLowerCase()}. Ask what to do next.`,
          why: WHY[id],
          whyKind: 'other',
          say: `Hi SAMPLE BUYER ${NAMES[i]}, rule line for ${id}.`,
          valueRm: 400000 + i * 10000,
          urgency: URGENCY[id]
        }
      ]
    })
  )
}

function renderToday(profile = 'sales-nurul-aina') {
  window.localStorage.setItem('mortar.profile', profile)
  return render(
    <MemoryRouter initialEntries={['/chase']}>
      <ThemeProvider>
        <PersonaProvider>
          <Routes>
            <Route path="/chase" element={<ChasePage />} />
            <Route path="/bookings/:id" element={<p>case page</p>} />
          </Routes>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}
const strip = () => screen.getByRole('region', { name: 'Do This Now' })
const rowIds = () =>
  screen.getAllByTestId(/^today-row-/).map((r) => r.getAttribute('data-testid')!.replace('today-row-', ''))

describe('Today tells me what to do (#652)', () => {
  beforeEach(() => {
    cleanup()
    window.localStorage.clear()
    vi.clearAllMocks()
    mocks.fetchSay.mockImplementation(() => new Promise(() => {}))
    mocks.fetchTellContext.mockResolvedValue({ offers: {}, bankers: {} })
    mocks.refresh.mockResolvedValue(undefined)
    data()
  })

  it('AC1: the strip is the top-ranked case with its sentence, why and channel, not the one stalled longest', () => {
    renderToday()
    expect(strip().textContent).toContain('SAMPLE BUYER THREE')
    expect(strip().textContent).toContain('Call SAMPLE BUYER THREE: loan offer ends in 4 days. Ask what to do next.')
    expect(strip().textContent).toContain('Why first: Loan offer ends in 4 days')
    expect(strip().textContent).toContain('1 of 6')
    expect(within(strip()).getByText('Call')).toBeTruthy()
  })

  it('AC1: the next cases follow in rankQueue order, each with its sentence and why chip', () => {
    renderToday()
    expect(rowIds()).toEqual(['BK-0001', 'BK-0005', 'BK-0002', 'BK-0006', 'BK-0004'])
    const row = screen.getByTestId('today-row-BK-0005')
    expect(row.textContent).toContain('WhatsApp SAMPLE BUYER FIVE: papers missing.')
    expect(within(row).getByText('Papers missing')).toBeTruthy()
    expect(row.getAttribute('title')).toContain('Ask what to do next.')
    expect(screen.queryByRole('button', { name: '1 More Case' })).toBeNull()
    expect(screen.getByRole('link', { name: /View All 6/ })).toBeTruthy()
  })

  it('has no Not Now: Snooze replaces it', () => {
    renderToday()
    expect(screen.queryByRole('button', { name: 'Not Now' })).toBeNull()
    expect(within(strip()).getByRole('button', { name: 'Snooze' })).toBeTruthy()
  })

  it('still has exactly one coral button, Open The Case, which opens that case', () => {
    renderToday()
    const coral = [...document.querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
    expect(coral).toHaveLength(1)
    const open = screen.getByRole('link', { name: 'Open The Case' })
    expect(open.getAttribute('href')).toBe('/bookings/BK-0003')
    fireEvent.click(open)
    expect(screen.getByText('case page')).toBeTruthy()
  })

  it('opens the rest of the queue from View All, with no order fold to unfold', () => {
    renderToday()
    expect(screen.queryByRole('button', { name: /How Mortar Chooses The Order/ })).toBeNull()
    expect(screen.queryByText('A loan offer is about to end')).toBeNull()
    expect(screen.queryByRole('button', { name: '1 More Case' })).toBeNull()
    const viewAll = screen.getByRole('link', { name: /View All 6/ })
    expect(viewAll.getAttribute('href')).toBe('/chase?view=all')
    fireEvent.click(viewAll)
    expect(screen.getByRole('heading', { name: 'All Actions' })).toBeTruthy()
    expect(screen.getByTestId('chase-card-BK-0004')).toBeTruthy()
    expect(screen.getAllByTestId(/chase-card-/)).toHaveLength(6)
  })

  describe('what to say (rules first, AI only when it answers)', () => {
    it('shows the rule line at once, with no AI mark, while the AI line is awaited', async () => {
      renderToday()
      expect(within(strip()).getByText('What to say')).toBeTruthy()
      expect(within(strip()).getByText('Hi SAMPLE BUYER THREE, rule line for BK-0003.')).toBeTruthy()
      expect(screen.queryByText('Mortar AI wrote this')).toBeNull()
      await waitFor(() => expect(mocks.fetchSay).toHaveBeenCalledWith('BK-0003'))
    })

    it('swaps in the AI line with the mark only when the source is ai', async () => {
      mocks.fetchSay.mockResolvedValue({ say: 'Hi, the AI line.', source: 'ai' })
      renderToday()
      expect(await within(strip()).findByText('Hi, the AI line.')).toBeTruthy()
      expect(within(strip()).getByText('Mortar AI wrote this')).toBeTruthy()
      expect(within(strip()).queryByText('Hi SAMPLE BUYER THREE, rule line for BK-0003.')).toBeNull()
    })

    it('keeps the rule line and shows no AI mark when the source is rules', async () => {
      mocks.fetchSay.mockResolvedValue({ say: 'Hi SAMPLE BUYER THREE, rule line for BK-0003.', source: 'rules' })
      renderToday()
      await waitFor(() => expect(mocks.fetchSay).toHaveBeenCalled())
      expect(within(strip()).getByText('Hi SAMPLE BUYER THREE, rule line for BK-0003.')).toBeTruthy()
      expect(screen.queryByText('Mortar AI wrote this')).toBeNull()
    })

    it('keeps the rule line, shows no error and no AI mark when the AI call fails', async () => {
      mocks.fetchSay.mockRejectedValue(new Error('AI is down'))
      renderToday()
      await waitFor(() => expect(mocks.fetchSay).toHaveBeenCalled())
      expect(within(strip()).getByText('Hi SAMPLE BUYER THREE, rule line for BK-0003.')).toBeTruthy()
      expect(screen.queryByText('Mortar AI wrote this')).toBeNull()
      expect(screen.queryByText(/AI is down/)).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('does not fetch the AI line until the tell facts have loaded, then fetches it', async () => {
      let loadTell: (context: { offers: Record<string, never>; bankers: Record<string, never> }) => void = () => {}
      mocks.fetchTellContext.mockImplementation(
        () =>
          new Promise((resolve) => {
            loadTell = resolve
          })
      )
      renderToday()
      // The rule line shows, but Mortar AI's line must wait for the page's own facts.
      expect(within(strip()).getByText('Hi SAMPLE BUYER THREE, rule line for BK-0003.')).toBeTruthy()
      await act(async () => {
        await Promise.resolve()
      })
      expect(mocks.fetchSay).not.toHaveBeenCalled()

      await act(async () => {
        loadTell({ offers: {}, bankers: {} })
      })
      await waitFor(() => expect(mocks.fetchSay).toHaveBeenCalledWith('BK-0003'))
    })

    it('keeps the rule line and never fetches the AI line when the tell facts cannot be read', async () => {
      mocks.fetchTellContext.mockRejectedValue(new Error('tell facts are down'))
      renderToday()
      expect(within(strip()).getByText('Hi SAMPLE BUYER THREE, rule line for BK-0003.')).toBeTruthy()
      await act(async () => {
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(mocks.fetchSay).not.toHaveBeenCalled()
      expect(screen.queryByText('Mortar AI wrote this')).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('shows no What to say block for a case with no line (no buyer phone)', () => {
      core.actions['BK-0003'] = { ...core.actions['BK-0003'], say: null, channel: null }
      renderToday()
      expect(within(strip()).queryByText('What to say')).toBeNull()
      expect(mocks.fetchSay).not.toHaveBeenCalled()
    })
  })

  describe('AC2: Snooze', () => {
    function openSnooze() {
      fireEvent.click(within(strip()).getByRole('button', { name: 'Snooze' }))
      return screen.getByRole('region', { name: 'Snooze SAMPLE BUYER THREE' })
    }

    it('opens a panel with reasons and dates, and saves nothing until the button is pressed', () => {
      renderToday()
      const panel = openSnooze()
      for (const reason of ['Tried, no answer', 'Waiting on someone', 'Other'])
        expect(within(panel).getByRole('radio', { name: reason })).toBeTruthy()
      expect(within(panel).getByRole('radio', { name: /^Tomorrow/ })).toBeTruthy()
      expect(within(panel).getByRole('button', { name: 'Cancel' })).toBeTruthy()
      expect(mocks.postTask).not.toHaveBeenCalled()
    })

    it('puts focus on the checked reason, moves the reason with the arrow keys, and shows the date picker only when asked', async () => {
      renderToday()
      const panel = openSnooze()
      const first = within(panel).getByRole('radio', { name: 'Tried, no answer' })
      expect(first.getAttribute('aria-checked')).toBe('true')
      expect(document.activeElement).toBe(first)
      fireEvent.keyDown(first, { key: 'ArrowDown' })
      await waitFor(() =>
        expect(within(panel).getByRole('radio', { name: 'Waiting on someone' }).getAttribute('aria-checked')).toBe(
          'true'
        )
      )
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' })
      await waitFor(() =>
        expect(within(panel).getByRole('radio', { name: 'Tried, no answer' }).getAttribute('aria-checked')).toBe('true')
      )
      // The date picker is not on screen until "Pick a date" is chosen, and it is not inside the radio group.
      expect(within(panel).queryByRole('button', { name: /^Comes Back On/ })).toBeNull()
      fireEvent.click(within(panel).getByRole('radio', { name: 'Pick a date' }))
      const picker = within(panel).getByRole('button', { name: /^Comes Back On/ })
      expect(picker.closest('[role="radiogroup"]')).toBeNull()
    })

    it('closes on Escape and gives focus back to the Snooze button', async () => {
      renderToday()
      const panel = openSnooze()
      fireEvent.keyDown(within(panel).getByRole('radio', { name: 'Tried, no answer' }), { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Snooze SAMPLE BUYER THREE' })).toBeNull())
      expect(document.activeElement).toBe(within(strip()).getByRole('button', { name: 'Snooze' }))
      expect(mocks.postTask).not.toHaveBeenCalled()
    })

    it.each([
      ['a radio', (panel: HTMLElement) => within(panel).getByRole('radio', { name: 'Tried, no answer' })],
      ['Cancel', (panel: HTMLElement) => within(panel).getByRole('button', { name: 'Cancel' })],
      ['Snooze Until', (panel: HTMLElement) => within(panel).getByRole('button', { name: /^Snooze Until/ })],
      ['the page body', () => document.body]
    ] as const)(
      'closes on Escape with focus on %s, and gives focus back to the Snooze button',
      async (_where, target) => {
        renderToday()
        const panel = openSnooze()
        const element = target(panel)
        element.focus()
        fireEvent.keyDown(element === document.body ? document.body : document.activeElement!, { key: 'Escape' })
        await waitFor(() => expect(screen.queryByRole('region', { name: 'Snooze SAMPLE BUYER THREE' })).toBeNull())
        expect(document.activeElement).toBe(within(strip()).getByRole('button', { name: 'Snooze' }))
        expect(mocks.postTask).not.toHaveBeenCalled()
      }
    )

    it("saves the rule's own action, never a different move Mortar AI suggests", async () => {
      // Mortar AI (fresh, usable) names another move for the top case; Snooze must still follow the shown rule: a call.
      SNAP = { ...SNAP, nextActions: [jevNextAction('BK-0003', 'request_document', 'sales_admin')] }
      mocks.postTask.mockResolvedValue({})
      renderToday()
      const panel = openSnooze()
      fireEvent.click(within(panel).getByRole('button', { name: /^Snooze Until/ }))
      await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(1))
      expect(mocks.postTask.mock.calls[0][0].action).toBe('call_buyer')
    })

    it('Cancel closes the panel and saves nothing', () => {
      renderToday()
      const panel = openSnooze()
      fireEvent.click(within(panel).getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByRole('region', { name: 'Snooze SAMPLE BUYER THREE' })).toBeNull()
      expect(mocks.postTask).not.toHaveBeenCalled()
    })

    it('saves a "Snoozed: <reason>" task due on the chosen day, and the case leaves the list', async () => {
      // The server keeps the task; the refreshed snapshot carries it.
      mocks.postTask.mockImplementation(async (payload: Task) => {
        SNAP = { ...SNAP, tasks: [{ ...payload, id: 'TASK-SNOOZE', status: 'open' } as Task] }
        return payload
      })
      renderToday()
      const panel = openSnooze()
      fireEvent.click(within(panel).getByRole('radio', { name: 'Waiting on someone' }))
      fireEvent.click(within(panel).getByRole('radio', { name: /^Tomorrow/ }))
      fireEvent.click(within(panel).getByRole('button', { name: /^Snooze Until/ }))

      await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(1))
      expect(mocks.postTask).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-0003',
          title: 'Snoozed: Waiting on someone',
          dueOn: '2026-09-19',
          action: expect.any(String)
        })
      )
      await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
      cleanup()
      renderToday()
      // It left the queue: the next ranked case leads, and the snoozed one is nowhere on the list.
      expect(strip().textContent).toContain('SAMPLE BUYER ONE')
      expect(strip().textContent).toContain('1 of 5')
      expect(screen.queryByTestId('today-row-BK-0003')).toBeNull()
    })

    it('shows a plain sentence and keeps the case on the list when the save fails', async () => {
      mocks.postTask.mockRejectedValue(new Error('Could Not Save The Task. Try Again.'))
      renderToday()
      const panel = openSnooze()
      fireEvent.click(within(panel).getByRole('radio', { name: 'Other' }))
      fireEvent.click(within(panel).getByRole('radio', { name: /^Tomorrow/ }))
      fireEvent.click(within(panel).getByRole('button', { name: /^Snooze Until/ }))
      expect(await screen.findByText(/Could Not Save The Task/)).toBeTruthy()
      expect(strip().textContent).toContain('SAMPLE BUYER THREE')
    })
  })

  describe('Call and WhatsApp on the strip', () => {
    const coral = () =>
      [...document.querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))

    it('offers Call and WhatsApp as quiet links to the server routes, named with callName', () => {
      renderToday()
      const who = callName('SAMPLE BUYER THREE')
      const call = within(strip()).getByRole('link', { name: `Call ${who}` })
      const whatsapp = within(strip()).getByRole('link', { name: `WhatsApp ${who}` })
      expect(call.getAttribute('href')).toBe('/api/bookings/BK-0003/call')
      expect(whatsapp.getAttribute('href')).toBe('/api/bookings/BK-0003/whatsapp?kind=say')
      for (const link of [call, whatsapp]) {
        expect(link.getAttribute('target')).toBe('_blank')
        expect(link.getAttribute('rel')).toBe('noopener noreferrer')
      }
      expect(call.classList.contains('bg-v2-accent')).toBe(false)
      expect(whatsapp.classList.contains('bg-v2-accent')).toBe(false)
    })

    it.each([
      ['Ahmad Faisal bin Abdullah', 'Ahmad Faisal'],
      ['Kavitha a/p Subramaniam', 'Kavitha'],
      ['Tan Wei Ming', 'Tan Wei Ming']
    ])('names %s as %s on both buttons, never the first word alone', (full, expected) => {
      expect(callName(full)).toBe(expected)
      SNAP.bookings = SNAP.bookings.map((b) => (b.id === 'BK-0003' ? { ...b, buyer: { ...b.buyer, name: full } } : b))
      renderToday()
      expect(within(strip()).getByRole('link', { name: `Call ${expected}` })).toBeTruthy()
      expect(within(strip()).getByRole('link', { name: `WhatsApp ${expected}` })).toBeTruthy()
    })

    it('still has exactly one coral button', () => {
      renderToday()
      expect(coral().map((el) => el.textContent)).toEqual(['Open The Case'])
    })

    it('hides both when the case has no channel (no buyer phone)', () => {
      core.actions['BK-0003'] = { ...core.actions['BK-0003'], channel: null }
      renderToday()
      expect(within(strip()).queryByRole('link', { name: /^Call / })).toBeNull()
      expect(within(strip()).queryByRole('link', { name: /^WhatsApp / })).toBeNull()
      expect(coral().map((el) => el.textContent)).toEqual(['Open The Case'])
    })

    it('puts no phone number, tel: or wa.me link anywhere on the page', () => {
      renderToday()
      const phone = SNAP.bookings[0].buyer.phone
      expect(document.body.innerHTML).not.toContain(phone)
      expect(document.body.innerHTML.replace(/\D/g, '')).not.toContain(phone.replace(/\D/g, ''))
      expect(document.body.innerHTML).not.toMatch(/tel:|wa\.me|api\.whatsapp/)
    })
  })

  it('shows the whole queue to the Manager unchanged: no strip on Manager Today', () => {
    renderToday('manager')
    expect(screen.queryByRole('region', { name: 'Do This Now' })).toBeNull()
  })
})

describe('#663 review: a desk switch starts Today afresh', () => {
  beforeEach(() => {
    cleanup()
    window.localStorage.clear()
    vi.clearAllMocks()
    mocks.fetchSay.mockImplementation(() => new Promise(() => {}))
    mocks.fetchTellContext.mockResolvedValue({ offers: {}, bankers: {} })
    mocks.refresh.mockResolvedValue(undefined)
    data()
  })

  function Switch() {
    const { setProfile } = usePersona()
    const farah = DEMO_PROFILES.find((p) => p.id === 'sales-farah-izzati')!
    return (
      <button type="button" onClick={() => setProfile(farah)}>
        Switch Desk
      </button>
    )
  }

  it("reads the new desk's offers and bankers instead of keeping the last desk's", async () => {
    window.localStorage.setItem('mortar.profile', 'sales-nurul-aina')
    render(
      <MemoryRouter initialEntries={['/chase']}>
        <ThemeProvider>
          <PersonaProvider>
            <Switch />
            <Routes>
              <Route path="/chase" element={<ChasePage />} />
            </Routes>
          </PersonaProvider>
        </ThemeProvider>
      </MemoryRouter>
    )
    await waitFor(() => expect(mocks.fetchTellContext).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: 'Switch Desk' }))
    await waitFor(() => expect(mocks.fetchTellContext).toHaveBeenCalledTimes(2))
  })
})
