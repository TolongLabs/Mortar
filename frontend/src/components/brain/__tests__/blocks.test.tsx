/** Buyer message block: placement, styling, language switch, refresh-on-Copy, dedupe, reset, Stop, and a11y. */
import { act, configure, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SEED,
  REFERENCE_DATE,
  USUAL_PAPERS,
  papersRequestDraft,
  summarizeCases,
  usualPapers,
  type CaseEvent,
  type DocumentKind,
  type Snapshot
} from '@mortar/core'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { PersonaProvider } from '@/lib/persona'
import { AskPanel } from '../AskPanel'

const mocks = vi.hoisted(() => ({
  ask: vi.fn(),
  decide: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
  error: vi.fn()
}))

const BOOKING = {
  id: 'BK-9009',
  project: 'Aster Heights',
  unit: 'A-12-03',
  priceRm: 550000,
  bookingDate: '2026-09-15',
  buyer: { name: 'Gin Tan Jia Yi', ic: '000000-00-9009', phone: '+60 00-000 9009' },
  financing: 'bank_loan' as const,
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates',
  createdAt: '2026-09-15T09:00:00+08:00'
}

const makeEvent = (id: string, document: DocumentKind): CaseEvent => ({
  id,
  bookingId: 'BK-9009',
  track: 'loan',
  kind: 'documents_received',
  document,
  occurredAt: '2026-09-16T10:00:00+08:00',
  recordedAt: '2026-09-16T10:00:00+08:00',
  source: 'staff',
  status: 'confirmed',
  reportedBy: 'Nurul Aina',
  verifiedBy: 'Nurul Aina'
})

const makeSnap = (received: DocumentKind[]): Snapshot => ({
  bookings: [BOOKING],
  applications: [],
  events: [
    {
      id: 'EV-0',
      bookingId: 'BK-9009',
      track: 'sales',
      kind: 'booked',
      occurredAt: '2026-09-15T09:00:00+08:00',
      recordedAt: '2026-09-15T09:00:00+08:00',
      source: 'staff',
      status: 'confirmed',
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina'
    },
    ...received.map((doc, i) => makeEvent(`EV-${i + 1}`, doc))
  ],
  messages: [],
  playbooks: [],
  tasks: [],
  extractions: [],
  signals: [],
  nextActions: [],
  meta: { seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, resetAt: null }
})

const draftFor = (snap: Snapshot, language: 'en' | 'ms') => {
  const summary = summarizeCases(snap, snap.meta.referenceDate).find((c) => c.bookingId === 'BK-9009')!
  const needed = usualPapers(snap.bookings[0]!, summary, snap.events)
    .filter((p) => p.state === 'needed')
    .map((p) => p.document)
  return papersRequestDraft(snap.bookings[0]!, needed, language)!.text
}

const INITIAL_SNAP = makeSnap(['ic_copy', 'bank_statement'])

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({
    snapshot: INITIAL_SNAP,
    loading: false,
    error: null,
    refresh: vi.fn(),
    refreshAndGet: mocks.refresh
  }),
  useCases: () => []
}))
vi.mock('@/lib/api', () => ({ askAssistantStream: mocks.ask, decideAssistantAction: mocks.decide, postTask: vi.fn() }))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: mocks.success, error: mocks.error, info: vi.fn() }
}))

configure({ defaultIgnore: 'script, style, [data-announcer]' })

type Call = {
  emit: (...events: unknown[]) => Promise<void>
  end: () => Promise<void>
}
let calls: Call[] = []
const writeText = vi.fn()

beforeEach(() => {
  calls = []
  writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  mocks.refresh.mockReset().mockResolvedValue(INITIAL_SNAP)
  mocks.success.mockReset()
  mocks.error.mockReset()
  mocks.ask.mockReset().mockImplementation(
    (_input: unknown, onEvent: (e: unknown) => void, signal: AbortSignal) =>
      new Promise<void>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')))
        calls.push({
          emit: (...events) => act(async () => events.forEach(onEvent)),
          end: () => act(async () => resolve())
        })
      })
  )
})

