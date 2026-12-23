/** #638: the desk personas' Today. Made-up data only. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseSummary, Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { booking, nextAction, snapshot, stalledCase } from './mockSnapshot'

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
  fetchTellContext: vi.fn(async () => ({ offers: {}, bankers: {} })),
  fetchSay: vi.fn(() => new Promise(() => {})),
  postEvent: vi.fn(),
  postApplication: vi.fn()
}))

let SNAP: Snapshot
let CASES: CaseSummary[]

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: mocks.refresh }),
  useCases: () => CASES
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  postTask: mocks.postTask,
  updateTask: mocks.updateTask,
  fetchNextAction: mocks.fetchNextAction,
  fetchTellContext: mocks.fetchTellContext,
  fetchSay: mocks.fetchSay,
  postEvent: mocks.postEvent,
  postApplication: mocks.postApplication
}))
const kept = vi.hoisted(() => ({ step: null as string | null }))
vi.mock('@/lib/whatWorks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/whatWorks')>()),
  keptStep: () => kept.step
}))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}))

import { ChasePage } from '@/pages/ChasePage'

const NAMES = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX']
const DAYS = [30, 25, 20, 15, 12, 9]

/** Six stalled cases with the bank deciding on each: a silent bank for as many working days, most days first. */
function data(count = 6) {
  const ids = NAMES.slice(0, count).map((_, i) => `BK-000${i + 1}`)
  SNAP = snapshot({
    bookings: ids.map((id, i) =>
      booking(id, {
        unit: `A-0${i + 1}-01`,
        buyer: { ...booking(id).buyer, name: `SAMPLE BUYER ${NAMES[i]}`, ic: '000000-00-XXXX' }
      })
    ),
    nextActions: []
  })
  CASES = ids.map((id, i) =>
    stalledCase(id, {
      daysSinceEvidence: DAYS[i],
      stallReasons: [`No Update For ${DAYS[i]} Days`],
      applications: [{ id: `APP-${i}`, bank: 'Crestline Bank', status: 'submitted', pendingWorkDays: DAYS[i] }]
    })
  )
}

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>
}
function renderToday(profile = 'sales-nurul-aina', path = '/chase') {
  window.localStorage.setItem('mortar.profile', profile)
  return render(page(path))
}
function page(path = '/chase') {
  return (
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <PersonaProvider>
          <Where />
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

/** The server keeps the snooze task; the refreshed snapshot carries it, due on the chosen day. */
function keepSnoozeTask() {
  mocks.postTask.mockImplementationOnce(async (payload: Snapshot['tasks'][number]) => {
    SNAP = {
      ...SNAP,
      tasks: [{ ...payload, id: 'TASK-SNOOZE', status: 'open' }]
    }
    return payload
  })
}

describe('the desk personas’ Today (#638)', () => {
  beforeEach(() => {
    cleanup()
    window.localStorage.clear()
    vi.clearAllMocks()
    kept.step = null
    data()
  })

  it.each(['sales-nurul-aina', 'loan-tan-mei-ling', 'legal-admin'])(
    'AC1: %s sees no forecast figure, chart or Forecast link on Today',
    (profile) => {
      renderToday(profile)
      const text = document.body.textContent ?? ''
      expect(text).not.toMatch(
        /Expected Signings By Week|Signing Outlook|Expected SPAs By Day 30|Expected By Stage|30-Day SPA Rate/
      )
      expect(document.querySelector('a[href^="/forecast"]')).toBeNull()
      expect(document.querySelector('svg.recharts-surface, .recharts-wrapper')).toBeNull()
    }
  )

  it('AC2: the first item is the Do This Now strip for the most urgent stalled case', () => {
    renderToday()
    expect(strip()).toBeTruthy()
    // The strip is the first card after the hero, before Next Up and every row; the desk's own cards follow.
    const cards = [...document.querySelectorAll('section > header h2')].map((title) => title.textContent)
    expect(cards).toEqual(['Do This Now', 'Next Up', 'Gone Quiet', 'New Bookings'])
    const nextUp = screen.getByRole('heading', { name: 'Next Up' })
    expect(strip().compareDocumentPosition(nextUp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    for (const row of screen.getAllByTestId(/^today-row-/))
      expect(strip().compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(strip().textContent).toContain('SAMPLE BUYER ONE')
    expect(strip().textContent).toContain('1 of 6')
    // Its sentence is the rules' action for the case, with the why chip that puts it first.
    expect(
      within(strip()).getByText(
        "Call Crestline Bank: no answer for 30 working days on SAMPLE BUYER ONE's loan. Ask for a decision date."
      )
    ).toBeTruthy()
    expect(within(strip()).getByText('Why first: Bank is silent')).toBeTruthy()
    expect(
      within(strip()).getByText(
        "Hi, we are still waiting on SAMPLE BUYER ONE's loan. Could you give us a decision date?"
      )
    ).toBeTruthy()
  })

  it('AC2: one coral button on the page, "Open The Case", which opens that case', () => {
    renderToday()
    const coral = [...document.querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
    expect(coral).toHaveLength(1)
    expect(coral[0].textContent).toBe('Open The Case')
    // The hero carries it, for the case Do This Now shows.
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Overview' })).getByRole('link', { name: 'Open The Case' })
    )
    expect(screen.getByTestId('where').textContent).toBe('/bookings/BK-0001')
  })

  it('AC3: the next cases are ranked rows with a why chip, and View All opens the whole list', () => {
    renderToday()
    const rows = screen.getAllByTestId(/^today-row-/)
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'today-row-BK-0002',
      'today-row-BK-0003',
      'today-row-BK-0004',
      'today-row-BK-0005',
      'today-row-BK-0006'
    ])
    // Each row shows its place in the whole queue.
    expect(rows.map((row) => row.querySelector('[aria-hidden="true"]')?.textContent)).toEqual(['2', '3', '4', '5', '6'])
    expect(rows[0].textContent).toContain('SAMPLE BUYER TWO')
    expect(rows[0].textContent).toContain('no answer for 25 working days')
    expect(within(rows[0]).getByText('Bank is silent')).toBeTruthy()
    expect(rows[3].textContent).toContain('no answer for 12 working days')
    expect(within(rows[3]).getByText('Bank is silent')).toBeTruthy()
    // The case in Do This Now is not repeated. Rows that do not fit are one click away.
    expect(screen.queryByTestId('today-row-BK-0001')).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'View All' }))
    expect(screen.getByTestId('chase-card-BK-0006')).toBeTruthy()
  })

  it('counts every stalled booking under "stalled", as Bookings does, beside the value of the same ones (#838)', () => {
    // One of the six waits on Sales Admin, so five need a move from Loan Admin. All six are stalled.
    CASES = CASES.map((c, i) => (i === 5 ? { ...c, buyerWithdrew: true } : c))
    renderToday('loan-tan-mei-ling')
    expect(strip().textContent).toContain('1 of 5')
    const hero = screen.getByRole('region', { name: 'Overview' })
    expect(within(hero).getByText('stalled').parentElement!.textContent).toContain('6')
  })

  it('gives each desk its own cards, with Do This Now and Next Up first on all of them (#838)', () => {
    const cards = (profile: string) => {
      const view = renderToday(profile)
      const titles = [...document.querySelectorAll('section > header h2')].map((title) => title.textContent)
      view.unmount()
      return titles
    }
    expect(cards('loan-tan-mei-ling')).toEqual([
      'Do This Now',
      'Next Up',
      'With The Banks',
      'Papers',
      'Financing To Review'
    ])
    expect(cards('legal-admin')).toEqual(['Do This Now', 'Next Up', 'Signings', 'Law Firms'])
  })

  it('counts the cases to act on in the hero, not the stalled ones the desk can do nothing about (#838)', () => {
    // Waiting on the solicitor: stalled, but the rules give the legal desk no move.
    const waits = {
      stage: 'lo_issued' as const,
      daysSinceLoIssued: 60,
      daysSinceSpaSet: 55,
      stallReasons: ['SPA Appointment Missed 51 Days Ago']
    }
    CASES = [
      stalledCase('BK-0001', waits),
      stalledCase('BK-0002', { ...waits, daysSinceSpaSet: null, stallReasons: ['SPA Not Scheduled For 12 Days'] })
    ]
    renderToday('legal-admin')
    expect(strip().textContent).toContain('1 of 1')
    expect(document.body.textContent).toMatch(/1\s*case to act on today\./)
  })

  it('names the count and the value waiting', () => {
    renderToday()
    expect(screen.getByText(/cases to act on today/)).toBeTruthy()
    expect(document.body.textContent).toMatch(/6\s*cases to act on today\./)
    // Six bookings at the fixture's RM 550,000 each.
    expect(document.body.textContent).toMatch(/RM 3\.3m is waiting on them/)
  })

  it('Snooze opens a panel, writes nothing until confirmed, then the case leaves the strip', async () => {
    keepSnoozeTask()
    renderToday()
    const before = JSON.stringify({ ...window.localStorage })
    fireEvent.click(within(strip()).getByRole('button', { name: 'Snooze' }))
    const panel = screen.getByRole('region', { name: 'Snooze SAMPLE BUYER ONE' })
    expect(panel).toBeTruthy()
    // Opening the panel saves nothing anywhere.
    for (const write of [mocks.postTask, mocks.updateTask, mocks.postEvent, mocks.postApplication])
      expect(write).not.toHaveBeenCalled()
    expect(JSON.stringify({ ...window.localStorage })).toBe(before)
    // Confirming it raises the snooze task, due tomorrow, for the move Today showed.
    fireEvent.click(within(panel).getByRole('button', { name: /^Snooze Until/ }))
    await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(1))
    expect(mocks.postTask).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: 'BK-0001',
        title: 'Snoozed: Tried, no answer',
        dueOn: '2026-09-19',
        action: 'chase_banker'
      })
    )
    expect(JSON.stringify({ ...window.localStorage })).toBe(before)
    // The refreshed queue leaves the snoozed case out: the next ranked case leads.
    cleanup()
    renderToday()
    expect(strip().textContent).toContain('SAMPLE BUYER TWO')
    expect(strip().textContent).toContain('1 of 5')
    expect(screen.queryByTestId('today-row-BK-0001')).toBeNull()
  })

  it('a snoozed case stays out when a refresh reorders the rest of the queue', async () => {
    keepSnoozeTask()
    const view = renderToday()
    fireEvent.click(within(strip()).getByRole('button', { name: 'Snooze' }))
    fireEvent.click(
      within(screen.getByRole('region', { name: /^Snooze/ })).getByRole('button', { name: /^Snooze Until/ })
    )
    await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(1))
    // A refresh moves case two behind the rest; the snoozed case stays out and the next ranked case leads.
    CASES = CASES.map((c) =>
      c.bookingId === 'BK-0002'
        ? {
            ...c,
            daysSinceEvidence: 10,
            stallReasons: ['No Update For 10 Days'],
            applications: [{ id: 'APP-1', bank: 'Crestline Bank', status: 'submitted', pendingWorkDays: 10 }]
          }
        : c
    )
    view.rerender(page())
    expect(strip().textContent).toContain('SAMPLE BUYER THREE')
    expect(strip().textContent).toContain('1 of 5')
    expect(screen.queryByTestId('today-row-BK-0001')).toBeNull()
  })

  it('shows Snooze and no other row when only one case is to act on', () => {
    data(1)
    renderToday()
    expect(screen.getByRole('link', { name: 'Open The Case' })).toBeTruthy()
    expect(screen.getByText(/1 case to act on today\./)).toBeTruthy()
    expect(within(strip()).getByRole('button', { name: 'Snooze' })).toBeTruthy()
    expect(within(strip()).queryByRole('button', { name: 'Not Now' })).toBeNull()
    expect(screen.queryAllByTestId(/^today-row-/)).toHaveLength(0)
    expect(screen.getByText('No other case to act on.')).toBeTruthy()
  })

  it('says "Nothing To Act On Today" when no case is to act on', () => {
    CASES = CASES.map((c) => ({ ...c, stallReasons: [] }))
    renderToday()
    expect(within(strip()).getByText('Nothing To Act On Today')).toBeTruthy()
    expect(within(strip()).queryByRole('button', { name: 'Snooze' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Open The Case' })).toBeNull()
    // The hero keeps the Overview's own empty action as its one coral button.
    const coral = [...document.querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
    expect(coral.map((el) => el.textContent)).toEqual(['Open Bookings'])
  })

  it('keeps the whole queue one click away', () => {
    renderToday()
    fireEvent.click(screen.getByRole('link', { name: 'View All' }))
    expect(screen.getByRole('heading', { name: 'All Actions' })).toBeTruthy()
  })

  it('the strip sentence is the rules action for the case: a document owed reads as asking for it', () => {
    CASES[0] = {
      ...CASES[0],
      applications: [{ id: 'APP-0', bank: 'Crestline Bank', status: 'documents_pending' }],
      outstandingDocuments: ['payslip']
    }
    renderToday()
    expect(
      within(strip()).getByText('WhatsApp SAMPLE BUYER ONE: the Payslip is missing. Ask them to send it today.')
    ).toBeTruthy()
    expect(within(strip()).getByText('Why first: Papers missing')).toBeTruthy()
  })

  describe('the Mortar AI block under the strip', () => {
    const message = {
      id: 'MSG-1',
      bookingId: 'BK-0002',
      senderRole: 'buyer' as const,
      senderName: 'SAMPLE BUYER TWO',
      language: 'en' as const,
      sentAt: '2026-09-17T10:00:00+08:00',
      body: 'I emailed my payslip this morning.',
      origin: 'live' as const
    }
    const reading = {
      id: 'EV-1',
      bookingId: 'BK-0002',
      applicationId: null,
      track: 'sales' as const,
      kind: 'documents_received' as const,
      occurredAt: '2026-09-17T10:05:00+08:00',
      recordedAt: '2026-09-17T10:05:00+08:00',
      reportedBy: 'Jev',
      verifiedBy: null,
      status: 'provisional' as const,
      source: 'jev' as const,
      messageId: 'MSG-1',
      document: 'payslip' as const,
      note: null
    }
    const extraction = {
      messageId: 'MSG-1',
      event: { value: 'documents_received' as const, probabilities: { documents_received: 0.98 }, confidence: 0.98 },
      document: { value: 'payslip' as const, probabilities: { payslip: 0.97 }, confidence: 0.9 },
      owner: { value: 'loan_admin' as const, probabilities: { loan_admin: 0.9 }, confidence: 0.88 },
      withdrawalRisk: 0.04,
      needsAction: 0.3,
      meta: { source: 'cache' as const, stale: false, latencyMs: null }
    }

    it('is absent when nothing waits for a person', () => {
      renderToday()
      expect(screen.getByText('Nothing needs a decision today.')).toBeTruthy()
      expect(screen.queryByRole('link', { name: 'Review Reading' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull()
    })

    it('shows a waiting reading under the strip with Review Reading and Dismiss', () => {
      SNAP = { ...SNAP, messages: [message], extractions: [extraction], events: [reading] }
      renderToday()
      const review = screen.getByRole('link', { name: 'Review Reading' })
      expect(review.getAttribute('href')).toBe('/bookings/BK-0002?view=messages')
      expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy()
      // It sits under the strip, not above it.
      expect(strip().compareDocumentPosition(review) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      // Still one coral button: the strip's.
      const coral = [...document.querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
      expect(coral).toHaveLength(1)
    })

    it('shows a waiting suggestion with Confirm, and saves the task only on that click', async () => {
      mocks.postTask.mockResolvedValue({})
      mocks.refresh.mockResolvedValue(undefined)
      SNAP = { ...SNAP, nextActions: [nextAction('BK-0001', 'request_document', 'sales')] }
      renderToday()
      expect(screen.getByText('Mortar AI Suggests')).toBeTruthy()
      expect(mocks.postTask).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
      await vi.waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(1))
      expect(mocks.postTask).toHaveBeenCalledWith(expect.objectContaining({ bookingId: 'BK-0001', origin: 'jev' }))
    })
  })

  describe('a step What Works kept', () => {
    it('shows the Learned By Mortar link on the strip', () => {
      kept.step = 'compare_nearby'
      CASES[0] = {
        ...CASES[0],
        buyerConcern: true,
        buyerConcernNote: 'Compared with another project',
        applications: []
      }
      renderToday()
      expect(
        within(strip()).getByText(
          'Call SAMPLE BUYER ONE: a concern is waiting for an answer. Ask what worries them and what would help.'
        )
      ).toBeTruthy()
      expect(within(strip()).getByText('Why first: Buyer is doubting')).toBeTruthy()
      const link = within(strip()).getByRole('link', { name: 'Learned By Mortar' })
      expect(link.getAttribute('href')).toBe('/what-works')
    })

    it('shows no Learned By Mortar link when nothing was kept', () => {
      CASES[0] = {
        ...CASES[0],
        buyerConcern: true,
        buyerConcernNote: 'Compared with another project',
        applications: []
      }
      renderToday()
      expect(
        within(strip()).getByText(
          'Call SAMPLE BUYER ONE: a concern is waiting for an answer. Ask what worries them and what would help.'
        )
      ).toBeTruthy()
      expect(within(strip()).queryByText(/Compare Nearby/)).toBeNull()
      expect(screen.queryByRole('link', { name: 'Learned By Mortar' })).toBeNull()
    })
  })
})
