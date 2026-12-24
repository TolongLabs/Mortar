/**
 * Ask Mortar AI shares the page's saved chats: Today on general pages, the
 * booking's thread on a booking page, loading/failed states, Open In Mortar AI,
 * initialQuestion waiting and repeat sends, and unsaved turn notices.
 */
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE, STORIES, todayInMalaysia, type Snapshot } from '@mortar/core'
import type { AssistantStreamEvent, SavedChat, SavedChats, SavedTurn } from '@/lib/api'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { PersonaProvider } from '@/lib/persona'
import { AskPanel } from '../AskPanel'
import { AskTrigger } from '../AskTrigger'
import { askMortarAI, offerQuestions } from '../askBus'
import { ChatProvider } from '../ChatProvider'
import { useChatStore } from '../chatStore'

const mocks = vi.hoisted(() => ({
  ask: vi.fn(),
  chats: vi.fn(),
  chat: vi.fn(),
  decide: vi.fn(),
  deleteChat: vi.fn(),
  refresh: vi.fn()
}))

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
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: mocks.refresh }),
  useCases: () => []
}))

vi.mock('@/lib/api', () => ({
  askAssistantStream: mocks.ask,
  fetchChats: mocks.chats,
  fetchChat: mocks.chat,
  decideAssistantAction: mocks.decide,
  deleteChat: mocks.deleteChat,
  updateAssistantActionDue: vi.fn(),
  postTask: vi.fn()
}))

configure({ defaultIgnore: 'script, style, [data-announcer]' })

const BK = STORIES[0]!.booking.id
const OTHER_BK = STORIES[1]!.booking.id
const TODAY = todayInMalaysia()

const row = (over: Partial<SavedChat> & { id: string }): SavedChat => ({
  createdAt: '2026-12-23T01:00:00Z',
  updatedAt: '2026-12-23T01:00:00Z',
  usedAt: '2026-12-23T01:00:00Z',
  questionCount: 1,
  ...over
})

const list = (over: Partial<SavedChats> = {}): SavedChats => ({
  today: null,
  earlierDays: [],
  bookings: [],
  ...over
})

const savedTurn = (question: string, answer = `Answer to ${question}`): SavedTurn => ({
  id: `t-${question}`,
  question,
  answer,
  status: 'complete',
  citations: [],
  blocks: [],
  actions: []
})

function held<T>() {
  const resolve: ((value: T) => void)[] = []
  const reject: ((reason: unknown) => void)[] = []
  const call = () =>
    new Promise<T>((res, rej) => {
      resolve.push(res)
      reject.push(rej)
    })
  return { call, resolve, reject }
}

function Where() {
  const { pathname } = useLocation()
  const sessions = useChatStore()!
  return (
    <>
      <output data-testid="path">{pathname}</output>
      <output data-testid="active-id">{sessions.active.id}</output>
      <output data-testid="active-booking">{sessions.active.bookingId ?? 'today'}</output>
      <output data-testid="today-count">{sessions.today.turns.length}</output>
      <button type="button" onClick={() => sessions.openThread(OTHER_BK)}>
        Focus Other Booking
      </button>
    </>
  )
}

