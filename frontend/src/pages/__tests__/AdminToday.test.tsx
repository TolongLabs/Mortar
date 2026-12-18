/** #638: the desk personas' Today. Made-up data only. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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

/** Six stalled cases with the bank deciding on each: the step is "Call The Banker", most days without an update first. */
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
      applications: [{ id: `APP-${i}`, bank: 'Crestline Bank', status: 'submitted' }]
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
    // Inside the Overview shell the strip is the first card after the hero and the figures, before Next Up and every row.
    const cards = [...document.querySelectorAll('section > header h2')].map((title) => title.textContent)
    expect(cards).toEqual(['Do This Now', 'Who Holds Each Booking', 'Next Up', 'Suggested'])
    const nextUp = screen.getByRole('heading', { name: 'Next Up' })
    expect(strip().compareDocumentPosition(nextUp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    for (const row of screen.getAllByTestId(/^today-row-/))
      expect(strip().compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(strip().textContent).toContain('SAMPLE BUYER ONE')
    expect(strip().textContent).toContain('A-01-01')
    expect(strip().textContent).toContain('1 of 6')
    // Its sentence is the case's own next step in plain words.
    expect(within(strip()).getByText('Call The Banker')).toBeTruthy()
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

  it('AC3: the next four cases are ranked rows with a days-stalled pill, and View All opens the rest', () => {
    renderToday()
    const rows = screen.getAllByTestId(/^today-row-/)
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'today-row-BK-0002',
      'today-row-BK-0003',
      'today-row-BK-0004',
      'today-row-BK-0005'
    ])
    // Each row shows its place in the whole queue.
    expect(rows.map((row) => row.querySelector('[aria-hidden="true"]')?.textContent)).toEqual(['2', '3', '4', '5'])
    expect(rows[0].textContent).toContain('SAMPLE BUYER TWO')
    expect(rows[0].textContent).toMatch(/25 days/i)
    expect(rows[3].textContent).toMatch(/12 days/i)
    expect(screen.queryByTestId('today-row-BK-0006')).toBeNull()
    // The Overview never scrolls, so the rest are one click away rather than folded on the page.
    fireEvent.click(screen.getByRole('link', { name: /View All 6/ }))
    expect(screen.getByTestId('chase-card-BK-0006')).toBeTruthy()
  })

  it('names the count and the value waiting', () => {
    renderToday()
    expect(screen.getByText(/cases are stalling/)).toBeTruthy()
    expect(document.body.textContent).toMatch(/6\s*cases are stalling/)
    // Six bookings at the fixture's RM 550,000 each.
    expect(document.body.textContent).toMatch(/RM 3\.3m is waiting on them/)
  })

  it('Not Now moves the strip to the next case for this visit only and writes nothing', () => {
    renderToday()
    const before = JSON.stringify({ ...window.localStorage })
    fireEvent.click(within(strip()).getByRole('button', { name: 'Not Now' }))
    expect(strip().textContent).toContain('SAMPLE BUYER TWO')
    expect(strip().textContent).toContain('2 of 6')
    // The skipped case drops into the rows; nothing is saved anywhere.
    expect(screen.getByTestId('today-row-BK-0001')).toBeTruthy()
    expect(JSON.stringify({ ...window.localStorage })).toBe(before)
    for (const write of [mocks.postTask, mocks.updateTask, mocks.postEvent, mocks.postApplication])
      expect(write).not.toHaveBeenCalled()
    // A fresh visit starts at the top again.
    cleanup()
    renderToday()
    expect(strip().textContent).toContain('SAMPLE BUYER ONE')
  })

  it('keeps the same case on Do This Now when a refresh reorders the queue', () => {
    const view = renderToday()
    fireEvent.click(within(strip()).getByRole('button', { name: 'Not Now' }))
    expect(strip().textContent).toContain('SAMPLE BUYER TWO')
    // A refresh moves case two behind case five; the card stays on the case the person chose.
    CASES = CASES.map((c) =>
      c.bookingId === 'BK-0002' ? { ...c, daysSinceEvidence: 10, stallReasons: ['No Update For 10 Days'] } : c
    )
    view.rerender(page())
    expect(strip().textContent).toContain('SAMPLE BUYER TWO')
    expect(strip().textContent).toContain('5 of 6')
  })

  it('shows no Not Now when only one case is stalling', () => {
    data(1)
    renderToday()
    expect(screen.getByRole('link', { name: 'Open The Case' })).toBeTruthy()
    expect(within(strip()).queryByRole('button', { name: 'Not Now' })).toBeNull()
    expect(screen.queryAllByTestId(/^today-row-/)).toHaveLength(0)
    expect(screen.getByText('No other case is stalling.')).toBeTruthy()
  })

  it('says "Nothing is stalling" when no case is stalling', () => {
    CASES = CASES.map((c) => ({ ...c, stallReasons: [] }))
    renderToday()
    expect(within(strip()).getByText('Nothing Is Stalling')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Open The Case' })).toBeNull()
    // The hero keeps the Overview's own empty action as its one coral button.
    const coral = [...document.querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
    expect(coral.map((el) => el.textContent)).toEqual(['Open Bookings'])
  })

  it('keeps the whole queue one click away', () => {
    renderToday()
    fireEvent.click(screen.getByRole('link', { name: /View All 6/ }))
    expect(screen.getByRole('heading', { name: 'All Actions' })).toBeTruthy()
  })

  it('the strip sentence stays the next step of the case: a document owed reads as asking for it', () => {
    CASES[0] = {
      ...CASES[0],
      applications: [{ id: 'APP-0', bank: 'Crestline Bank', status: 'documents_pending' }],
      outstandingDocuments: ['payslip']
    }
    renderToday()
    expect(within(strip()).getByText('Ask For Payslip')).toBeTruthy()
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
      expect(within(strip()).getByText('Compare Nearby Projects')).toBeTruthy()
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
      expect(within(strip()).queryByText('Compare Nearby Projects')).toBeNull()
      expect(screen.queryByRole('link', { name: 'Learned By Mortar' })).toBeNull()
    })
  })
})