const panel = () =>
  render(
    <MemoryRouter>
      <PersonaProvider initialPersona="sales-admin">
        <Dialog open>
          <DialogContent>
            <AskPanel onNavigate={vi.fn()} />
          </DialogContent>
        </Dialog>
      </PersonaProvider>
    </MemoryRouter>
  )

const field = () => screen.getByLabelText('Ask about your bookings') as HTMLInputElement
const click = (el: HTMLElement) => act(async () => void fireEvent.click(el))
const blockEvent = (snap = INITIAL_SNAP) => ({
  type: 'block' as const,
  block: {
    kind: 'buyer_message' as const,
    bookingId: 'BK-9009',
    en: draftFor(snap, 'en'),
    ms: draftFor(snap, 'ms')
  }
})
const proposalEvent = {
  type: 'action' as const,
  action: {
    id: 'a1',
    bookingId: 'BK-9009',
    title: 'Call Gin',
    summary: 'Add task "Call Gin"',
    expiresAt: new Date(Date.now() + 600_000).toISOString()
  }
}
const answerEvent = (text: string) => ({
  type: 'answer' as const,
  answer: { answer: text, citations: ['BK-9009'] }
})

async function send(question: string) {
  fireEvent.change(field(), { target: { value: question } })
  await click(screen.getByRole('button', { name: 'Ask' }))
  return calls.at(-1)!
}