function renderWithStore(path = '/chase', bookingId?: string, initialQuestion?: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PersonaProvider initialPersona="sales-admin">
        <ChatProvider>
          <Routes>
            <Route
              path="/ai"
              element={
                <>
                  <Where />
                  <p>Mortar AI Page</p>
                </>
              }
            />
            <Route
              path="*"
              element={
                <>
                  <Where />
                  <Dialog open>
                    <DialogContent>
                      <AskPanel onNavigate={vi.fn()} bookingId={bookingId} initialQuestion={initialQuestion} />
                    </DialogContent>
                  </Dialog>
                </>
              }
            />
          </Routes>
        </ChatProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

const askInput = () => screen.getByLabelText('Ask about your bookings')
const send = (q: string) => {
  fireEvent.change(askInput(), { target: { value: q } })
  fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
}

beforeEach(() => {
  mocks.chats.mockReset().mockResolvedValue(list())
  mocks.chat.mockReset().mockResolvedValue({ turns: [] })
  mocks.decide.mockReset().mockResolvedValue({})
  mocks.deleteChat.mockReset().mockResolvedValue({ ok: true })
  mocks.refresh.mockReset().mockResolvedValue(undefined)
  mocks.ask
    .mockReset()
    .mockImplementation(async (input: { question: string }, onEvent: (e: AssistantStreamEvent) => void) => {
      onEvent({ type: 'answer', answer: { answer: `Reply: ${input.question}`, citations: [] } })
      onEvent({ type: 'saved' })
    })
})

describe('AskPanel shared saved chats', () => {
  it('uses Today off a booking page and the booking thread on one, without changing active thread', async () => {
    mocks.chats.mockResolvedValue(
      list({
        today: row({ id: 'c-today', day: TODAY }),
        bookings: [row({ id: `c-${BK}`, bookingId: BK })]
      })
    )
    mocks.chat.mockImplementation(async (id: string) => ({
      turns: [savedTurn(id === 'c-today' ? 'Today saved' : 'Booking saved')]
    }))

    renderWithStore(`/bookings/${BK}`, BK)
    await waitFor(() => expect(screen.getByText('Booking saved')).toBeTruthy())
    expect(screen.queryByText('Today saved')).toBeNull()
    expect(screen.getByTestId('active-booking').textContent).toBe('today')

    // Asking in the booking window does not switch the page's active thread.
    fireEvent.click(screen.getByRole('button', { name: 'Focus Other Booking', hidden: true }))
    expect(screen.getByTestId('active-booking').textContent).toBe(OTHER_BK)
    send('Follow up here')
    await waitFor(() => expect(screen.getByText('Reply: Follow up here')).toBeTruthy())
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({
      question: 'Follow up here',
      bookingId: BK,
      save: true
    })
    expect(screen.getByTestId('active-booking').textContent).toBe(OTHER_BK)
  })

  it('does not create a booking thread on the server until a question is asked', async () => {
    renderWithStore(`/bookings/${BK}`, BK)
    await waitFor(() => expect(mocks.chats).toHaveBeenCalledTimes(1))
    expect(mocks.chat).not.toHaveBeenCalled()
    expect(mocks.ask).not.toHaveBeenCalled()
  })

  it('shows Loading Thread and Could not load this thread instead of the empty greeting', async () => {
    const pending = held<{ turns: SavedTurn[] }>()
    mocks.chats.mockResolvedValue(list({ today: row({ id: 'c-today', day: TODAY }) }))
    mocks.chat.mockImplementationOnce(pending.call).mockResolvedValueOnce({ turns: [savedTurn('Loaded later')] })

    renderWithStore('/chase')
    expect(await screen.findByText('Loading Thread')).toBeTruthy()
    expect(screen.queryByText(/What do you want to know about your bookings/)).toBeNull()

    await waitFor(() => expect(pending.reject.length).toBeGreaterThan(0))
    await act(async () => pending.reject[0]!(new Error('offline')))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('Could not load this thread.')).toBeTruthy()
    expect(screen.queryByText(/What do you want to know about your bookings/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(await screen.findByText('Loaded later')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('replaces New Chat with Open In Mortar AI', async () => {
    renderWithStore(`/bookings/${BK}`, BK)
    await waitFor(() => expect(mocks.chats).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'New Chat' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Open In Mortar AI' }))
    expect(await screen.findByText('Mortar AI Page')).toBeTruthy()
    expect(screen.getByTestId('path').textContent).toBe('/ai')
    expect(screen.getByTestId('active-booking').textContent).toBe(BK)
  })

  it('opens the thread Today asked from its card, in Mortar AI', async () => {
    const block = {
      kind: 'thread_ask' as const,
      bookingId: BK,
      question: 'What is missing?',
      answer: 'A payslip.',
      status: 'answered' as const,
      drawnAt: '2026-12-23T01:00:00Z'
    }
    mocks.chats.mockResolvedValue(list({ today: row({ id: 'c-today', day: TODAY }) }))
    mocks.chat.mockResolvedValue({ turns: [{ ...savedTurn('Ask it'), blocks: [block] }] })
    renderWithStore('/chase')
    fireEvent.click(await screen.findByRole('button', { name: /^Open Thread/ }))
    expect(await screen.findByText('Mortar AI Page')).toBeTruthy()
    expect(screen.getByTestId('active-booking').textContent).toBe(BK)
  })

  it('waits for saved turns to load before sending initialQuestion once', async () => {
    const pending = held<{ turns: SavedTurn[] }>()
    mocks.chats.mockResolvedValue(list({ today: row({ id: 'c-today', day: TODAY }) }))
    mocks.chat.mockImplementationOnce(pending.call)

    renderWithStore('/chase', undefined, 'What needs me?')
    expect(await screen.findByText('Loading Thread')).toBeTruthy()
    await act(async () => await Promise.resolve())
    expect(screen.queryByText('What needs me?')).toBeNull()
    expect(mocks.ask).not.toHaveBeenCalled()

    await act(async () => pending.resolve[0]!({ turns: [savedTurn('Earlier question')] }))
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(1))
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({ question: 'What needs me?', save: true })
    expect(screen.getByText('Earlier question')).toBeTruthy()
  })

  it('sends initialQuestion once after loading fails', async () => {
    mocks.chats.mockRejectedValue(new Error('offline'))
    renderWithStore('/chase', undefined, 'Still send this')
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(1))
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({ question: 'Still send this', save: true })
  })

  it('sends askMortarAI when Ask is already open, including the same question twice', async () => {
    render(
      <MemoryRouter initialEntries={['/chase']}>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <AskTrigger />
          </ChatProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ask Mortar AI' }))
    await waitFor(() => expect(mocks.chats).toHaveBeenCalled())

    act(() => askMortarAI('Same question'))
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByRole('log').getAttribute('aria-busy')).toBe('false'))

    act(() => askMortarAI('Same question'))
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(2))
    expect(within(screen.getByRole('log')).getAllByText('Same question')).toHaveLength(2)
  })

  const OFFER = ['Which unit types sell fastest nearby?', 'How many Bumiputera units have we sold?']
  const offered = () => OFFER.map((name) => screen.queryByRole('button', { name }))

  it('offers questions above the box without sending, drops the one pressed, and forgets on close', async () => {
    render(
      <MemoryRouter initialEntries={['/forecast']}>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <AskTrigger />
          </ChatProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    act(() => offerQuestions(OFFER))
    await waitFor(() => expect(offered()[0]?.hasAttribute('disabled')).toBe(false))
    expect(offered()).not.toContain(null)
    expect(screen.queryByText('Try Asking')).toBeNull()
    expect(mocks.ask).not.toHaveBeenCalled()

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'half typed' } })
    fireEvent.click(offered()[0]!)
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(1))
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({ question: OFFER[0] })
    await waitFor(() => expect(screen.getByRole('log').getAttribute('aria-busy')).toBe('false'))
    expect(offered()).toEqual([null, expect.any(HTMLElement)])
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('half typed')

    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await shortcut()
    await waitFor(() => expect(screen.getByRole('textbox')).toBeTruthy())
    expect(offered()).toEqual([null, null])
  })

  const trigger = (path = '/forecast') =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <AskTrigger />
            <Where />
          </ChatProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
  const shortcut = () => act(async () => void fireEvent.keyDown(window, { key: 'k', ctrlKey: true }))

  it('never sends a passed question again when the window is closed by the shortcut and opened again', async () => {
    trigger()
    act(() => askMortarAI('Asked by a page'))
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(1))
    await shortcut()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await shortcut()
    expect(await screen.findByText('Reply: Asked by a page')).toBeTruthy()
    await act(async () => {})
    expect(mocks.ask).toHaveBeenCalledTimes(1)
  })

  it('drops a passed question the window was closed on before it could be sent', async () => {
    const slow = held<SavedChats>()
    mocks.chats.mockImplementation(slow.call)
    trigger()
    act(() => askMortarAI('Too late'))
    await screen.findByText('Loading Thread')
    await shortcut()
    await shortcut()
    await act(async () => slow.resolve[0]!(list()))
    expect(mocks.ask).not.toHaveBeenCalled()
  })

  it('shows a passed question that waits for the answer before it, until it is sent', async () => {
    const slow = held<Awaited<ReturnType<typeof mocks.ask>>>()
    mocks.ask.mockImplementationOnce(slow.call)
    trigger()
    act(() => askMortarAI('First card'))
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(1))
    act(() => askMortarAI('Second card'))
    expect(await screen.findByText(/Second card/)).toBeTruthy()
    expect(mocks.ask).toHaveBeenCalledTimes(1)
    await act(async () => slow.resolve[0]!({ answer: 'Done.', citations: [] }))
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.getAllByText(/Second card/).map((e) => e.textContent)).not.toContain('Asking Next: Second card')
    )
  })

  it('stays open when the button that opened it is double-clicked', async () => {
    trigger()
    const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000)
    act(() => askMortarAI('Pressed twice'))
    await screen.findByRole('dialog')
    // The window listens for a press outside it from the next tick.
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
    const pressOutside = () => {
      fireEvent.pointerDown(document.body)
      fireEvent.click(document.body)
    }
    clock.mockReturnValue(10_150)
    pressOutside()
    expect(screen.queryByRole('dialog')).toBeTruthy()
    clock.mockReturnValue(12_000)
    pressOutside()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    clock.mockRestore()
  })

  it('keeps what the person typed while a passed question waited', async () => {
    const slow = held<SavedChats>()
    mocks.chats.mockImplementation(slow.call)
    trigger()
    act(() => askMortarAI('First this'))
    await screen.findByText('Loading Thread')
    fireEvent.change(askInput(), { target: { value: 'And then this' } })
    await act(async () => slow.resolve[0]!(list()))
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(1))
    expect(mocks.ask.mock.calls[0]![0].question).toBe('First this')
    expect((askInput() as HTMLInputElement).value).toBe('And then this')
  })

  it('does not send a passed question into a booking opened since', async () => {
    const slow = held<SavedChats>()
    mocks.chats.mockImplementation(slow.call)
    const Nav = () => {
      const go = useNavigate()
      return <button onClick={() => go(`/bookings/${BK}`)}>Back</button>
    }
    render(
      <MemoryRouter initialEntries={['/forecast']}>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <AskTrigger />
            <Nav />
          </ChatProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    act(() => askMortarAI('About the forecast'))
    await screen.findByText('Loading Thread')
    await act(async () => void fireEvent.click(screen.getByText('Back')))
    await act(async () => slow.resolve[0]!(list()))
    await waitFor(() => expect(screen.queryByText('Loading Thread')).toBeNull())
    expect(mocks.ask).not.toHaveBeenCalled()
  })

  it('leaves a draft behind when the page moves to another thread', async () => {
    const Nav = () => {
      const go = useNavigate()
      return <button onClick={() => go('/chase')}>Back</button>
    }
    render(
      <MemoryRouter initialEntries={[`/bookings/${BK}`]}>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <AskTrigger />
            <Nav />
          </ChatProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    await shortcut()
    fireEvent.change(await screen.findByLabelText('Ask about your bookings'), { target: { value: 'About Gin' } })
    await act(async () => void fireEvent.click(screen.getByText('Back')))
    expect((askInput() as HTMLInputElement).value).toBe('')
  })

  it('keeps Open In Mortar AI waiting until a passed question is sent', async () => {
    const slow = held<SavedChats>()
    mocks.chats.mockImplementation(slow.call)
    trigger()
    act(() => askMortarAI('First this'))
    const go = async () => (await screen.findByRole('button', { name: 'Open In Mortar AI' })) as HTMLButtonElement
    expect((await go()).disabled).toBe(true)
    await act(async () => slow.resolve[0]!(list()))
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(1))
    expect((await go()).disabled).toBe(false)
  })

  it.each(['/forecast', `/bookings/${BK}`])('opens with the focus in the question box on %s', async (path) => {
    trigger(path)
    await shortcut()
    await waitFor(() => expect(document.activeElement).toBe(askInput()))
  })

  it('asks in the booking thread from the booking flow page too', async () => {
    trigger(`/bookings/${BK}/flow`)
    fireEvent.click(screen.getByRole('button', { name: 'Ask Mortar AI' }))
    await waitFor(() => expect(screen.queryByText('Loading Thread')).toBeNull())
    send('From the flow')
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(1))
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({ bookingId: BK, page: { name: 'Case', bookingId: BK } })
    expect(screen.getByTestId('today-count').textContent).toBe('0')
  })

  it('starts no thread for a booking the person may not open, and says so', async () => {
    renderWithStore('/bookings/BK-0000', 'BK-0000')
    expect(await screen.findByText('You can no longer open this booking.')).toBeTruthy()
    expect(screen.queryByLabelText('Ask about your bookings')).toBeNull()
    expect((screen.getByRole('button', { name: 'Open In Mortar AI' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('stops at a booking the server says is gone, without starting its thread again', async () => {
    renderWithStore(`/bookings/${BK}`, BK)
    mocks.ask.mockRejectedValue(Object.assign(new Error('gone'), { status: 404 }))
    await waitFor(() => expect(screen.queryByText('Loading Thread')).toBeNull())
    send('Still there?')
    expect(await screen.findByText('You can no longer open this booking.')).toBeTruthy()
  })

  it('shows Not Saved when the server did not confirm saving, and hides it when saved', async () => {
    mocks.ask.mockImplementationOnce(
      async (input: { question: string }, onEvent: (e: AssistantStreamEvent) => void) => {
        onEvent({ type: 'answer', answer: { answer: `Reply: ${input.question}`, citations: [] } })
      }
    )
    renderWithStore('/chase')
    await waitFor(() => expect(mocks.chats).toHaveBeenCalled())

    send('Unsaved question')
    expect(await screen.findByText('Not Saved')).toBeTruthy()

    send('Saved question')
    await waitFor(() => expect(screen.getByText('Reply: Saved question')).toBeTruthy())
    expect(screen.getAllByText('Not Saved')).toHaveLength(1)
  })

  it('hides Not Saved in unsaved mode such as the Guided Tour', async () => {
    mocks.ask.mockImplementationOnce(
      async (input: { question: string }, onEvent: (e: AssistantStreamEvent) => void) => {
        onEvent({ type: 'answer', answer: { answer: `Reply: ${input.question}`, citations: [] } })
      }
    )
    render(
      <MemoryRouter initialEntries={['/chase']}>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider saved={false}>
            <Dialog open>
              <DialogContent>
                <AskPanel onNavigate={vi.fn()} />
              </DialogContent>
            </Dialog>
          </ChatProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    send('Practice question')
    await waitFor(() => expect(screen.getByText('Reply: Practice question')).toBeTruthy())
    expect(screen.queryByText('Not Saved')).toBeNull()
    expect(mocks.chats).not.toHaveBeenCalled()
  })
})
