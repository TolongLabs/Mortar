import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { STORIES, summarizeCases, type CaseEvent, type Extraction, type Snapshot } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { runSample, undoWhatWorks } from '@/lib/whatWorks'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { nextAction, snapshot as mockSnapshot } from './mockSnapshot'
import { pickFromCaseMenu } from './openCaseMenu'

const data = vi.hoisted(() => ({ snapshot: null as Snapshot | null }))
const postTask = vi.hoisted(() => vi.fn(async () => ({})))
vi.mock('@/lib/data', async () => {
  const { summarizeCases: summarize } = await import('@mortar/core')
  return {
    useSnapshot: () => ({ snapshot: data.snapshot, loading: false, error: null, refresh: vi.fn() }),
    useCases: () => summarize(data.snapshot!, data.snapshot!.meta.referenceDate)
  }
})
vi.mock('@/lib/api', async (importOriginal) => {
  const { DEFAULT_PROJECT_SETTINGS } = await import('@mortar/core')
  return {
    ...(await importOriginal<typeof import('@/lib/api')>()),
    postTask,
    fetchSignals: vi.fn(async () => null),
    fetchPlaybooks: vi.fn(async () => ({ results: [], query: '', meta: { stale: false } })),
    fetchRenovationPackages: vi.fn(async () => []),
    fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
    fetchProjectSettings: vi.fn(async () => ({ settings: DEFAULT_PROJECT_SETTINGS }))
  }
})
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

const PROFILES = ['sales-nurul-aina', 'loan-tan-mei-ling', 'legal-admin', 'manager']
const READING = 'MSG-9004-3'

/** A story booking with every event added to it, and Lim's message read as a concern. */
function caseOf(id: string, ...added: Partial<CaseEvent>[]) {
  const story = STORIES.find((entry) => entry.booking.id === id)!
  const events: CaseEvent[] = added.map((over, index) => ({
    id: `EV-T-${index}`,
    bookingId: id,
    applicationId: null,
    track: 'sales',
    kind: 'buyer_hesitant',
    occurredAt: '2026-09-17T11:20:00+08:00',
    recordedAt: '2026-09-17T11:21:00+08:00',
    reportedBy: 'Jev',
    verifiedBy: null,
    status: 'provisional',
    source: 'jev',
    messageId: READING,
    document: null,
    note: null,
    ...over
  }))
  const reading: Extraction = {
    messageId: READING,
    event: { value: 'buyer_hesitant', probabilities: { buyer_hesitant: 0.9 }, confidence: 0.9 },
    document: { value: 'none', probabilities: { none: 1 }, confidence: 1 },
    owner: { value: 'sales', probabilities: { sales: 1 }, confidence: 1 },
    withdrawalRisk: 0.6,
    needsAction: 0.9,
    meta: { source: 'cache', stale: false, latencyMs: null }
  }
  data.snapshot = mockSnapshot({
    bookings: [story.booking],
    applications: story.applications,
    messages: story.messages,
    events: [...story.events, ...events],
    extractions: [reading],
    nextActions: [nextAction(id, 'call_buyer')]
  })
}

function Elsewhere() {
  const { pathname, search } = useLocation()
  return <p>Opened {pathname + search}</p>
}

async function open(id: string, profile: string) {
  window.localStorage.setItem('mortar.profile', profile)
  render(
    <MemoryRouter initialEntries={[`/bookings/${id}`]}>
      <PersonaProvider>
        <Routes>
          <Route path="/bookings/:id" element={<BookingDetailPage />} />
          <Route path="*" element={<Elsewhere />} />
        </Routes>
      </PersonaProvider>
    </MemoryRouter>
  )
  return screen.findByRole('region', { name: 'Case Next Step' })
}

const buttonsIn = (element: Element) =>
  within(element as HTMLElement)
    .getAllByRole('button')
    .map((button) => button.textContent!.trim())
const header = () => screen.getByRole('heading', { level: 1 }).closest('header')!

