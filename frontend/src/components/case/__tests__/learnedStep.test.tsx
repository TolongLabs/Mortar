/**
 * A step What Works kept leads on every screen, and leaves every screen once it is dropped or undone.
 * Each screen is drawn for the same booking.
 */
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DEFAULT_PROJECT_SETTINGS, DEMO_PROFILES, REFERENCE_DATE, STORIES, summarizeCases } from '@mortar/core'
import type { CaseEvent, CaseSummary, ChartUnit, Snapshot } from '@mortar/core'
import { useWaitingOnTask, waitingOnTask } from '@/components/bookings/WaitingOn'
import { NextStepCard } from '@/components/case-v2/NextStepCard'
import { nextStepFor, stepToTask } from '@/components/case/nextStep'
import { NEXT_ACTION_LABELS } from '@/components/chase/chase'
import { coverOfStep } from '@/components/chase/today'
import { UnitCard } from '@/components/sales-chart/UnitCard'
import { unitOverview } from '@/components/sales-chart/unitOverview'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { selectProfile } from '@/lib/session'
import { runSample, undoWhatWorks } from '@/lib/whatWorks'
import { BookingsPage } from '@/pages/BookingsPage'
import { ChasePage } from '@/pages/ChasePage'
import { nextAction, snapshot as mockSnapshot } from '@/pages/__tests__/mockSnapshot'

const data = vi.hoisted(() => ({ snapshot: null as Snapshot | null, cases: [] as CaseSummary[] }))
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: data.snapshot, loading: false, error: null, refresh: vi.fn() }),
  useCases: () => data.cases
}))

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchProjectSettings: vi.fn(async () => ({ settings: DEFAULT_PROJECT_SETTINGS })),
  fetchTellContext: vi.fn(async () => ({ offers: {}, bankers: {} })),
  fetchSay: vi.fn(() => new Promise(() => {}))
}))
Element.prototype.scrollIntoView = vi.fn()
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
)

const story = STORIES.find((entry) => entry.booking.id === 'BK-9004')!
const { booking, applications } = story

// Confirmed three days before today, so the Manager's clock has run out as well.
const event = (over: Partial<CaseEvent>): CaseEvent => ({
  id: 'EV-T-1',
  bookingId: booking.id,
  applicationId: null,
  track: 'sales',
  kind: 'buyer_hesitant',
  occurredAt: '2026-09-14T11:20:00+08:00',
  recordedAt: '2026-09-14T11:20:00+08:00',
  reportedBy: 'Jev',
  verifiedBy: 'Nurul Aina',
  status: 'confirmed',
  source: 'jev',
  messageId: null,
  document: null,
  note: null,
  ...over
})

function caseWith(...added: CaseEvent[]) {
  // The usual papers are on file before the bank got the case (#642), so the bank is the next move.
  const papers: CaseEvent[] = (
    ['payslip', 'epf_statement', 'bank_statement', 'ic_copy', 'employment_letter', 'tax_form'] as const
  ).map((document, i) => ({
    id: `EV-PAPER-${i}`,
    bookingId: booking.id,
    applicationId: null,
    track: 'loan',
    kind: 'documents_received',
    occurredAt: '2026-08-01T10:00:00+08:00',
    recordedAt: '2026-08-01T10:00:00+08:00',
    reportedBy: 'Tan Mei Ling',
    verifiedBy: 'Tan Mei Ling',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document,
    note: null
  }))
  const events = [...story.events, ...papers, ...added]
  const snapshot: Snapshot = mockSnapshot({ bookings: [booking], applications, events })
  const [summary] = summarizeCases({ bookings: [booking], applications, events, tasks: [] }, REFERENCE_DATE)
  return { snapshot, summary: summary! }
}

function CaseCard({ summary }: { summary: ReturnType<typeof caseWith>['summary'] }) {
  const task = useWaitingOnTask(booking, summary, REFERENCE_DATE, async () => {})
  return (
    <NextStepCard booking={booking} summary={summary} applications={applications} task={task} onGuidance={() => {}} />
  )
}

const STEPS = ['Compare Nearby Projects', ...Object.values(NEXT_ACTION_LABELS)]

/** Draws one screen for a profile and reads every step it shows as text, not as a button: there must be one. */
async function stepOn(screenElement: ReactNode, path = '/', profile = 'sales-nurul-aina', open?: () => Promise<void>) {
  window.localStorage.setItem('mortar.profile', profile)
  selectProfile(DEMO_PROFILES.find(({ id }) => id === profile)!)
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <PersonaProvider>{screenElement}</PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
  // Today waits for the offers and bankers before it draws its queue.
  await act(async () => {})
  await open?.()
  const found = STEPS.filter((step) =>
    [...document.body.querySelectorAll('p, span, strong')].some(
      (node) => !node.closest('button') && node.textContent?.toLowerCase().startsWith(step.toLowerCase())
    )
  )
  const learned = screen.queryAllByRole('link', { name: 'Learned By Mortar' }).map((link) => link.getAttribute('href'))
  // The desk Today's strip carries the action sentence in its reason's title, not a step label.
  const strip = screen.queryByRole('region', { name: 'Do This Now' })
  const sentences = strip ? [...strip.querySelectorAll('p[title]')].map((node) => node.getAttribute('title')) : []
  view.unmount()
  return { found, learned, sentences }
}

