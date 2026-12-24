/** Bug hunt (#652): claims 5, 13 and 15 of the Gemini review, each with a failing test on the unfixed code. Made-up data only. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_PROFILES, type Booking, type CaseSummary, type TellAction } from '@mortar/core'
import { TodayHome, type TodayRow } from '@/components/chase/TodayHome'
import { SnoozePanel } from '@/components/chase/SnoozePanel'
import { ThemeProvider } from '@/hooks/useTheme'
import { fetchSay } from '@/lib/api'
import { PersonaProvider } from '@/lib/persona'
import { booking as makeBooking, snapshot as makeSnapshot, stalledCase } from '@/pages/__tests__/mockSnapshot'

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchTellContext: vi.fn(async () => ({ offers: {}, bankers: {} })),
  fetchSay: vi.fn()
}))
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

const action = (id: string, over: Partial<TellAction> = {}): TellAction =>
  ({
    bookingId: id,
    kind: 'call',
    channel: 'call',
    who: 'SAMPLE BUYER',
    sentence: `Call SAMPLE: a concern is waiting for an answer (${id}).`,
    why: 'Buyer is doubting',
    whyKind: 'buyer_doubt',
    say: `Hi SAMPLE, the rule line for ${id}.`,
    valueRm: 500000,
    urgency: 500,
    ...over
  }) as TellAction

const row = (id: string, over: Partial<TellAction> = {}): TodayRow => {
  const booking: Booking = makeBooking(id, { unit: `A-${id.slice(-2)}-01` })
  return {
    booking,
    summary: stalledCase(id) as CaseSummary,
    step: { action: 'call_buyer', label: 'Call The Buyer', ownerRole: 'sales' } as TodayRow['step'],
    action: action(id, over)
  }
}

function show(
  rows: TodayRow[],
  onSnooze: (r: TodayRow, reason: string, dueOn: string) => Promise<void> = async () => {},
  factsReady = true
) {
  const profile = DEMO_PROFILES.find((p) => p.id === 'sales-nurul-aina')!
  const ui = (rs: TodayRow[], ready: boolean = factsReady) => (
    <MemoryRouter>
      <ThemeProvider>
        <PersonaProvider initialPersona="sales-admin">
          <TodayHome
            snapshot={makeSnapshot({ bookings: rs.map((r) => r.booking) })}
            cases={rs.map((r) => r.summary)}
            profile={profile}
            stalledValueRm={rs.reduce((sum, r) => sum + r.booking.priceRm, 0)}
            stalledCount={rs.length}
            rows={rs}
            suggested={() => null}
            today="2026-09-18"
            loading={false}
            failed={false}
            refreshFailed={false}
            onRetry={() => {}}
            factsReady={ready}
            onSnooze={onSnooze}
          />
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
  const view = render(ui(rows))
  return { rerender: (rs: TodayRow[], ready?: boolean) => view.rerender(ui(rs, ready)) }
}
const strip = () => screen.getByRole('region', { name: 'Do This Now' })
/** Opens What To Say; Mortar AI's wording lives in this panel and nowhere on the page. */
const openSay = () => {
  fireEvent.click(within(strip()).getByRole('button', { name: 'What To Say' }))
  return screen.getByRole('dialog', { name: 'What To Say' })
}

describe('claim 5: the AI line follows the case, not only its id (TodayHome half)', () => {
  beforeEach(() => {
    vi.mocked(fetchSay).mockResolvedValue({ say: 'Hi, the AI line.', source: 'ai' })
  })
  afterEach(cleanup)

  it('drops the AI line and its mark when the same case loses its line to say', async () => {
    const { rerender } = show([row('BK-0001')])
    const panel = openSay()
    expect(await within(panel).findByText('Hi, the AI line.')).toBeTruthy()
    expect(within(panel).getByText('Mortar AI wrote this')).toBeTruthy()

    rerender([row('BK-0001', { say: null, channel: null })])

    expect(screen.queryByText('Mortar AI wrote this')).toBeNull()
    expect(screen.queryByText('Hi, the AI line.')).toBeNull()
    expect(within(strip()).queryByRole('button', { name: 'What To Say' })).toBeNull()
  })

  it('asks for a new line when the same case gets a different action', async () => {
    vi.mocked(fetchSay).mockResolvedValueOnce({ say: 'Hi, the AI line for the doubt.', source: 'ai' })
    const { rerender } = show([row('BK-0001')])
    expect(await within(openSay()).findByText('Hi, the AI line for the doubt.')).toBeTruthy()

    vi.mocked(fetchSay).mockResolvedValueOnce({ say: 'Hi, the AI line for the offer.', source: 'ai' })
    rerender([
      row('BK-0001', {
        sentence: 'Call SAMPLE: the Apex Bank loan offer ends Mon 21 Sep.',
        why: 'Loan offer ends in 3 days',
        whyKind: 'offer_expiring',
        say: 'Hi SAMPLE, the offer ends on Mon 21 Sep.'
      })
    ])

    // The old AI line was written for the doubt, so it must not stay under the offer sentence.
    expect(screen.queryByText('Hi, the AI line for the doubt.')).toBeNull()
    await waitFor(() => expect(vi.mocked(fetchSay).mock.calls.length).toBeGreaterThanOrEqual(2))
  })
})

