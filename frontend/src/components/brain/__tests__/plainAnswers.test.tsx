/** What sits around an answer: Copy, Try Again, the trust line and the proposal card. */
import { act, configure, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '@mortar/core'
import { DEFAULT_SEED, REFERENCE_DATE, STORIES } from '@mortar/core'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { PersonaProvider } from '@/lib/persona'
import { AskPanel } from '../AskPanel'
import { ChatProvider } from '../ChatProvider'

const mocks = vi.hoisted(() => ({ ask: vi.fn(), decide: vi.fn(), error: vi.fn() }))

const SNAP: Snapshot = {
  bookings: STORIES.map((s) => s.booking),
  applications: STORIES.flatMap((s) => s.applications),
  events: STORIES.flatMap((s) => s.events),
  messages: STORIES.flatMap((s) => s.messages),
  playbooks: [],
  tasks: [],
  extractions: [],
  signals: [],
  nextActions: [],
  meta: { seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, resetAt: null }
}

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: vi.fn() }),
  useCases: () => []
}))
vi.mock('@/lib/api', () => ({
  askAssistantStream: mocks.ask,
  decideAssistantAction: mocks.decide,
  postTask: vi.fn(),
  fetchChats: vi.fn().mockResolvedValue({ today: null, earlierDays: [], bookings: [] }),
  fetchChat: vi.fn().mockResolvedValue({ turns: [] })
}))
vi.mock('@/components/ui/toastConfig', () => ({ notify: { error: mocks.error, info: vi.fn() } }))

configure({ defaultIgnore: 'script, style, [data-announcer]' })

type Call = {
  input: { question: string; history: unknown[]; image?: unknown }
  emit: (...events: unknown[]) => Promise<void>
  end: () => Promise<void>
  fail: () => Promise<void>
}
let calls: Call[] = []
const writeText = vi.fn()

beforeEach(() => {
  calls = []
  writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  mocks.error.mockReset()
  mocks.decide.mockReset().mockResolvedValue({})
  mocks.ask.mockReset().mockImplementation(
    (input: Call['input'], onEvent: (e: unknown) => void, signal: AbortSignal) =>
      new Promise<void>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')))
        calls.push({
          input,
          emit: (...events) => act(async () => events.forEach(onEvent)),
          end: () => act(async () => resolve()),
          fail: () => act(async () => reject(new Error('down')))
        })
      })
  )
})
afterEach(() => vi.unstubAllGlobals())

const panel = () =>
  render(
    <MemoryRouter>
      <PersonaProvider initialPersona="sales-admin">
        <ChatProvider>
          <Dialog open>
            <DialogContent>
              <AskPanel onNavigate={vi.fn()} />
            </DialogContent>
          </Dialog>
        </ChatProvider>
      </PersonaProvider>
    </MemoryRouter>
  )

const field = () => screen.getByLabelText('Ask about your bookings') as HTMLInputElement
const click = (el: HTMLElement) => act(async () => void fireEvent.click(el))
const named = (name: string) => screen.queryAllByRole('button', { name })
const announcer = () => document.querySelector('[data-announcer]')!

async function send(question: string) {
  fireEvent.change(field(), { target: { value: question } })
  await click(screen.getByRole('button', { name: 'Ask' }))
  return calls.at(-1)!
}
const answer = (text: string) => ({ type: 'answer', answer: { answer: text, citations: [] } })
async function finished(question: string, text: string) {
  const call = await send(question)
  await call.emit(answer(text))
  await call.end()
}

describe('Copy', () => {
  it('takes the readable text, and says so once', async () => {
    panel()
    await finished('What is left?', '**Two** left:\n- Payslip\n- EPF')
    await click(named('Copy')[0]!)
    expect(writeText).toHaveBeenCalledWith('Two left:\n\n- Payslip\n- EPF')
    expect(announcer().textContent).toBe('Copied')
    expect(named('Copied')).toHaveLength(1)
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('says a second copy too, and does not read the answer again between them', async () => {
    panel()
    await finished('What is left?', 'Two left.')
    vi.useFakeTimers()
    try {
      await click(named('Copy')[0]!)
      act(() => void vi.advanceTimersByTime(2000))
      expect(announcer().textContent).toBe('')
      await click(named('Copy')[0]!)
      expect(announcer().textContent).toBe('Copied')
    } finally {
      vi.useRealTimers()
    }
  })

  it('says a copy made while another answer arrives, then reads that answer', async () => {
    panel()
    await finished('What is left?', 'Two left.')
    const next = await send('And then?')
    await click(named('Copy')[0]!)
    expect(announcer().textContent).toBe('Copied')
    await next.emit(answer('Call Gin.'))
    await next.end()
    expect(announcer().textContent).toBe('Call Gin.')
  })

  it.each([
    ['refuses', { writeText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) }],
    ['is missing', undefined]
  ])('says so when the clipboard %s', async (_name, clipboard) => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard })
    panel()
    await finished('What is left?', 'Two left.')
    await click(named('Copy')[0]!)
    expect(mocks.error).toHaveBeenCalledWith('Could Not Copy. Select The Text Instead.')
    expect(named('Copied')).toHaveLength(0)
    expect(announcer().textContent).toBe('Two left.')
  })
})