async function everyScreen() {
  const { snapshot, summary } = caseWith(event({}))
  data.snapshot = { ...snapshot, nextActions: [nextAction(booking.id, 'call_buyer', 'sales_admin')] }
  data.cases = [summary]
  const row = { booking, summary, signals: null, confirmedKinds: new Set<CaseEvent['kind']>(), openTask: null }
  const overview = unitOverview(
    { code: booking.unit, floorLabel: '15', unitLabel: '08', block: 'B', state: 'needs_action' } as ChartUnit,
    row
  )
  return {
    overview: await stepOn(<ChasePage />, '/chase'),
    allActions: await stepOn(<ChasePage />, '/chase?view=all'),
    bookings: await stepOn(<BookingsPage />, '/bookings', undefined, async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Details for / }))
      await screen.findByText('Open Full Case')
    }),
    case: await stepOn(<CaseCard summary={summary} />),
    salesChart: await stepOn(
      <UnitCard overview={overview} row={row} onOpenCase={() => {}} onClose={() => {}} showClose={false} />
    ),
    managerOverview: await stepOn(<ChasePage />, '/chase', 'manager'),
    managerQueue: await stepOn(<ChasePage />, '/chase?view=all', 'manager')
  }
}

/** The rules' action sentence for BK-9004, whose buyer concern is confirmed: the same with or without a kept step. */
const DOUBT_SENTENCE =
  'Call Lim Wei Keat: a concern is waiting for an answer. Ask what worries them and what would help.'

const everywhere = (step: string, learned: string[], sentence: string) => {
  const card = { found: [step], learned, sentences: [] as string[] }
  // A dense list row shows the step alone.
  const listRow = { found: [step], learned: [], sentences: [] as string[] }
  return {
    // The desk's Do This Now strip carries the action sentence and, for a kept step, its Learned By Mortar link.
    overview: { found: [step], learned, sentences: [sentence] },
    allActions: listRow,
    // Bookings shows the case, not a next step (#654): What To Do stays on Today.
    bookings: { found: [], learned: [], sentences: [] as string[] },
    // The case page shows one instruction (#653): no old step label and no learned mark.
    case: { found: [], learned: [], sentences: [] as string[] },
    salesChart: card,
    managerOverview: card,
    managerQueue: listRow
  }
}
const USUAL = everywhere('Call The Buyer', [], DOUBT_SENTENCE)
const LEARNED = everywhere('Compare Nearby Projects', ['/what-works'], DOUBT_SENTENCE)

const step = (...events: CaseEvent[]) => {
  const { summary } = caseWith(...events)
  return nextStepFor(booking, summary, NEXT_ACTION_LABELS).defaultStep
}

describe('a step What Works kept', () => {
  beforeEach(() => {
    window.localStorage.clear()
    undoWhatWorks()
  })

  it('leads on every screen once kept, and on none after a drop or an undo', async () => {
    expect(await everyScreen()).toEqual(USUAL)
    runSample(2, 1)
    expect(await everyScreen()).toEqual(LEARNED)
    runSample(1, 1)
    expect(await everyScreen()).toEqual(USUAL)
    runSample(2, 1)
    undoWhatWorks()
    expect(await everyScreen()).toEqual(USUAL)
  }, 40_000)

  it('leads on Overview even when Mortar AI suggests another step', async () => {
    const overviewStep = async () => {
      const { snapshot, summary } = caseWith(event({}))
      data.snapshot = { ...snapshot, nextActions: [nextAction(booking.id, 'chase_banker', 'loan_admin')] }
      data.cases = [summary]
      return stepOn(<ChasePage />, '/chase')
    }
    // Do This Now shows the case's own action sentence; Mortar AI's step label stays in Suggested until a person confirms it.
    const before = await overviewStep()
    expect(before.sentences).toEqual([DOUBT_SENTENCE])
    expect(before.found).toEqual(['Call The Banker'])
    runSample(2, 1)
    const after = await overviewStep()
    expect(after.sentences).toEqual([DOUBT_SENTENCE])
    expect(after.found).toEqual(['Compare Nearby Projects'])
  })

  it('names the comparison and the buyer in the task it raises', () => {
    runSample(2, 1)
    const { summary } = caseWith(event({}))
    expect(waitingOnTask(booking, summary, REFERENCE_DATE)).toMatchObject({
      action: 'call_buyer',
      title: 'Compare Nearby Projects And Call Lim Wei Keat'
    })
  })

  it('changes no booking the comparison is not offered on', () => {
    runSample(2, 1)
    expect(step(event({ note: 'Reconsidering Finances' })).label).toBe('Call The Buyer')
    expect(step().label).toBe('Call The Banker')
  })

  it('counts an open Call The Buyer task as the same step', () => {
    const { summary } = caseWith(event({}))
    const usual = nextStepFor(booking, summary, NEXT_ACTION_LABELS).defaultStep
    const open = {
      ...stepToTask(usual, booking, REFERENCE_DATE),
      id: 'TSK-T-1',
      status: 'open' as const,
      createdAt: '2026-09-17T09:00:00+08:00',
      completedAt: null
    }
    runSample(2, 1)
    const learned = nextStepFor(booking, summary, NEXT_ACTION_LABELS).defaultStep
    expect(learned).toMatchObject({ action: 'call_buyer', learned: true })
    expect(coverOfStep([open], booking, learned).openTask?.id).toBe('TSK-T-1')
  })

  it('leaves a case passed to another desk with that desk', () => {
    const passed = event({
      id: 'EV-T-2',
      kind: 'passed_to',
      targetDesk: 'loan_admin',
      occurredAt: '2026-09-15T09:00:00+08:00',
      recordedAt: '2026-09-15T09:00:00+08:00'
    })
    const before = step(event({}), passed).ownerRole
    expect(before).toBe('loan_admin')
    runSample(2, 1)
    expect(step(event({}), passed).ownerRole).toBe(before)
  })
})