describe('the AI line waits for the tell facts', () => {
  beforeEach(() => {
    vi.mocked(fetchSay).mockClear()
    vi.mocked(fetchSay).mockResolvedValue({ say: 'Hi, the AI line.', source: 'ai' })
  })
  afterEach(cleanup)

  it('keeps the rule line and does not fetch the AI line while the facts are not ready', async () => {
    const { rerender } = show([row('BK-0001')], async () => {}, false)
    expect(within(openSay()).getByText('Hi SAMPLE, the rule line for BK-0001.')).toBeTruthy()
    await act(async () => {
      await Promise.resolve()
    })
    expect(fetchSay).not.toHaveBeenCalled()

    rerender([row('BK-0001')], true)

    await waitFor(() => expect(fetchSay).toHaveBeenCalled())
    expect(await within(openSay()).findByText('Hi, the AI line.')).toBeTruthy()
    expect(fetchSay).toHaveBeenCalledWith('BK-0001')
  })
})

describe('claim 13: snooze state belongs to the case it was started on', () => {
  afterEach(cleanup)

  it('does not carry a busy snooze or its answer over to the next case on top', async () => {
    let settle: () => void = () => {}
    const first = new Promise<void>((resolve) => {
      settle = resolve
    })
    const { rerender } = show([row('BK-0001'), row('BK-0002')], () => first)
    fireEvent.click(within(strip()).getByRole('button', { name: 'Snooze' }))
    fireEvent.click(
      within(screen.getByRole('region', { name: /^Snooze/ })).getByRole('button', { name: /^Snooze Until/ })
    )

    // A refresh puts the next case on top while the first request is still in flight.
    rerender([row('BK-0002'), row('BK-0003')])
    fireEvent.click(within(strip()).getByRole('button', { name: 'Snooze' }))
    const panel = screen.getByRole('region', { name: /^Snooze/ })
    const go = within(panel).getByRole('button', { name: /^Snooz(e Until|ing)/ })
    expect(go.textContent).toMatch(/^Snooze Until/)
    expect(go.hasAttribute('disabled')).toBe(false)

    settle()
    await waitFor(() => expect(screen.getByRole('region', { name: /^Snooze/ })).toBeTruthy())
  })
})

describe('claim 15: the Snooze panel has valid element ids', () => {
  afterEach(cleanup)

  it('uses no whitespace or comma in any id', () => {
    render(<SnoozePanel name="SAMPLE BUYER" today="2026-09-18" busy={false} onSnooze={() => {}} onCancel={() => {}} />)
    const ids = [...document.querySelectorAll('[id]')].map((el) => el.id)
    expect(ids.length).toBeGreaterThan(4)
    for (const id of ids) expect(id).not.toMatch(/[\s,]/)
  })
})

describe('#663 review: a silent bank is a call to the banker', () => {
  afterEach(cleanup)

  it("offers no Call or WhatsApp to the buyer on the strip when the step is the bank's", () => {
    show([row('BK-0011', { kind: 'bank', who: 'Sample Banker', whyKind: 'bank_silent', why: 'Bank is silent' })])
    expect(within(strip()).queryByRole('link', { name: /^Call / })).toBeNull()
    expect(within(strip()).queryByRole('link', { name: /^WhatsApp / })).toBeNull()
    // The hero's one Accent button still opens the case.
    expect(screen.getByRole('link', { name: 'Open The Case' }).getAttribute('href')).toBe('/bookings/BK-0011')
  })

  it('keeps them on a step that reaches the buyer', () => {
    show([row('BK-0012')])
    expect(within(strip()).getByRole('link', { name: /^Call / })).toBeTruthy()
    expect(within(strip()).getByRole('link', { name: /^WhatsApp / })).toBeTruthy()
  })
})
