import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { STORIES, summarizeCases, type CaseEvent, type Extraction, type Snapshot } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { runSample, undoWhatWorks } from '@/lib/whatWorks'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { nextAction, snapshot as mockSnapshot } from './mockSnapshot'
import { pickFromCaseMenu } from './openCaseMenu'

const data = vi.hoisted(() => ({ snapshot: null as Snapshot | null }))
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
    fetchSignals: vi.fn(async () => null),
    fetchPlaybooks: vi.fn(async () => []),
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

async function open(id: string, profile: string) {
  window.localStorage.setItem('mortar.profile', profile)
  render(
    <MemoryRouter initialEntries={[`/bookings/${id}`]}>
      <PersonaProvider>
        <Routes>
          <Route path="/bookings/:id" element={<BookingDetailPage />} />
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

describe('case page actions', () => {
  beforeEach(() => {
    window.localStorage.clear()
    undoWhatWorks()
  })
  afterEach(() => undoWhatWorks())

  it.each(PROFILES)(
    'keeps every action within reach of %s, with two menus and at most five actions',
    async (profile) => {
      caseOf('BK-9004', {})
      const card = await open('BK-9004', profile)

      expect(buttonsIn(header())).toEqual(['Review Reading', 'More', 'Add Update'])
      expect(buttonsIn(card)).toEqual([
        profile === 'manager' ? 'Request Follow-Up' : 'Add Task',
        'Use This Action',
        'What To Do'
      ])
      expect(await entriesOf('More')).toEqual(['Copy Message', 'Pass To', 'Close Case'])
      const intake = profile === 'sales-nurul-aina' || profile === 'manager' ? ['New Booking', 'Import A Sheet'] : []
      expect(await entriesOf('Add Update')).toEqual([
        'Paste A Message',
        'Record An Update',
        'Upload Document',
        ...intake
      ])
    }
  )

  it.each(['Copy Message', 'Pass To', 'Close Case'])('returns focus to More when %s closes', async (entry) => {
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
