/** #638: the desk personas' Today. Made-up data only. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseSummary, Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { nextAction as jevNextAction, booking, snapshot, stalledCase } from './mockSnapshot'
import { callName, nextAction, rankQueue } from '@mortar/core'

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

const tell = vi.hoisted(() => ({
  ctx: { offers: {}, bankers: {} } as {
    offers: Record<string, { bank: string; acceptBy: string | null }[]>
    bankers: Record<string, Record<string, string>>
  }
}))

let SNAP: Snapshot
let CASES: CaseSummary[]

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: mocks.refresh }),
  useCases: () => CASES
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  fetchTellContext: vi.fn(async () => tell.ctx),
  fetchSay: vi.fn(() => new Promise(() => {})),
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

/** Six stalled cases with a buyer in doubt on each: the action is a call, ranked by urgency then value (the first case is worth most). */
function data(count = 6) {
  const ids = NAMES.slice(0, count).map((_, i) => `BK-000${i + 1}`)
  SNAP = snapshot({
    bookings: ids.map((id, i) =>
      booking(id, {
        unit: `A-0${i + 1}-01`,
        priceRm: 500000 - i * 10000,
        buyer: { ...booking(id).buyer, name: `SAMPLE BUYER ${NAMES[i]}`, ic: '000000-00-XXXX' }
      })
    ),
    nextActions: []
  })
  CASES = ids.map((id, i) =>
    stalledCase(id, {
      daysSinceEvidence: DAYS[i],
      stallReasons: [`No Update For ${DAYS[i]} Days`],
      buyerConcern: true,
      applications: [{ id: `APP-${i}`, bank: 'Crestline Bank', status: 'submitted' }]
    })
  )
}

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>
}
function renderToday(profile = 'sales-nurul-aina', path = '/chase') {
  window.localStorage.setItem('mortar.profile', profile)
  return render(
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
    tell.ctx = { offers: {}, bankers: {} }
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
    // The page opens with the queue: the strip is the first region, and it comes before Next Up and every row.
    expect(screen.getAllByRole('region')[0]).toBe(strip())
    const nextUp = screen.getByRole('heading', { name: 'Next Up' })
    expect(strip().compareDocumentPosition(nextUp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    for (const row of screen.getAllByTestId(/^today-row-/))
      expect(strip().compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // It is for the top-ranked case: the link opens it, and the sentence is the one core gives for it.
    expect(within(strip()).getByRole('link', { name: 'Open The Case' }).getAttribute('href')).toBe('/bookings/BK-0001')
    expect(strip().textContent).toContain('1 of 6')
    expect(strip().textContent).toContain('Why first: Buyer is doubting')
    expect(
      within(strip()).getByText(`Call ${callName('SAMPLE BUYER ONE')}: a concern is waiting for an answer.`, {
        exact: false
      })
    ).toBeTruthy()
  })

  it('AC2: one coral button on the page, "Open The Case", which opens that case', () => {
    renderToday()
    const coral = [...document.querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
    expect(coral).toHaveLength(1)
    expect(coral[0].textContent).toBe('Open The Case')
    fireEvent.click(within(strip()).getByRole('link', { name: 'Open The Case' }))
    expect(screen.getByTestId('where').textContent).toBe('/bookings/BK-0001')
  })

  it('AC3: the next four cases are ranked rows with a why chip, the rest fold', () => {
    renderToday()
    const rows = screen.getAllByTestId(/^today-row-/)
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'today-row-BK-0002',
      'today-row-BK-0003',
      'today-row-BK-0004',
      'today-row-BK-0005'
    ])
    expect(rows[0].textContent).toContain('A-02-01')
    expect(rows[0].textContent).toContain('Buyer is doubting')
    expect(rows[3].textContent).toContain('A-05-01')
    expect(screen.queryByTestId('today-row-BK-0006')).toBeNull()
    const fold = screen.getByRole('button', { name: '1 More Case' })
    expect(fold.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(fold)
    expect(screen.getByTestId('today-row-BK-0006')).toBeTruthy()
  })

  it('names the count and the value waiting', () => {
    renderToday()
    expect(screen.getByText(/cases to act on today/)).toBeTruthy()
    expect(document.body.textContent).toMatch(/6\s*cases to act on today/)
    expect(document.body.textContent).toMatch(/RM [\d.,]+[mk]? is waiting on them/i)
  })

  it('Snooze opens its panel, Cancel leaves the strip as it was and writes nothing, and a fresh visit starts at the top', () => {
    renderToday()
    const before = JSON.stringify({ ...window.localStorage })
    fireEvent.click(within(strip()).getByRole('button', { name: 'Snooze' }))
    const panel = screen.getByRole('region', { name: 'Snooze SAMPLE BUYER ONE' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('region', { name: 'Snooze SAMPLE BUYER ONE' })).toBeNull()
    expect(strip().textContent).toContain('1 of 6')
    expect(screen.queryByTestId('today-row-BK-0001')).toBeNull()
    expect(JSON.stringify({ ...window.localStorage })).toBe(before)
    for (const write of [mocks.postTask, mocks.updateTask, mocks.postEvent, mocks.postApplication])
      expect(write).not.toHaveBeenCalled()
    // A fresh visit starts at the top again.
    cleanup()
    renderToday()
    expect(strip().textContent).toContain('1 of 6')
  })

  it('shows no Next Up and no fold when only one case is stalling, and Snooze instead of Not Now', () => {
    data(1)
    renderToday()
    expect(within(strip()).getByRole('link', { name: 'Open The Case' })).toBeTruthy()
    expect(within(strip()).getByRole('button', { name: 'Snooze' })).toBeTruthy()
    expect(within(strip()).queryByRole('button', { name: 'Not Now' })).toBeNull()
    expect(screen.queryAllByTestId(/^today-row-/)).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /More Case/ })).toBeNull()
  })

  it('says "Nothing is stalling" when no case is stalling', () => {
    CASES = CASES.map((c) => ({ ...c, stallReasons: [] }))
    renderToday()
    expect(screen.getByText('Nothing to act on today.')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Open The Case' })).toBeNull()
    expect(
      [...document.querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
    ).toHaveLength(0)
  })

  it('keeps the whole queue one click away', () => {
    renderToday()
    fireEvent.click(screen.getByRole('link', { name: 'All Actions' }))
    expect(screen.getByRole('heading', { name: 'All Actions' })).toBeTruthy()
  })

  it('the strip sentence stays the next step of the case: a document owed reads as asking for it', () => {
    CASES[0] = {
      ...CASES[0],
      buyerConcern: false,
      applications: [{ id: 'APP-0', bank: 'Crestline Bank', status: 'documents_pending' }],
      outstandingDocuments: ['payslip']
    }
    // Whatever core says leads the strip: its sentence is on screen word for word.
    const first = [...CASES].map((c) =>
      nextAction(
        c,
        SNAP.bookings.find((b) => b.id === c.bookingId)!,
        SNAP.meta.referenceDate
      )
    )
    renderToday()
    const top = rankQueue(first)[0]
    expect(within(strip()).getByText(top.sentence)).toBeTruthy()
    expect(within(strip()).getByRole('link', { name: 'Open The Case' }).getAttribute('href')).toBe(
      `/bookings/${top.bookingId}`
    )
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
      expect(screen.queryByText('Mortar AI Suggests')).toBeNull()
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
      SNAP = { ...SNAP, nextActions: [jevNextAction('BK-0001', 'request_document', 'sales')] }
      renderToday()
      expect(screen.getByText('Mortar AI Suggests')).toBeTruthy()
      expect(mocks.postTask).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
      await vi.waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(1))
      expect(mocks.postTask).toHaveBeenCalledWith(expect.objectContaining({ bookingId: 'BK-0001', origin: 'jev' }))
    })
  })

  describe('a step What Works kept', () => {
    it('no longer leads on Today: the strip keeps the sentence core gives, with no Learned By Mortar link', () => {
      kept.step = 'compare_nearby'
      CASES[0] = {
        ...CASES[0],
        buyerConcern: true,
        buyerConcernNote: 'Compared with another project',
        applications: []
      }
      renderToday()
      expect(within(strip()).queryByText('Compare Nearby Projects')).toBeNull()
      expect(screen.queryByRole('link', { name: 'Learned By Mortar' })).toBeNull()
      expect(
        within(strip()).getByText(`Call ${callName('SAMPLE BUYER ONE')}: a concern is waiting for an answer.`, {
          exact: false
        })
      ).toBeTruthy()
    })

    it('shows no Learned By Mortar link when nothing was kept either', () => {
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

  it('a loan offer ending within 7 days leads the strip, with the offer as the why', async () => {
    // BK-0003 ranks third on doubt alone; an offer ending in 3 days puts it first.
    tell.ctx = { offers: { 'BK-0003': [{ bank: 'Apex Bank', acceptBy: '2026-09-21' }] }, bankers: {} }
    renderToday()
    await vi.waitFor(() => expect(strip().textContent).toContain('Why first: Loan offer ends in 3 days'))
    expect(within(strip()).getByRole('link', { name: 'Open The Case' }).getAttribute('href')).toBe('/bookings/BK-0003')
    expect(strip().textContent).toContain('Apex Bank')
    expect(strip().textContent).toContain('1 of 6')
  })

  it('keeps the doubt-first order, with no error, when the offers cannot be read', async () => {
    const api = await import('@/lib/api')
    vi.mocked(api.fetchTellContext).mockRejectedValueOnce(new Error('down'))
    renderToday()
    expect(within(strip()).getByRole('link', { name: 'Open The Case' }).getAttribute('href')).toBe('/bookings/BK-0001')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(strip().textContent).not.toMatch(/offer ends/i)
  })
})