async function entriesOf(menu: string) {
  const trigger = screen.getByRole('button', { name: menu })
  fireEvent.keyDown(trigger, { key: 'Enter' })
  const entries = (await screen.findAllByRole('menuitem')).map((item) => item.textContent!.trim())
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  return entries
}

const coral = () =>
  screen.queryAllByRole('button').filter((button) => /(^|\s)bg-v2-accent(\s|$)/.test(button.className))

describe('case page actions', () => {
  beforeEach(() => {
    window.localStorage.clear()
    undoWhatWorks()
  })
  afterEach(() => undoWhatWorks())

  it.each(PROFILES)('keeps every action within reach of %s, with Pass To beside the two menus', async (profile) => {
    caseOf('BK-9004', {})
    const card = await open('BK-9004', profile)

    expect(buttonsIn(header())).toEqual(['Review Reading', 'More', 'Pass To', 'Add Update'])
    expect(buttonsIn(card)).toEqual([
      'Use This Action',
      'What To Do',
      profile === 'manager' ? 'Request Follow-Up' : 'Add Task'
    ])
    expect(await entriesOf('More')).toEqual(['Copy Message', 'Close Case'])
    const intake = profile === 'sales-nurul-aina' || profile === 'manager' ? ['New Booking', 'Import A Sheet'] : []
    expect(await entriesOf('Add Update')).toEqual(['Paste A Message', 'Record An Update', 'Upload Document', ...intake])
  })

  describe.each(PROFILES)('as %s', (profile) => {
    beforeEach(async () => {
      postTask.mockClear()
      caseOf('BK-9004', {})
      await open('BK-9004', profile)
    })

    it.each([
      ['More', 'Copy Message', 'Copy Message'],
      ['More', 'Close Case', 'Close Case · BK-9004'],
      ['Add Update', 'Paste A Message', 'Paste A Message'],
      ['Add Update', 'Record An Update', 'Record An Update']
    ] as const)('%s opens %s', async (menu, entry, dialog) => {
      await pickFromCaseMenu(menu, entry)
      expect(await screen.findByRole('dialog', { name: dialog })).toBeTruthy()
    })

    it('opens Pass To, and gives focus back to it on close', async () => {
      const passTo = screen.getByRole('button', { name: 'Pass To' })
      fireEvent.click(passTo)
      const dialog = await screen.findByRole('dialog', { name: 'Pass To · BK-9004' })
      fireEvent.keyDown(dialog, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(document.activeElement).toBe(passTo)
    })

    it('opens What To Do', async () => {
      fireEvent.click(screen.getByRole('button', { name: 'What To Do' }))
      expect(await screen.findByRole('dialog', { name: 'What To Do' })).toBeTruthy()
    })

    it('opens the reading from Review Reading', async () => {
      expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull()
      fireEvent.click(within(header()).getByRole('button', { name: 'Review Reading' }))
      expect(await screen.findByRole('button', { name: 'Confirm' })).toBeTruthy()
    })

    it.each([profile === 'manager' ? 'Request Follow-Up' : 'Add Task', 'Use This Action'])(
      'saves a task from %s',
      async (name) => {
        fireEvent.click(screen.getByRole('button', { name }))
        await waitFor(() => expect(postTask).toHaveBeenCalledTimes(1))
      }
    )

    it.each([
      ['Upload Document', '/documents/upload'],
      ...(profile === 'sales-nurul-aina' || profile === 'manager'
        ? [
            ['New Booking', '/import?tab=type'],
            ['Import A Sheet', '/import']
          ]
        : [])
    ])('goes from %s to its page', async (entry, path) => {
      await pickFromCaseMenu('Add Update', entry!)
      expect(await screen.findByText(`Opened ${path}`)).toBeTruthy()
    })
  })

  it('names a bank still deciding whose name sits inside another bank’s', async () => {
    caseOf('BK-9004', { status: 'confirmed', verifiedBy: 'Nurul Aina' })
    const first = data.snapshot!.applications[0]!
    data.snapshot!.applications = [
      { ...first, bank: 'North Apex Bank' },
      { ...first, id: 'APP-T-2', bank: 'Apex Bank', submittedAt: '2026-09-16T09:00:00+08:00' }
    ]
    const submitted = data.snapshot!.events.find((event) => event.kind === 'loan_submitted')!
    data.snapshot!.events.push({
      ...submitted,
      id: 'EV-T-SUB',
      applicationId: 'APP-T-2',
      occurredAt: '2026-09-16T09:00:00+08:00',
      recordedAt: '2026-09-16T09:00:00+08:00'
    })
    const card = await open('BK-9004', 'sales-nurul-aina')
    expect(card.textContent).toContain('North Apex Bank Has Not Decided')
    expect(within(card).getByText('Apex Bank Still Deciding')).toBeTruthy()
  })

  it.each(['Copy Message', 'Close Case'])('returns focus to More when %s closes', async (entry) => {
    caseOf('BK-9004', {})
    await open('BK-9004', 'sales-nurul-aina')
    const more = await pickFromCaseMenu('More', entry)
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(more)
  })

  it('puts an uploaded paper that waits for a person first', async () => {
    caseOf('BK-9004', { source: 'document', messageId: null, kind: 'loan_approved', track: 'loan' })
    await open('BK-9004', 'loan-tan-mei-ling')
    expect(buttonsIn(header())[0]).toBe('Review Reading')
  })

  it('makes Confirm the one coral button while a reading is open, and gives it back on close', async () => {
    caseOf('BK-9004', {})
    await open('BK-9004', 'sales-nurul-aina')
    expect(coral().map((button) => button.textContent)).toEqual(['Review Reading'])
    fireEvent.click(coral()[0]!)
    const confirm = await screen.findByRole('button', { name: 'Confirm' })
    expect(coral()).toEqual([confirm])
    fireEvent.click(screen.getByRole('button', { name: 'Review Reading' }))
    expect(coral().map((button) => button.textContent)).toEqual(['Review Reading'])
  })

  it('leaves Add Task quiet while the comparison is on offer and What Works has not kept it', async () => {
    caseOf('BK-9004', { status: 'confirmed', verifiedBy: 'Nurul Aina' })
    const card = await open('BK-9004', 'sales-nurul-aina')
    expect(buttonsIn(header())).toEqual(['More', 'Pass To', 'Add Update'])
    expect(buttonsIn(card).slice(0, 3)).toEqual(['What To Do', 'Compare Nearby Projects', 'Add Task'])
    expect(coral()).toEqual([])
  })

  it('opens the comparison from the coral button while What Works keeps it', async () => {
    caseOf('BK-9004', { status: 'confirmed', verifiedBy: 'Nurul Aina' })
    runSample(2, 1)
    await open('BK-9004', 'sales-nurul-aina')
    expect(buttonsIn(header())[0]).toBe('Compare Nearby Projects')
    fireEvent.click(within(header()).getByRole('button', { name: 'Compare Nearby Projects' }))
    expect(await screen.findByRole('dialog', { name: 'Compare Nearby Projects' })).toBeTruthy()
  })

  it.each(['sales-nurul-aina', 'manager'])(
    'shows %s the bank still deciding and the missing paper behind a buyer concern',
    async (profile) => {
      const application = STORIES.find((entry) => entry.booking.id === 'BK-9004')!.applications[0]!
      caseOf(
        'BK-9004',
        { status: 'confirmed', verifiedBy: 'Nurul Aina' },
        {
          kind: 'documents_requested',
          track: 'loan',
          applicationId: application.id,
          document: 'payslip',
          status: 'confirmed',
          verifiedBy: 'Tan Mei Ling',
          source: 'staff',
          messageId: null
        }
      )
      const summary = summarizeCases(data.snapshot!, data.snapshot!.meta.referenceDate)[0]!
      expect(summary.outstandingDocuments).toEqual(['payslip'])
      const card = await open('BK-9004', profile)
      expect(card.textContent).toContain('Buyer Raised A Concern')
      expect(card.textContent).toContain('Payslip Not Received')
      expect(card.textContent).toContain('Apex Bank')
    }
  )
})
