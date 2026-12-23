import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SEED,
  DEMO_PROFILES,
  FORECAST_CARD_QUESTIONS,
  REFERENCE_DATE,
  STORIES,
  cohortResult,
  defaultCohortWindow,
  forecastInsights,
  generate,
  weeklySummary,
  type Dataset,
  type Snapshot
} from '@mortar/core'
import { ASK_EVENT, type AskRequest } from '@/components/brain/askBus'
import { formatRm, formatRmCompact } from '@/components/case/format'
import { notify } from '@/components/ui/toastConfig'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { booking, snapshot } from './mockSnapshot'

const SNAP: Snapshot = snapshot({
  bookings: [
    booking('BK-9001'),
    booking('BK-0040', { unit: 'A-15-05', priceRm: 756000 }),
    booking('BK-0001', { unit: 'B-01-01', priceRm: 480000, bookingDate: '2026-07-10' })
  ],
  events: [
    {
      id: 'EV-1',
      bookingId: 'BK-0001',
      applicationId: null,
      track: 'loan',
      kind: 'booked',
      occurredAt: '2026-07-10T10:00:00+08:00',
      recordedAt: '2026-07-10T10:05:00+08:00',
      reportedBy: 'Fixture',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'generator',
      messageId: null,
      document: null,
      note: null
    },
    {
      id: 'EV-2',
      bookingId: 'BK-0001',
      applicationId: null,
      track: 'legal',
      kind: 'spa_signed',
      occurredAt: '2026-07-28T10:00:00+08:00',
      recordedAt: '2026-07-28T10:05:00+08:00',
      reportedBy: 'Fixture',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'generator',
      messageId: null,
      document: null,
      note: null
    }
  ]
})

const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
const DEMO: Dataset = {
  bookings: [...generated.bookings, ...STORIES.map(({ booking }) => booking)],
  applications: [...generated.applications, ...STORIES.flatMap(({ applications }) => applications)],
  events: [...generated.events, ...STORIES.flatMap(({ events }) => events)]
}

vi.mock('@/components/ui/toastConfig', () => ({ notify: { success: vi.fn(), error: vi.fn() } }))

const api = vi.hoisted(() => ({
  fetchHealth: vi.fn(async () => ({ ok: true, channelSummary: false })),
  sendWeeklySummary: vi.fn(async (): Promise<{ sent: true } | { sent: false; error: string }> => ({ sent: true }))
}))
vi.mock('@/lib/api', () => api)

let current: Snapshot | null = SNAP
let currentError: string | null = null
let refreshCalls = 0

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({
    snapshot: current,
    loading: false,
    error: currentError,
    refresh: async () => {
      refreshCalls += 1
    }
  }),
  useCases: () => []
}))

import { ForecastPage } from '@/pages/ForecastPage'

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

function CurrentLocation() {
  const { search } = useLocation()
  return (
    <output aria-label="Query String" role="note">
      {search}
    </output>
  )
}

function renderPage(profile = 'sales-nurul-aina', entry = '/forecast') {
  window.localStorage.setItem('mortar.profile', profile)
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ThemeProvider>
        <PersonaProvider>
          <ForecastPage />
          <CurrentLocation />
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}

const documentTitles = [
  'Signing Outlook',
  'Approved, Awaiting SPA',
  'Where Bookings Are Waiting',
  'Conversion And Turnaround',
  'Lost Bookings'
]

const canonicalQuestions = [
  'Explain the SPA signing outlook and its booking-day-30 deadline.',
  'Which approved bookings are still awaiting their SPA?',
  'Where are our unsigned bookings waiting, including older bookings?',
  'What do our recorded conversion rates and completed signing times show?',
  'What do our cancelled or lapsed bookings and second-bank follow-ups show?'
]