describe('BuyerMessageBlock', () => {
  it('renders above the proposal card with white surface, hairline border, language switch, and non-coral Copy button', async () => {
    panel()
    const call = await send('Which papers does BK-9009 still need?')
    const b = blockEvent()
    await call.emit(b, proposalEvent, { type: 'delta', text: 'Message ready.' }, answerEvent('Message ready.'))
    await call.end()

    const region = screen.getByRole('region', { name: 'Message To Buyer' })
    const proposal = document.querySelector('[data-proposal]')!
    expect(region.compareDocumentPosition(proposal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(region.classList).toContain('bg-v2-surface')
    expect(region.classList).toContain('border-v2-hairline')
    expect(region.classList).not.toContain('bg-v2-tint-lavender')
    expect(region.textContent).toContain(b.block.en)

    const copyBtn = within(region).getByRole('button', { name: 'Copy Message To Buyer' })
    expect(copyBtn.className).not.toContain('bg-v2-accent')

    await click(screen.getByRole('button', { name: 'Bahasa Malaysia' }))
    expect(region.textContent).toContain(b.block.ms)
    expect(region.querySelector('p')!.getAttribute('lang')).toBe('ms')

    const announcer = document.querySelector('[data-announcer]')!
    expect(announcer.textContent).toContain('Message to buyer ready to copy.')
  })

  it('refreshes on Copy and omits a paper that just arrived', async () => {
    const updatedSnap = makeSnap(['ic_copy', 'bank_statement', 'payslip'])
    mocks.refresh.mockResolvedValueOnce(updatedSnap)
    panel()
    const call = await send('Message for BK-9009')
    const b = blockEvent(INITIAL_SNAP)
    await call.emit(b, answerEvent('Ready.'))
    await call.end()

    const copyBtn = within(screen.getByRole('region', { name: 'Message To Buyer' })).getByRole('button', {
      name: 'Copy Message To Buyer'
    })
    await click(copyBtn)
    const freshText = draftFor(updatedSnap, 'en')
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(freshText)
    expect(freshText).not.toContain('Payslip')
    expect(mocks.success).toHaveBeenCalledWith('Message copied.', { href: '/bookings/BK-9009' })
    expect(screen.getByRole('region', { name: 'Message To Buyer' }).textContent).toContain(freshText)
  })

  it('copies nothing and says All Papers Are In when refresh finds no paper missing', async () => {
    mocks.refresh.mockResolvedValueOnce(makeSnap(USUAL_PAPERS))
    panel()
    const call = await send('Message for BK-9009')
    const b = blockEvent(INITIAL_SNAP)
    await call.emit(b, answerEvent('Ready.'))
    await call.end()

    const region = screen.getByRole('region', { name: 'Message To Buyer' })
    await click(within(region).getByRole('button', { name: 'Copy Message To Buyer' }))
    expect(writeText).not.toHaveBeenCalled()
    expect(screen.getByText('All Papers Are In')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByText('All Papers Are In'))
  })

  it('starts the copy inside the tap, before the records are back, and keeps focus on the button', async () => {
    const write = vi.fn(async (items: { parts: Record<string, Promise<Blob>> }[]) => {
      await items[0]!.parts['text/plain']
    })
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(readonly parts: Record<string, Promise<Blob>>) {}
      }
    )
    Object.assign(navigator.clipboard, { write })
    const snap = makeSnap(['ic_copy', 'bank_statement', 'payslip'])
    let arrive: (snap: Snapshot) => void = () => {}
    mocks.refresh.mockReturnValueOnce(new Promise<Snapshot>((resolve) => (arrive = resolve)))
    try {
      panel()
      const call = await send('Message for BK-9009')
      await call.emit(blockEvent(INITIAL_SNAP), answerEvent('Ready.'))
      await call.end()
      const button = screen.getByRole('button', { name: 'Copy Message To Buyer' })
      button.focus()
      await click(button)
      expect(write).toHaveBeenCalledTimes(1)
      await click(button)
      expect(mocks.refresh).toHaveBeenCalledTimes(1)
      expect(document.activeElement).toBe(button)
      expect(mocks.success).not.toHaveBeenCalled()

      await act(async () => arrive(snap))
      const blob = await write.mock.calls[0]![0][0]!.parts['text/plain']!
      expect(blob.size).toBe(new Blob([draftFor(snap, 'en')]).size)
      expect(mocks.success).toHaveBeenCalledWith('Message copied.', { href: '/bookings/BK-9009' })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('copies nothing and shows an error when refresh fails', async () => {
    mocks.refresh.mockResolvedValueOnce(null)
    panel()
    const call = await send('Message for BK-9009')
    const b = blockEvent(INITIAL_SNAP)
    await call.emit(b, answerEvent('Ready.'))
    await call.end()

    const region = screen.getByRole('region', { name: 'Message To Buyer' })
    await click(within(region).getByRole('button', { name: 'Copy Message To Buyer' }))
    expect(writeText).not.toHaveBeenCalled()
    expect(mocks.error).toHaveBeenCalledWith('Could not check the booking. Try again.')
    expect(screen.queryByText('All Papers Are In')).toBeNull()
  })

  it('deduplicates repeated block events and survives a word reset', async () => {
    panel()
    const call = await send('Message for BK-9009')
    const b = blockEvent(INITIAL_SNAP)
    await call.emit(b, b, { type: 'delta', text: 'First draft' }, { type: 'reset' }, { type: 'delta', text: 'Final.' })
    await call.emit(answerEvent('Final.'))
    await call.end()

    expect(screen.getAllByRole('region', { name: 'Message To Buyer' })).toHaveLength(1)
    expect(screen.queryByText('First draft')).toBeNull()
    expect(screen.getByText('Final.')).toBeTruthy()
  })

  it('keeps words and drops the block on Stop', async () => {
    panel()
    const call = await send('Message for BK-9009')
    const b = blockEvent(INITIAL_SNAP)
    await call.emit(b, { type: 'delta', text: 'Checking papers' })
    expect(screen.getByRole('region', { name: 'Message To Buyer' })).toBeTruthy()
    await click(screen.getByRole('button', { name: 'Stop' }))

    expect(screen.getByText('Checking papers')).toBeTruthy()
    expect(screen.getByText('Stopped')).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Message To Buyer' })).toBeNull()
  })
})
