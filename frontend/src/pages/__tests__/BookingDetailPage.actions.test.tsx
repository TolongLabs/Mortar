import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
    fetchFlowView: vi.fn(async () => ({
      card: {
        id: 'waiting_for_banks',
        step: 'banks',
        sentence: 'Nothing to do. The bank is deciding.',
        button: null,
        missing: [],
        askWho: null,
        offerIds: [],
        waitingFor: null
      },
      actions: [],
      progressStep: 'banks',
      didThis: [],
      offers: [],
      banks: [],
      papers: []
    })),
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

/** A confirmed concern from the buyer makes the rule a call; the unread message keeps Review Reading on the page. */
const CONCERN: Partial<CaseEvent> = { status: 'confirmed', verifiedBy: 'Nurul Aina', messageId: null, source: 'manual' }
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
  return screen.findByRole('region', { name: 'Do This Now' })
}

const buttonsIn = (element: Element) =>
  within(element as HTMLElement)
    .getAllByRole('button')
    .map((button) => button.textContent!.trim())
/** One line of Details, such as "Papers5 of 6". */
const detail = (name: string) =>
  within(screen.getByRole('region', { name: 'Details' })).getByRole('button', { name: new RegExp(`^${name}`) })

async function entriesOf(menu: string) {
  const trigger = screen.getByRole('button', { name: menu })
  fireEvent.keyDown(trigger, { key: 'Enter' })
  const entries = (await screen.findAllByRole('menuitem')).map((item) => item.textContent!.trim())
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  return entries
}

const coral = () =>
  [...document.querySelectorAll('button, a')].filter((button) => /(^|\s)bg-v2-accent(\s|$)/.test(button.className))

