/** #638: the desk personas' Today. Made-up data only. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseSummary, Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { booking, snapshot, stalledCase } from './mockSnapshot'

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
    const first = document.querySelector('main, body')!
    expect(strip()).toBeTruthy()
    // It is the first region on the page, and the page opens with the queue, not with figures.
    expect(first.querySelector('[aria-label="Do This Now"]')).toBe(strip())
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
    fireEvent.click(within(strip()).getByRole('link', { name: 'Open The Case' }))
    expect(screen.getByTestId('where').textContent).toBe('/bookings/BK-0001')
  })

  it('AC3: the next four cases are ranked rows with a days-stalled pill, the rest fold', () => {
    renderToday()
    const rows = screen.getAllByTestId(/^today-row-/)
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'today-row-BK-0002',
      'today-row-BK-0003',
      'today-row-BK-0004',
      'today-row-BK-0005'
    ])
    expect(rows[0].textContent).toContain('SAMPLE BUYER TWO')
    expect(rows[0].textContent).toMatch(/25 days/i)
    expect(rows[3].textContent).toMatch(/12 days/i)
    expect(screen.queryByTestId('today-row-BK-0006')).toBeNull()
    const fold = screen.getByRole('button', { name: '1 More Stalling Case' })
    expect(fold.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(fold)
    expect(screen.getByTestId('today-row-BK-0006')).toBeTruthy()
  })

  it('names the count and the value waiting', () => {
    renderToday()
    expect(screen.getByText(/cases are stalling/)).toBeTruthy()
    expect(document.body.textContent).toMatch(/6\s*cases are stalling/)
    expect(document.body.textContent).toMatch(/RM [\d.,]+[mk]? is waiting on them/i)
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

  it('shows no Not Now when only one case is stalling', () => {
    data(1)
    renderToday()
    expect(within(strip()).getByRole('link', { name: 'Open The Case' })).toBeTruthy()
    expect(within(strip()).queryByRole('button', { name: 'Not Now' })).toBeNull()
    expect(screen.queryAllByTestId(/^today-row-/)).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /More Stalling/ })).toBeNull()
  })

  it('says "Nothing is stalling" when no case is stalling', () => {
    CASES = CASES.map((c) => ({ ...c, stallReasons: [] }))
    renderToday()
    expect(screen.getByText('Nothing is stalling.')).toBeTruthy()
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
      applications: [{ id: 'APP-0', bank: 'Crestline Bank', status: 'documents_pending' }],
      outstandingDocuments: ['payslip']
    }
    renderToday()
    expect(within(strip()).getByText('Ask For Payslip')).toBeTruthy()
  })
})
