import { describe, expect, it, vi } from 'vitest'
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { type BuyerSignals, type CaseEvent, type Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { fetchSignals, postEvent, postTask } from '@/lib/api'
import {
  BOOKING_ID,
  PROFILES,
  approvedEvents,
  calmEvents,
  mixedEvents,
  readingEvent,
  scenarioSnapshot,
  signalsWith,
  type ProfileKey
} from './pageScenario'
import { pickFromCaseMenu } from './openCaseMenu'

const state = vi.hoisted(() => ({ snapshot: null as unknown, signals: null as unknown }))

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  return {
    fetchSnapshot: vi.fn(async () => state.snapshot),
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
    fetchSay: vi.fn(() => new Promise(() => {})),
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

async function open(
  profile: ProfileKey,
  events: CaseEvent[],
  { signals = signalsWith(0) }: { signals?: BuyerSignals } = {}
) {
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', PROFILES[profile])
  vi.mocked(fetchSignals).mockClear()
  state.snapshot = scenarioSnapshot(events) satisfies Snapshot
  state.signals = signals
  const view = render(
    <MemoryRouter initialEntries={[`/bookings/${BOOKING_ID}`]}>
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
  await screen.findByRole('region', { name: 'Do This Now' })
  // The buyer signals load after the page: wait for the read and let its result land before anything is judged.
  await waitFor(() => expect(fetchSignals).toHaveBeenCalled())
  await act(async () => {
    await Promise.resolve()
  })
  return view
}

const ROLES = ['sales', 'loan', 'manager', 'legal'] as const
const detail = (name: string) =>
  within(screen.getByRole('region', { name: 'Details' })).getByRole('button', { name: new RegExp(`^${name}`) })
/** The Papers panel of Details, opened if it is not. */
const papers = () => {
  if (!screen.queryByRole('dialog', { name: 'Papers' })) fireEvent.click(detail('Papers'))
  return screen.getByRole('dialog', { name: 'Papers' })
}
const rows = () =>
  within(within(papers()).getByRole('list', { name: 'Papers on file' }))
    .getAllByRole('listitem')
    .map((row) => row.textContent)
const card = () => screen.getByRole('region', { name: 'Do This Now' })
const link = () => screen.queryByRole('link', { name: 'Open WhatsApp' })
const ask = () => fireEvent.click(within(papers()).getByRole('button', { name: 'Ask For All Missing' }))

describe('Usual Papers on the booking page', () => {
  it.each(ROLES)('shows %s every paper and where it stands, what is needed first', async (who) => {
    await open(who, mixedEvents())
    expect(rows()).toEqual([
      'EPF StatementNeeded',
      'Bank StatementNeeded',
      'Employment LetterNeeded',
      'Tax FormNeeded',
      'PayslipApex BankTo Send',
      'IC CopyOn File'
    ])
    const button = within(papers()).queryByRole('button', { name: 'Ask For All Missing' })
    expect(button !== null).toBe(who === 'sales' || who === 'loan')
  })

  it('counts the papers on the line, and warns only while one is needed', async () => {
    const dot = () => detail('Papers').querySelector('.bg-v2-warning-fg')
    await open('sales', mixedEvents())
    expect(detail('Papers').textContent).toContain('2 of 6')
    expect(dot()).toBeTruthy()
    expect(papers().textContent).toContain('2 of 6')
    expect(rows()).toHaveLength(6)
    cleanup()
    await open('sales', calmEvents())
    expect(detail('Papers').textContent).toContain('6 of 6')
    expect(dot()).toBeNull()
    expect(papers().textContent).toContain('6 of 6')
    expect(rows()).toHaveLength(6)
  })

  it('drops the papers on file once a bank has approved', async () => {
    await open('loan', approvedEvents())
    expect(rows()).toEqual(['Bank StatementNeeded', 'PayslipApex BankTo Send'])
  })

  it('offers nothing to ask when every paper is on file', async () => {
    await open('sales', calmEvents())
    expect(rows()).toHaveLength(6)
    expect(rows().every((row) => row!.endsWith('On File'))).toBe(true)
    expect(within(papers()).queryByRole('button', { name: 'Ask For All Missing' })).toBeNull()
  })

  it('asks the buyer for every needed paper at once, and gives focus back on close', async () => {
    await open('sales', mixedEvents())
    const button = within(papers()).getByRole('button', { name: 'Ask For All Missing' })
    button.focus()
    fireEvent.click(button)
    const dialog = screen.getByRole('dialog', { name: 'Ask For All Missing' })
    const text = within(dialog).getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value
    for (const name of ['EPF Statement', 'Bank Statement', 'Employment Letter', 'Tax Form'])
      expect(text).toContain(name)
    expect(text).not.toMatch(/Payslip|IC Copy/)
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(button))
  })
})

describe('what a person should notice first', () => {
  it.each(ROLES)('shows %s a waiting reading as the step, and a doubt on the Buyer line', async (who) => {
    await open(who, [...mixedEvents(), readingEvent()], { signals: signalsWith(2) })
    expect(within(card()).getByRole('button', { name: 'Confirm' })).toBeTruthy()
    await waitFor(() => expect(detail('Buyer').textContent).toContain('Strong Doubts'))
  })

  it('names a smaller doubt, and says nothing about a calm buyer', async () => {
    const view = await open('sales', mixedEvents(), { signals: signalsWith(1) })
    await waitFor(() => expect(detail('Buyer').textContent).toContain('Some Doubts'))
    view.unmount()
    await open('sales', mixedEvents())
    expect(detail('Buyer').textContent).toContain('No Doubts')
    expect(card().textContent).not.toMatch(/Doubts|Committed|Confirm/)
  })
})

describe('Open WhatsApp', () => {
  it('links to the server route in the chosen language, with no phone and no message in it', async () => {
    await open('loan', mixedEvents())
    ask()
    expect(link()!.getAttribute('href')).toBe(`/api/bookings/${BOOKING_ID}/whatsapp?kind=papers&lang=en`)
    expect(link()!.getAttribute('target')).toBe('_blank')
    expect(link()!.getAttribute('rel')).toBe('noopener noreferrer')
    fireEvent.click(screen.getByRole('button', { name: 'Bahasa Malaysia' }))
    expect(link()!.getAttribute('href')).toBe(`/api/bookings/${BOOKING_ID}/whatsapp?kind=papers&lang=ms`)
    expect(document.body.innerHTML).not.toMatch(/wa\.me/)
  })

  it('sends the follow-up from Copy Message to a buyer, and is absent for a banker', async () => {
    const view = await open('sales', mixedEvents())
    await pickFromCaseMenu('More', 'Copy Message')
    await screen.findByRole('dialog', { name: 'Copy Message' })
    expect(link()!.getAttribute('href')).toBe(`/api/bookings/${BOOKING_ID}/whatsapp?kind=followup&lang=en`)
    view.unmount()
    // Every paper is on file, so the only thing left is the bank's decision: the message goes to the banker.
    await open('loan', calmEvents())
    await pickFromCaseMenu('More', 'Copy Message')
    expect(await screen.findByText(/To the banker/)).toBeTruthy()
    expect(link()).toBeNull()
  })

  it('gives way to a note once the text is edited, in that language only', async () => {
    await open('sales', mixedEvents())
    ask()
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'My own words' } })
    expect(link()).toBeNull()
    expect(screen.getByText('Copy Your Edited Message')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Bahasa Malaysia' }))
    expect(link()).toBeTruthy()
  })

  it('records nothing when it is opened', async () => {
    await open('sales', mixedEvents())
    ask()
    // jsdom cannot open a tab, so the navigation stops here and only the page's own handlers are measured.
    link()!.addEventListener('click', (event) => event.preventDefault())
    fireEvent.click(link()!)
    await Promise.resolve()
    expect(postEvent).not.toHaveBeenCalled()
    expect(postTask).not.toHaveBeenCalled()
  })
})