describe('Try Again', () => {
  it('sits on the last answer only, is absent while one arrives, and asks again as a new turn', async () => {
    panel()
    await finished('First', 'One.')
    await finished('Second', 'Two.')
    expect(named('Try Again')).toHaveLength(1)
    expect(named('Copy')).toHaveLength(2)
    expect(document.querySelectorAll('[data-turn]')[1]!.contains(named('Try Again')[0]!)).toBe(true)
    fireEvent.change(field(), { target: { value: 'still typing' } })
    await click(named('Try Again')[0]!)
    expect(calls).toHaveLength(3)
    expect(calls[2]!.input.question).toBe('Second')
    expect((calls[2]!.input as { conversation?: string }).conversation).toBe(
      (calls[1]!.input as { conversation?: string }).conversation
    )
    expect((calls[2]!.input as { save?: boolean }).save).toBe(true)
    expect(field().value).toBe('still typing')
    expect(named('Try Again')).toHaveLength(0)
    await calls[2]!.emit(answer('Two again.'))
    await calls[2]!.end()
    expect(document.querySelectorAll('[data-turn]')).toHaveLength(3)
  })

  it('stays on a stopped answer with no words, which has nothing to copy', async () => {
    panel()
    await send('First')
    await click(screen.getByRole('button', { name: 'Stop' }))
    expect(named('Try Again')).toHaveLength(1)
    expect(named('Copy')).toHaveLength(0)
  })

  it('sends the same photo again', async () => {
    class StubReader {
      onload: (() => void) | null = null
      result: string | null = null
      readAsDataURL() {
        this.result = 'data:image/jpeg;base64,/9j/4AAQ'
        this.onload?.()
      }
    }
    vi.stubGlobal('FileReader', StubReader)
    panel()
    const jpeg = new File([new Uint8Array([0xff, 0xd8])], 'letter.jpg', { type: 'image/jpeg' })
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [jpeg] } })
    await finished('What does this say?', 'A letter.')
    await click(named('Try Again')[0]!)
    expect(calls[1]!.input.image).toEqual({ mimeType: 'image/jpeg', data: '/9j/4AAQ' })
  })
})

describe('the line under an answer', () => {
  it('says once to check, and marks each answer counted without the model', async () => {
    panel()
    await (await send('Which documents are we still chasing?')).fail()
    expect(screen.getAllByText('Counted From Your Bookings')).toHaveLength(1)
    await finished('Second', 'From the model.')
    expect(screen.getAllByText('Counted From Your Bookings')).toHaveLength(1)
    expect(screen.getAllByText('Check Before Acting')).toHaveLength(1)
    expect(document.querySelectorAll('[data-turn]')[1]!.textContent).toContain('Check Before Acting')
    expect(document.querySelector('[data-tour="ask-answer"]')).toBeTruthy()
  })
})

describe('the proposal card', () => {
  const action = {
    id: 'a1',
    bookingId: 'BK-9001',
    summary: 'Add task "Call buyer" for Nurul Aina on BK-9001, due 19 Sep 2026',
    title: 'Call buyer about the papers',
    owner: 'Nurul Aina',
    dueOn: '2026-09-19',
    expiresAt: new Date(Date.now() + 600_000).toISOString()
  }
  const unit = SNAP.bookings.find((b) => b.id === 'BK-9001')!.unit
  const card = () => document.querySelector('[data-proposal]')!
  const facts = () => [...card().querySelectorAll('dt')].map((dt) => [dt.textContent, dt.nextSibling!.textContent])

  async function proposed(extra: object = {}) {
    panel()
    const call = await send('Add a task')
    await call.emit({ type: 'action', action: { ...action, ...extra } }, answer('Here is the task.'))
    await call.end()
  }

  it('shows the title, then who, booking with unit, and due date, in lavender while it waits', async () => {
    await proposed()
    expect(card().querySelector('p')!.textContent).toBe('Call buyer about the papers')
    expect(facts()).toEqual([
      ['For', 'Nurul Aina'],
      ['Booking', `BK-9001 · ${unit}`],
      ['Date', 'Due 19 Sep 2026']
    ])
    expect(card().querySelector('a')!.getAttribute('href')).toBe('/bookings/BK-9001')
    expect(card().classList).toContain('bg-v2-tint-lavender')
    expect(document.querySelectorAll('.bg-v2-tint-lavender [data-fresh], .bg-v2-tint-lavender table')).toHaveLength(0)
    expect(document.querySelectorAll('[data-turn] .bg-v2-tint-lavender')).toHaveLength(1)
  })

  it('leaves out who and due date when the proposal has neither', async () => {
    await proposed({ owner: undefined, dueOn: undefined, title: 'Confirm SPA Appointment Set' })
    expect(facts()).toEqual([['Booking', `BK-9001 · ${unit}`]])
  })

  it.each([
    ['Approve', 'Approved', undefined],
    ['Dismiss', 'Dismissed', undefined],
    ['Approve', 'Expired', Object.assign(new Error('This action expired. Ask again.'), { status: 410 })],
    ['Approve', 'Failed', new Error('Task already closed.')]
  ])('%s leaves a plain card reading %s', async (press, outcome, failure) => {
    if (failure) mocks.decide.mockRejectedValueOnce(failure)
    await proposed()
    await click(screen.getByRole('button', { name: press }))
    expect(screen.getByText(outcome)).toBeTruthy()
    expect(card().classList).not.toContain('bg-v2-tint-lavender')
    expect(mocks.decide).toHaveBeenCalledWith('a1', press === 'Approve' ? 'approve' : 'cancel')
  })
})