describe('case page actions', () => {
  beforeEach(() => {
    window.localStorage.clear()
    undoWhatWorks()
  })
  afterEach(() => undoWhatWorks())

  it.each(PROFILES)('keeps every action within reach of %s, in two menus', async (profile) => {
    caseOf('BK-9004', {}, CONCERN)
    const card = await open('BK-9004', profile)

    // A reading waits, so the step is to check it.
    expect(buttonsIn(card)).toEqual(['More', 'Ask Mortar AI Again', 'Confirm', 'Dispute', 'Dismiss'])
    expect(await entriesOf('More')).toEqual([
      'Pass To',
      'Copy Message',
      // Another step is on the card, so the entry names its own.
      expect.stringMatching(profile === 'manager' ? /^Request Follow-Up.+Lim Wei Keat/ : /^Add Task.+Lim Wei Keat/),
      'Close Case'
    ])
    expect(buttonsIn(screen.getByRole('region', { name: 'What Happened' })).slice(0, 2)).toEqual([
      'See All',
      'Add Update'
    ])
    const intake = profile === 'sales-nurul-aina' || profile === 'manager' ? ['New Booking', 'Import A Sheet'] : []
    expect(await entriesOf('Add Update')).toEqual(['Paste A Message', 'Record An Update', 'Upload Document', ...intake])
  })

  describe.each(PROFILES)('as %s', (profile) => {
    beforeEach(async () => {
      postTask.mockClear()
      caseOf('BK-9004', {}, CONCERN)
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
      const more = await pickFromCaseMenu('More', 'Pass To')
      const dialog = await screen.findByRole('dialog', { name: 'Pass To · BK-9004' })
      fireEvent.keyDown(dialog, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(document.activeElement).toBe(more)
    })

    it('opens Record An Update from Add Update, and from Record The Call once nothing waits for a check', async () => {
      await pickFromCaseMenu('Add Update', 'Record An Update')
      expect(await screen.findByRole('dialog', { name: 'Record An Update' })).toBeTruthy()
      cleanup()
      caseOf('BK-9004', CONCERN)
      const card = await open('BK-9004', profile)
      fireEvent.click(within(card).getByRole('button', { name: 'Record The Call' }))
      expect(await screen.findByRole('dialog', { name: 'Record An Update' })).toBeTruthy()
    })

    it('shows the waiting reading at once, with the words it was read from', async () => {
      const card = screen.getByRole('region', { name: 'Do This Now' })
      expect(within(card).getByRole('button', { name: 'Confirm' })).toBeTruthy()
      const { body } = data.snapshot!.messages.find((message) => message.id === READING)!
      expect(within(card).getByText(body)).toBeTruthy()
    })

    it('saves a task from the one task button, and there is no second "Use This Action"', async () => {
      expect(screen.queryByRole('button', { name: 'Use This Action' })).toBeNull()
      await pickFromCaseMenu('More', profile === 'manager' ? 'Request Follow-Up' : 'Add Task')
      await waitFor(() => expect(postTask).toHaveBeenCalledTimes(1))
    })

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

  it.each([
    [0.95, 'chase_banker', 'Mortar AI is 95% sure of this'],
    [0.9, 'call_buyer', null]
  ] as const)('Add Task saves the instruction that is shown: AI %s %s', async (confidence, move, chip) => {
    postTask.mockClear()
    caseOf('BK-9004', CONCERN)
    const suggestion = nextAction('BK-9004', move, 'loan_admin')
    suggestion.action = { value: move, probabilities: { [move]: confidence }, confidence }
    data.snapshot!.nextActions = [suggestion]
    const card = await open('BK-9004', 'sales-nurul-aina')
    // The rule is a call about the buyer's doubt (0.9): only a more confident, different move replaces it.
    if (chip) expect(within(card).getByText(`${chip}.`)).toBeTruthy()
    else expect(within(card).queryByText(/Mortar AI is \d+% sure of this/)).toBeNull()
    await pickFromCaseMenu('More', 'Add Task')
    await waitFor(() => expect(postTask).toHaveBeenCalledTimes(1))
    expect(postTask.mock.calls[0][0]).toMatchObject({ action: move === 'chase_banker' ? 'chase_banker' : 'call_buyer' })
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
    await open('BK-9004', 'sales-nurul-aina')
    // The slow one leads the line; the panel holds both.
    expect(detail('Banks').textContent).toContain('North Apex Bank, 9 days')
    fireEvent.click(detail('Banks'))
    const panel = within(await screen.findByRole('dialog', { name: 'Banks' }))
    expect(panel.getByText('North Apex Bank')).toBeTruthy()
    expect(panel.getByText('Apex Bank')).toBeTruthy()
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
    const card = await open('BK-9004', 'loan-tan-mei-ling')
    expect(within(card).getByText('Did The Bank Approve The Loan?')).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'Confirm' })).toBeTruthy()
  })

  it('lets Legal check a signed SPA against its file, and confirm or dismiss it', async () => {
    caseOf('BK-9004', {
      source: 'document',
      messageId: null,
      kind: 'spa_signed',
      track: 'legal',
      note: 'Read from signed-spa.pdf.'
    })
    const card = await open('BK-9004', 'legal-admin')
    expect(within(card).getByText('Is The SPA Signed?')).toBeTruthy()
    expect(within(card).getByText('signed-spa.pdf')).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'Confirm' })).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'Dismiss' })).toBeTruthy()
  })

  it('makes Confirm the one coral button while a reading waits', async () => {
    caseOf('BK-9004', {})
    const card = await open('BK-9004', 'sales-nurul-aina')
    expect(coral()).toEqual([within(card).getByRole('button', { name: 'Confirm' })])
  })

  it('keeps the call as the one coral button, and offers no comparison', async () => {
    caseOf('BK-9004', { status: 'confirmed', verifiedBy: 'Nurul Aina' })
    const card = await open('BK-9004', 'sales-nurul-aina')
    expect(buttonsIn(card)).toEqual(['More', 'Record The Call', 'What To Say'])
    expect(screen.queryByRole('button', { name: 'Compare Nearby Projects' })).toBeNull()
    expect(coral().map((button) => button.textContent)).toEqual(['Call Lim Wei Keat'])
  })

  it('offers no comparison anywhere on the case page, even while What Works keeps it', async () => {
    caseOf('BK-9004', { status: 'confirmed', verifiedBy: 'Nurul Aina' })
    runSample(2, 1)
    const card = await open('BK-9004', 'sales-nurul-aina')
    expect(buttonsIn(card)[0]).toBe('More')
    expect(screen.queryByRole('button', { name: 'Compare Nearby Projects' })).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Compare Nearby Projects' })).toBeNull()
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
      expect(card.textContent).toContain('A concern is waiting for an answer')
      expect(detail('Papers').textContent).toContain('0 of 6')
      expect(detail('Banks').textContent).toContain('Apex Bank')
      fireEvent.click(detail('Papers'))
      const panel = within(await screen.findByRole('dialog', { name: 'Papers' }))
      expect(panel.getByText('Payslip').closest('li')!.textContent).toContain('Needed')
    }
  )
})
