/**
 * T7: the booking page shows each profile only what could change or block a decision (AC4), links and
 * folds work from the keyboard (AC5), the guided tour still lands on visible controls (AC6), and the page
 * is much quieter than before (AC7, in jsdom; the running-app measure is the official one).
 */
import { describe, expect, it, vi } from 'vitest'
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { summarizeCases, type BuyerSignals, type CaseEvent, type Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { fetchSignals } from '@/lib/api'
import { TOUR_STEPS } from '@/tour/tourSteps'
import {
  BOOKING_ID,
  PROFILES,
  approvedEvents,
  calmEvents,
  mixedEvents,
  readingEvent,
  rejectedEvents,
  reachable,
  scenarioSnapshot,
  signalsWith,
  visibleWords,
  type ProfileKey
} from './pageScenario'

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

async function open(profile: ProfileKey, events: CaseEvent[], search = '', signals: BuyerSignals = signalsWith(0)) {
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', PROFILES[profile])
  vi.mocked(fetchSignals).mockClear()
  state.snapshot = scenarioSnapshot(events) satisfies Snapshot
  state.signals = signals
  const view = render(
    <MemoryRouter initialEntries={[`/bookings/${BOOKING_ID}${search}`]}>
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
  // The buyer signals load after the page: wait for the read and let its result land before anything is judged.
  await waitFor(() => expect(fetchSignals).toHaveBeenCalled())
  await act(async () => {
    await Promise.resolve()
  })
  return view
}

/** A fold toggle: the button whose name starts with `name` (a count may follow it). */
const fold = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
const FOLDS = ['Booking Journey', 'Timeline', 'Assigned Team', 'Loan Readiness', 'Case Facts']
const card = (title: string) => {
  const heading = screen.getByText(title, { selector: 'h1, h2, h3, h4, [role="heading"], legend, header *' })
  const section = heading.closest('section, article, [role="region"]')
  if (!section) throw new Error(`no card around ${title}`)
  return section as HTMLElement
}
const label = (text: string) => screen.queryAllByText(text).filter((el) => reachable(el))

describe('Sales Admin and Loan Admin see what they must chase', () => {
  it.each(['sales', 'loan'] as const)(
    '%s: needed and to-send papers are visible, on-file ones are folded',
    async (who) => {
      await open(who, mixedEvents())
      const papers = within(card('Usual Papers'))
      for (const name of ['Bank Statement', 'EPF Statement', 'Employment Letter', 'Tax Form', 'Payslip']) {
        expect(
          papers.getAllByText(name).some((el) => reachable(el)),
          name
        ).toBe(true)
      }
      expect(label('IC Copy')).toEqual([])
      const onFile = within(card('Usual Papers')).getByRole('button', { name: /^On File/ })
      expect(onFile.getAttribute('aria-expanded')).toBe('false')
      expect(onFile.textContent).toMatch(/1/)
      fireEvent.click(onFile)
      expect(label('IC Copy').length).toBeGreaterThan(0)
    }
  )

  it.each(['sales', 'loan'] as const)(
    '%s: one primary Ask For All Missing, Add Task once, banks line, folds closed',
    async (who) => {
      await open(who, mixedEvents())
      expect(screen.getAllByRole('button', { name: 'Ask For All Missing' })).toHaveLength(1)
      expect(screen.getAllByRole('button', { name: 'Add Task' })).toHaveLength(1)
      expect(within(card('Next Step')).getAllByRole('button', { name: 'Add Task' })).toHaveLength(1)
      expect(screen.queryByRole('button', { name: 'Request Follow-Up' })).toBeNull()
      expect(screen.getByText(/Still Deciding: Apex Bank, Bumi Bank/)).toBeTruthy()
      for (const name of FOLDS) expect(fold(name).getAttribute('aria-expanded'), name).toBe('false')
      for (const keep of ['Pass To', 'Close Case', 'Add Update']) {
        expect(screen.getByRole('button', { name: new RegExp(keep) }), keep).toBeTruthy()
      }
    }
  )

  it.each(['sales', 'loan'] as const)('%s: with nothing to ask, the primary button is Add Task', async (who) => {
    await open(who, calmEvents())
    expect(screen.queryByRole('button', { name: 'Ask For All Missing' })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Add Task' })).toHaveLength(1)
    expect(within(card('Next Step')).getAllByRole('button', { name: 'Add Task' })).toHaveLength(1)
  })
})

describe('Manager and Legal Admin see papers as one folded line', () => {
  it('manager: Papers fold with the counts, Request Follow-Up primary, no Ask For All Missing', async () => {
    await open('manager', mixedEvents())
    const papers = fold('Papers: 4 Needed, 1 To Send, 1 On File')
    expect(papers.getAttribute('aria-expanded')).toBe('false')
    expect(label('Bank Statement')).toEqual([])
    expect(screen.getAllByRole('button', { name: 'Request Follow-Up' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Ask For All Missing' })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Add Task' })).toHaveLength(1)
    expect(within(card('Next Step')).getAllByRole('button', { name: 'Add Task' })).toHaveLength(1)
    expect(screen.getByText(/Still Deciding: Apex Bank, Bumi Bank/)).toBeTruthy()
    fireEvent.click(papers)
    expect(label('Bank Statement').length).toBeGreaterThan(0)
    expect(label('IC Copy').length).toBeGreaterThan(0)
  })

  it('manager: Next Step shows the days since evidence the case summary gives', async () => {
    await open('manager', mixedEvents())
    const snapshot = state.snapshot as Snapshot
    const [summary] = summarizeCases(
      {
        bookings: snapshot.bookings.filter((b) => b.id === BOOKING_ID),
        applications: snapshot.applications.filter((a) => a.bookingId === BOOKING_ID),
        events: snapshot.events.filter((e) => e.bookingId === BOOKING_ID),
        tasks: []
      },
      snapshot.meta.referenceDate
    )
    expect(card('Next Step').textContent).toMatch(new RegExp(`\\b${summary!.daysSinceEvidence}\\b`))
  })

  it('legal: Papers fold, Add Task is the only primary, no chase buttons', async () => {
    await open('legal', mixedEvents())
    expect(fold('Papers: 4 Needed, 1 To Send, 1 On File').getAttribute('aria-expanded')).toBe('false')
    expect(label('Bank Statement')).toEqual([])
    expect(screen.getAllByRole('button', { name: 'Add Task' })).toHaveLength(1)
    expect(within(card('Next Step')).getAllByRole('button', { name: 'Add Task' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Ask For All Missing' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Request Follow-Up' })).toBeNull()
  })

  it('the Papers fold label drops On File once a bank has approved, and the rows are needed and to send only', async () => {
    await open('manager', approvedEvents())
    const papers = fold('Papers:')
    expect(papers.textContent).not.toMatch(/On File/)
    fireEvent.click(papers)
    expect(label('Bank Statement').length).toBeGreaterThan(0)
    expect(label('Payslip').length).toBeGreaterThan(0)
    expect(label('IC Copy')).toEqual([])
  })
})

describe('doubts, banks and readings', () => {
  it.each(['sales', 'loan', 'manager'] as const)('%s: a doubt is visible, a calm buyer shows nothing', async (who) => {
    await open(who, mixedEvents(), '', signalsWith(1))
    await waitFor(() => expect(label('Some Doubts').length).toBeGreaterThan(0))
  })

  it.each(['sales', 'loan', 'manager', 'legal'] as const)(
    '%s: a committed buyer and prompt replies are not shown',
    async (who) => {
      await open(who, mixedEvents(), '', signalsWith(0))
      expect(label('Committed')).toEqual([])
      expect(label('Prompt Replies')).toEqual([])
      expect(label('Some Doubts')).toEqual([])
    }
  )

  it('legal: a doubt is folded under Buyer Doubts', async () => {
    await open('legal', mixedEvents(), '', signalsWith(2))
    expect(label('Strong Doubts')).toEqual([])
    fireEvent.click(await screen.findByRole('button', { name: /^Buyer Doubts/ }))
    await waitFor(() => expect(label('Strong Doubts').length).toBeGreaterThan(0))
  })

  it.each(['sales', 'loan', 'manager', 'legal'] as const)(
    '%s: a bank that said no and one still deciding show above the folds',
    async (who) => {
      await open(who, rejectedEvents())
      const line = screen.getByText(/Still Deciding: Bumi Bank/)
      expect(reachable(line)).toBe(true)
      expect(line.parentElement?.textContent ?? '').toMatch(/Apex Bank/)
      expect(line.parentElement?.textContent ?? '').toMatch(/Rejected/i)
    }
  )

  it.each(['sales', 'loan', 'manager', 'legal'] as const)(
    '%s: a bank that approved shows above the folds',
    async (who) => {
      await open(who, approvedEvents())
      const text = document.body.textContent ?? ''
      expect(text).toMatch(/Apex Bank/)
      expect(label('Approved').length + label('Apex Bank Approved').length).toBeGreaterThan(0)
    }
  )

  it.each(['sales', 'loan', 'manager', 'legal'] as const)(
    '%s: a reading waiting for review is visible, with its Next Step line',
    async (who) => {
      await open(who, [...mixedEvents(), readingEvent()])
      expect(screen.getByRole('button', { name: 'Review Reading' })).toBeTruthy()
      expect(within(card('Next Step')).getByText(/1 Reading To Review/)).toBeTruthy()
      expect(screen.getByRole('button', { name: /^Confirm/ })).toBeTruthy()
    }
  )
})

describe('links and keyboard (AC5)', () => {
  it('?view=messages opens Timeline only', async () => {
    await open('loan', mixedEvents(), '?view=messages')
    expect(fold('Timeline').getAttribute('aria-expanded')).toBe('true')
    expect(fold('Case Facts').getAttribute('aria-expanded')).toBe('false')
  })

  it('?view=tasks opens Case Facts and the task inside it', async () => {
    await open('loan', mixedEvents(), '?view=tasks')
    expect(fold('Case Facts').getAttribute('aria-expanded')).toBe('true')
    expect(fold('Timeline').getAttribute('aria-expanded')).toBe('false')
    expect(label('Request Latest Three Months Payslips From Buyer').length).toBeGreaterThan(0)
  })

  it('a reading waiting for review starts the Timeline open; Review Reading keeps it open', async () => {
    await open('sales', [...mixedEvents(), readingEvent()])
    expect(fold('Timeline').getAttribute('aria-expanded')).toBe('true')
    expect(label('approval-letter.pdf').length).toBeGreaterThan(0)
  })

  it('Review Reading opens a closed Timeline', async () => {
    await open('sales', [...mixedEvents(), readingEvent()])
    fireEvent.click(fold('Timeline'))
    expect(fold('Timeline').getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Review Reading' }))
    await waitFor(() => expect(fold('Timeline').getAttribute('aria-expanded')).toBe('true'))
  })

  it('without a reading or a link every fold starts closed', async () => {
    await open('sales', mixedEvents())
    for (const name of FOLDS) expect(fold(name).getAttribute('aria-expanded'), name).toBe('false')
  })

  it('every fold toggle names its body with aria-controls', async () => {
    await open('sales', mixedEvents())
    for (const name of FOLDS) {
      const toggle = fold(name)
      expect(
        toggle.tagName === 'BUTTON' || (toggle.getAttribute('role') === 'button' && toggle.tabIndex === 0),
        name
      ).toBe(true)
      const id = toggle.getAttribute('aria-controls')
      expect(id, `${name} needs aria-controls`).toBeTruthy()
    }
  })

  it('closed folds hold nothing a keyboard or screen reader can reach', async () => {
    await open('sales', mixedEvents())
    // Reachable controls inside the page while every fold is closed ...
    const reachableControls = () =>
      [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')].filter(
        (el) => reachable(el) && el.tabIndex >= 0
      )
    const closed = reachableControls()
    for (const name of FOLDS) {
      const body = document.getElementById(fold(name).getAttribute('aria-controls') ?? '')
      if (!body) continue // unmounted while closed
      expect(reachable(body), `${name} body is reachable while closed`).toBe(false)
      for (const el of body.querySelectorAll('a[href], button, input, select, textarea, [tabindex]'))
        expect(closed.includes(el as HTMLElement), `${name} holds a tabbable control`).toBe(false)
    }
    // ... and a button that only lives in the Timeline body is not among them.
    expect(
      screen.queryAllByRole('button', { name: /View History/, hidden: true }).filter((el) => reachable(el))
    ).toEqual([])
    // Opening every fold adds tab stops: the closed state really did hold them back.
    for (const name of FOLDS) fireEvent.click(fold(name))
    expect(reachableControls().length).toBeGreaterThan(closed.length)
    expect(screen.getAllByRole('button', { name: /View History/ }).length).toBeGreaterThan(0)
  })

  it.each(['Enter', ' '] as const)('a fold toggle opens with the %j key', async (key) => {
    await open('sales', mixedEvents())
    const toggle = fold('Assigned Team')
    // @testing-library/user-event is not installed and a new dependency is out of scope, so the key goes in as
    // an event. A native button is turned into a click by the browser, which only works if nothing cancels the
    // key; anything else must open on the key itself.
    const keyDown = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    toggle.dispatchEvent(keyDown)
    if (toggle.tagName === 'BUTTON') {
      expect(keyDown.defaultPrevented, 'the key must reach the button unhindered').toBe(false)
      expect(toggle.getAttribute('type')).toBe('button')
      fireEvent.click(toggle) // what the browser does for Enter on keydown and Space on keyup
    }
    expect(fold('Assigned Team').getAttribute('aria-expanded')).toBe('true')
    const id = fold('Assigned Team').getAttribute('aria-controls')
    expect(reachable(id ? document.getElementById(id) : null)).toBe(true)
  })
})

describe('guided tour targets (AC6)', () => {
  const personas = ['sales-admin', 'loan-admin', 'legal-admin', 'manager'] as const
  const keys: Record<(typeof personas)[number], ProfileKey> = {
    'sales-admin': 'sales',
    'loan-admin': 'loan',
    'legal-admin': 'legal',
    manager: 'manager'
  }
  /** Every element a fold toggle controls. */
  const foldBodies = () =>
    [...document.querySelectorAll('[aria-controls]')].flatMap((toggle) => {
      const body = document.getElementById(toggle.getAttribute('aria-controls') ?? '')
      return body ? [body] : []
    })

  it.each(personas)(
    '%s: with no reading, every case step lands on a reachable control outside the folds, journey and timeline on fold headers',
    async (persona) => {
      await open(keys[persona], mixedEvents())
      const steps = TOUR_STEPS[persona].filter((step) => step.route === '/bookings/:id' && !step.needsReading)
      expect(steps.length).toBeGreaterThan(0)
      for (const step of steps) {
        const target = document.querySelector(step.target)
        expect(target, `${step.label} has no target ${step.target}`).toBeTruthy()
        expect(reachable(target), `${step.label} target is hidden`).toBe(true)
        if (/case-(journey|timeline)/.test(step.target)) {
          expect(target!.hasAttribute('aria-expanded'), `${step.label} sits on a fold header`).toBe(true)
          expect(target!.getAttribute('aria-controls'), `${step.label} header names its body`).toBeTruthy()
          expect(step.caption, `${step.label} caption`).toMatch(/^Open /)
        }
        if (/case-(status|message|copy-message|record-update)/.test(step.target)) {
          expect(
            foldBodies().some((body) => body.contains(target)),
            `${step.label} sits inside a fold`
          ).toBe(false)
        }
      }
    }
  )

  it.each(personas)('%s: case-review-reading stays on its button inside the open Timeline', async (persona) => {
    await open(keys[persona], [...mixedEvents(), readingEvent()])
    const step = TOUR_STEPS[persona].find((item) => item.target.includes('case-review-reading'))
    if (!step) return // the Manager tour has no such step beyond the shared one
    const target = document.querySelector(step.target)
    expect(target).toBeTruthy()
    expect(reachable(target)).toBe(true)
    expect(target!.tagName).toBe('BUTTON')
    expect(fold('Timeline').getAttribute('aria-expanded')).toBe('true')
    const body = document.getElementById(fold('Timeline').getAttribute('aria-controls') ?? '')
    expect(body?.contains(target) ?? false).toBe(true)
  })

  it('Record A Second Bank stays as it was', () => {
    const step = TOUR_STEPS['loan-admin'].find((item) => item.label === 'Record A Second Bank')
    expect(step?.target).toBe('[data-tour="case-record-update"]')
    expect(step?.route).toBe('/bookings/:id')
    expect(step?.caption).toBe(
      'After sending the loan to a second bank, open Record An Update and choose Submitted To A Bank. Enter Bank and Banker, then choose Record Update to log the new application.'
    )
  })

  it.each(personas)('%s: the fold captions name their fold', (persona) => {
    for (const step of TOUR_STEPS[persona]) {
      if (step.target.includes('case-timeline')) expect(step.caption).toMatch(/^Open Timeline/)
      if (step.target.includes('case-journey')) expect(step.caption).toMatch(/^Open Booking Journey/)
    }
  })
})

describe('a quieter page (AC7, jsdom)', () => {
  // Measured on today's page with the same scenario before T7; the page must now hold at most 70 percent.
  const BASELINE: Record<ProfileKey, number> = { sales: 273, loan: 277, manager: 273, legal: 273 }
  it.each(['sales', 'loan', 'manager', 'legal'] as const)('%s: far fewer visible words than before', async (who) => {
    await open(who, mixedEvents())
    const words = visibleWords(document.body)
    expect(words).toBeLessThanOrEqual(Math.floor(BASELINE[who] * 0.7))
  })
})