describe('ForecastPage', () => {
  beforeEach(() => {
    window.localStorage.clear()
    current = SNAP
    currentError = null
    refreshCalls = 0
  })

  it('shows the records date and opens Signing Outlook in the workspace', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Forecast' })).toBeTruthy()
    expect(screen.getByText('Records To 18 Sep 2026')).toBeTruthy()
    expect(screen.getByText('Expected SPAs By Day 30')).toBeTruthy()
    expect(screen.getByText('Likely Range')).toBeTruthy()
    expect(screen.getByText('Bookings In The Estimate')).toBeTruthy()
    const rail = screen.getByRole('navigation', { name: 'Reports' })
    expect(within(rail).getAllByRole('button')).toHaveLength(5)
    expect(
      within(rail)
        .getByRole('button', { name: /Signing Outlook/ })
        .getAttribute('aria-current')
    ).toBe('true')
    expect(screen.getByRole('region', { name: 'Signing Outlook' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Bookings/ })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps all five reports available to every forecast persona', () => {
    const labels = {
      manager: 'All Bookings',
      'sales-admin': 'Your Bookings',
      'loan-admin': 'Bookings Assigned To You',
      'legal-admin': 'Bookings Assigned To You'
    }

    for (const { id, persona } of DEMO_PROFILES) {
      const { unmount } = renderPage(id)
      if (persona === 'manager') {
        expect(screen.queryByRole('navigation', { name: 'Reports' })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Detailed Reports' }))
      } else {
        expect(screen.queryByRole('button', { name: 'Detailed Reports' })).toBeNull()
      }
      const rail = screen.getByRole('navigation', { name: 'Reports' })
      expect(within(rail).getAllByRole('button')).toHaveLength(5)
      expect(screen.getByText(labels[persona])).toBeTruthy()
      unmount()
    }
  })

  it('shows the same Manager rate as Conversion And Turnaround for the same intake window', () => {
    current = snapshot(DEMO)
    renderPage('manager', '/forecast?report=conversion')
    expect(screen.getByText('Records To 18 Sep 2026')).toBeTruthy()
    const rateCard = screen.getByRole('region', { name: '30-Day SPA Rate' })
    const rate = within(rateCard).getByText('44%').textContent
    expect(rateCard.textContent).toContain('11 of 25 bookings signed by day 30')

    const reports = screen.getByRole('button', { name: 'Detailed Reports' })
    expect(reports.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('navigation', { name: 'Reports' })).toBeNull()
    fireEvent.click(reports)
    expect(reports.getAttribute('aria-expanded')).toBe('true')
    const conversion = screen.getByRole('region', { name: 'Conversion And Turnaround' })
    expect(within(conversion).getByText('Signed By Day 30, 11 Of 25').parentElement?.textContent).toContain(rate)
    expect(within(conversion).getByRole('button', { name: /Booked From/ }).textContent).toContain('23 Jul 2026')
    expect(within(conversion).getByRole('button', { name: /Booked To/ }).textContent).toContain('19 Aug 2026')
    fireEvent.click(reports)
    expect(screen.queryByRole('region', { name: 'Conversion And Turnaround' })).toBeNull()
    expect(screen.getByRole('note').textContent).toBe('?report=conversion')
  })

  it('says what became of the bookings that did not sign by day 30', () => {
    current = snapshot(DEMO)
    renderPage('manager')
    const { from, to } = defaultCohortWindow(REFERENCE_DATE)
    const { signedLater, exited, unsigned } = cohortResult(DEMO, from, to, REFERENCE_DATE)
    const rateCard = screen.getByRole('region', { name: '30-Day SPA Rate' })
    const folded = () =>
      within(rateCard)
        .getByText(/signed later/)
        .closest('[hidden]')
    expect(folded()).toBeTruthy()
    fireEvent.click(within(rateCard).getByRole('button', { name: 'How This Is Counted' }))
    expect(folded()).toBeNull()
    expect(rateCard.textContent).toMatch(new RegExp(`\\b${signedLater} signed later`))
    expect(rateCard.textContent).toMatch(new RegExp(`\\b${exited} cancelled or lapsed`))
    expect(rateCard.textContent).toMatch(new RegExp(`\\b${unsigned} have not signed`))
  })

  it('sends the question of three Manager cards to the Ask window, offers two from Nearby, and holds no Ask box', () => {
    const asked: AskRequest[] = []
    const onAsk = (event: Event) => void asked.push((event as CustomEvent<AskRequest>).detail)
    window.addEventListener(ASK_EVENT, onAsk)
    current = snapshot(DEMO)
    renderPage('manager')
    for (const card of ['30-Day SPA Rate', 'Expected By Day 30', 'What To Change', 'Nearby Projects'])
      fireEvent.click(
        within(screen.getByRole('region', { name: card })).getByRole('button', { name: `Ask Mortar AI About ${card}` })
      )
    window.removeEventListener(ASK_EVENT, onAsk)
    const { rate, expected, second_bank, nearby_unit_types, nearby_bumiputera } = FORECAST_CARD_QUESTIONS
    expect(asked).toEqual([
      { question: rate },
      { question: expected },
      { question: second_bank },
      { offer: [nearby_unit_types, nearby_bumiputera] }
    ])
    expect(screen.getAllByRole('button', { name: /^Ask Mortar AI About/ })).toHaveLength(4)
    expect(screen.queryByRole('region', { name: 'Ask Mortar AI' })).toBeNull()
  })

  it('says there were no bookings to rate, with the dates, instead of 0 of 0', () => {
    current = snapshot({ bookings: [booking('BK-NEW', { bookingDate: '2026-09-17' })], events: [] })
    renderPage('manager')
    const rateCard = screen.getByRole('region', { name: '30-Day SPA Rate' })
    expect(within(rateCard).getByText('No Data')).toBeTruthy()
    expect(within(rateCard).getByText('No bookings were made from 23 Jul 2026 to 19 Aug 2026.')).toBeTruthy()
    expect(rateCard.textContent).not.toContain('0 of 0')
  })

  it('keeps the second-bank figures inside What To Change and Detailed Reports after it', () => {
    current = snapshot(DEMO)
    renderPage('manager')
    const change = screen.getByRole('region', { name: 'What To Change' })
    expect(within(change).getByRole('table', { name: 'Eligible Now' })).toBeTruthy()
    expect(within(change).getByText('Went To A Second Bank').parentElement?.textContent).toContain('11')
    const reports = screen.getByRole('button', { name: 'Detailed Reports' })
    expect(change.contains(reports)).toBe(false)
    expect(change.compareDocumentPosition(reports) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows the sum of the listed outlook prices as the Manager booked value', async () => {
    current = snapshot(DEMO)
    renderPage('manager')
    const outlook = forecastInsights(DEMO, REFERENCE_DATE).outlook
    const bookedRm = outlook.reduce((sum, row) => sum + row.priceRm, 0)
    const card = screen.getByRole('region', { name: 'Booked Value' })
    const amount = within(card).getByRole('button', { name: formatRmCompact(bookedRm) })
    expect(card.textContent).toContain(`${outlook.length} bookings in the estimate`)
    fireEvent.focus(amount)
    expect((await screen.findByRole('tooltip')).textContent).toBe(formatRm(bookedRm))
  })

  it('links every eligible booking to its case and gives the three lifts per 20 bookings', () => {
    current = snapshot(DEMO)
    renderPage('manager')
    const eligible = forecastInsights(DEMO, REFERENCE_DATE).secondBank.followUp
    const table = screen.getByRole('table', { name: 'Eligible Now' })
    expect(eligible).toHaveLength(3)
    expect(
      within(table)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    ).toEqual(eligible.map(({ bookingId }) => `/bookings/${bookingId}`))
    for (const { bookingId, unit, priceRm, assigneeName } of eligible) {
      const row = within(table).getByRole('row', { name: new RegExp(bookingId) })
      expect(within(row).getByRole('link', { name: `${unit} ${bookingId}` })).toBeTruthy()
      expect(within(row).getByText(formatRm(priceRm))).toBeTruthy()
      expect(within(row).getByText(assigneeName!)).toBeTruthy()
    }

    const lifts = screen.getByRole('table', { name: 'If The Second-Bank Rate Lifts' })
    expect(within(lifts).getByRole('columnheader', { name: 'Per 20 Eligible' })).toBeTruthy()
    expect(within(lifts).getByRole('columnheader', { name: 'For The 3 Eligible Now' })).toBeTruthy()
    for (const [points, perTwenty, forEligible] of [
      ['+5 points', '1 more SPA', '0.15 more'],
      ['+10 points', '2 more SPAs', '0.3 more'],
      ['+20 points', '4 more SPAs', '0.6 more']
    ]) {
      const row = within(lifts).getByRole('row', { name: new RegExp(perTwenty) })
      expect(within(row).getByRole('cell', { name: points })).toBeTruthy()
      expect(within(row).getByRole('cell', { name: forEligible })).toBeTruthy()
    }
  })

  it('keeps future bookings and late-recorded updates out of the Manager lead', () => {
    current = snapshot({
      ...DEMO,
      bookings: [...DEMO.bookings, booking('BK-FUTURE', { bookingDate: '2026-09-19', priceRm: 9000000 })],
      events: [
        ...DEMO.events,
        {
          ...SNAP.events[1]!,
          id: 'EV-RECORDED-LATER',
          bookingId: 'BK-0016',
          occurredAt: '2026-09-17T10:00:00+08:00',
          recordedAt: '2026-09-19T10:00:00+08:00'
        }
      ]
    })
    renderPage('manager')
    expect(screen.getByText('Records To 18 Sep 2026')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Booked Value' })).getByText('RM 29.2m')).toBeTruthy()
    expect(
      within(screen.getByRole('table', { name: 'Eligible Now' })).getByRole('link', { name: /BK-0016/ })
    ).toBeTruthy()
  })

  it('copies the Manager weekly summary from the same figures and confirms the copy', async () => {
    current = snapshot(DEMO)
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      renderPage('manager')
      const summary = weeklySummary(DEMO, forecastInsights(DEMO, REFERENCE_DATE))
      const expectedRm = summary.expectedRm.toLocaleString('en-MY', { maximumFractionDigits: 0 })
      fireEvent.click(screen.getByRole('button', { name: 'Copy Weekly Summary' }))
      expect(writeText).toHaveBeenCalledExactlyOnceWith(
        [
          'Forecast Weekly Summary | Records To 18 Sep 2026',
          '30-Day SPA Rate: 44% (11 of 25 bookings, 23 Jul 2026 to 19 Aug 2026)',
          `Booked Value: ${formatRm(summary.bookedRm)}`,
          `Expected By Day 30: RM ${expectedRm}`,
          `New Stalls In The Past Week: ${summary.newStalls}`,
          `New Stalls: ${summary.newStallIds.join(', ')}`
        ].join('\n')
      )
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith('Weekly summary copied to the clipboard.', { href: '/forecast' })
      )
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original)
      else Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('expands and collapses all four Manager derivations with their buttons', () => {
    current = snapshot(DEMO)
    renderPage('manager')
    const methods = [
      /Signed By Day 30 ÷ All Bookings Made11 ÷ 25 = 44%/,
      /Sum Of Booking Prices\d+ bookings add up to RM/,
      /Booking Price × Chance Of Signing By Day 30/,
      /Went To A Second Bank counts bookings/
    ]
    const buttons = screen.getAllByRole('button', { name: 'How This Is Counted' })
    expect(buttons).toHaveLength(4)
    for (const [index, button] of buttons.entries()) {
      const explanation = document.getElementById(button.getAttribute('aria-controls')!)!
      expect(explanation.textContent).toMatch(methods[index]!)
      expect(button.getAttribute('aria-expanded')).toBe('false')
      expect(explanation.hidden).toBe(true)
      fireEvent.click(button)
      expect(button.getAttribute('aria-expanded')).toBe('true')
      expect(explanation.hidden).toBe(false)
      fireEvent.click(button)
      expect(button.getAttribute('aria-expanded')).toBe('false')
      expect(explanation.hidden).toBe(true)
    }
  })

  it('uses the booking snapshot date and names project history separately from accessible cases', () => {
    current = snapshot({
      ...SNAP,
      forecastModel: {
        version: 1,
        asOf: '2026-09-16',
        refreshedAt: '2026-09-16T09:00:00+08:00',
        nextRefreshAt: '2026-09-23T09:00:00+08:00',
        groups: {},
        stages: [],
        overall: { signed: 3, resolved: 8 }
      }
    })

    renderPage()
    expect(screen.getByText('Records To 18 Sep 2026')).toBeTruthy()
    const rail = screen.getByRole('navigation', { name: 'Reports' })
    expect(
      within(rail).getByText('Rates use project-wide history to 16 Sep 2026. Case rows show your bookings only.')
    ).toBeTruthy()
  })

  it('shows unavailable forecast figures without hiding operational reports', () => {
    current = snapshot({ bookings: [booking('BK-NO-HISTORY')], applications: [], events: [] })

    renderPage()
    expect(screen.getByRole('status').textContent).toMatch(/needs more resolved booking history/i)
    expect(screen.getByRole('button', { name: /Signing Outlook/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Approved, Awaiting SPA/ })).toBeTruthy()
  })

  it('keeps supported zero separate from unavailable history', () => {
    current = snapshot({
      bookings: [booking('BK-SIGNED', { bookingDate: '2026-07-01' })],
      events: [
        {
          id: 'EV-SIGNED',
          bookingId: 'BK-SIGNED',
          applicationId: null,
          track: 'legal',
          kind: 'spa_signed',
          occurredAt: '2026-07-20T10:00:00+08:00',
          recordedAt: '2026-07-20T10:05:00+08:00',
          reportedBy: 'Fixture',
          verifiedBy: 'Nurul Aina',
          status: 'confirmed',
          source: 'generator',
          messageId: null,
          document: null,
          note: null
        }
      ]
    })

    renderPage()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getAllByText('Expected SPAs By Day 30')[0]?.parentElement?.textContent).toContain('0')
    expect(screen.getByText('Likely Range').parentElement?.textContent).toContain('0 – 0')
  })

  it('writes the selected report to the URL and shows it in place', () => {
    renderPage('sales-nurul-aina', '/forecast?keep=1')
    const trigger = screen.getByRole('button', { name: /Conversion And Turnaround/ })
    fireEvent.click(trigger)
    expect(screen.getByRole('note').textContent).toBe('?keep=1&report=conversion')
    const pane = screen.getByRole('region', { name: 'Conversion And Turnaround' })
    expect(within(pane).getByRole('tab', { name: /Signed Bookings/ })).toBeTruthy()
    expect(trigger.getAttribute('aria-current')).toBe('true')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('falls back to Signing Outlook for an unknown report', () => {
    renderPage('sales-nurul-aina', '/forecast?report=missing')
    expect(screen.getByRole('region', { name: 'Signing Outlook' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Signing Outlook/ }).getAttribute('aria-current')).toBe('true')
    expect(screen.getByRole('note').textContent).toBe('?report=missing')
  })

  it('points the Manager from recorded exits to the second-bank scenario', () => {
    renderPage('manager', '/forecast?report=lost')
    fireEvent.click(screen.getByRole('button', { name: 'Detailed Reports' }))
    const lost = screen.getByRole('region', { name: 'Lost Bookings' })
    fireEvent.click(within(lost).getByRole('button', { name: 'How This Is Counted' }))
    const method = screen.getByRole('dialog', { name: 'How This Is Counted' })
    expect(method.textContent).toContain('This report only counts recorded outcomes.')
    expect(method.textContent).toContain('See What To Change for the second-bank scenario.')
  })

  it('returns focus to How This Is Counted after Escape', async () => {
    renderPage('sales-nurul-aina', '/forecast?report=lost')
    const opener = screen.getByRole('button', { name: 'How This Is Counted' })
    opener.focus()
    fireEvent.click(opener)
    const method = screen.getByRole('dialog', { name: 'How This Is Counted' })
    expect(method.contains(document.activeElement)).toBe(true)
    expect(method.textContent).toContain('No recoverable money or units are forecast from these outcomes.')
    fireEvent.keyDown(method, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(opener))
  })

  it("sends each selected report's canonical Ask Mortar AI question", () => {
    const asked: string[] = []
    const listen = (event: Event) => asked.push((event as CustomEvent<{ question: string }>).detail.question)
    window.addEventListener('mortar:ask', listen)
    renderPage()

    for (let index = 0; index < documentTitles.length; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(documentTitles[index]!) }))
      fireEvent.click(screen.getByRole('button', { name: 'Ask Mortar AI' }))
    }

    window.removeEventListener('mortar:ask', listen)
    expect(asked).toEqual(canonicalQuestions)
  })

  it('keeps reports visible after refresh failure and retries the snapshot', () => {
    currentError = 'The server could not be reached.'
    renderPage()
    expect(screen.getByRole('alert').textContent).toMatch(/showing the last loaded data/i)
    expect(screen.getByRole('button', { name: /Lost Bookings/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(refreshCalls).toBe(1)
  })

  it('shows an empty state and retry after the first snapshot load fails', () => {
    current = null
    currentError = 'The server could not be reached.'

    renderPage()
    expect(screen.getByText('Could Not Load Your Bookings')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(refreshCalls).toBe(1)
  })

  describe('Send Weekly Summary', () => {
    beforeEach(() => {
      vi.clearAllMocks()
    })

    it('stays hidden when the server has no team channel', async () => {
      current = snapshot(DEMO)
      api.fetchHealth.mockResolvedValueOnce({ ok: true, channelSummary: false })
      renderPage('manager')
      await waitFor(() => expect(api.fetchHealth).toHaveBeenCalled())
      expect(screen.queryByRole('button', { name: 'Send Weekly Summary' })).toBeNull()
    })

    it('sends to the channel and confirms when the server reports sent', async () => {
      current = snapshot(DEMO)
      api.fetchHealth.mockResolvedValueOnce({ ok: true, channelSummary: true })
      api.sendWeeklySummary.mockResolvedValueOnce({ sent: true })
      renderPage('manager')
      fireEvent.click(await screen.findByRole('button', { name: 'Send Weekly Summary' }))
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith('Weekly summary sent to the team channel.', {
          href: '/forecast'
        })
      )
      expect(api.sendWeeklySummary).toHaveBeenCalledOnce()
    })

    it("shows the server's error when the channel refuses", async () => {
      current = snapshot(DEMO)
      api.fetchHealth.mockResolvedValueOnce({ ok: true, channelSummary: true })
      api.sendWeeklySummary.mockResolvedValueOnce({
        sent: false,
        error: 'The team channel did not accept the message.'
      })
      renderPage('manager')
      fireEvent.click(await screen.findByRole('button', { name: 'Send Weekly Summary' }))
      await waitFor(() => expect(notify.error).toHaveBeenCalledWith('The team channel did not accept the message.'))
      expect(notify.success).not.toHaveBeenCalledWith('Weekly summary sent to the team channel.', {
        href: '/forecast'
      })
    })
  })
})
