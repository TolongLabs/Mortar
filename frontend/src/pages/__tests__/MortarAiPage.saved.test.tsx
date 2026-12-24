import { useEffect, type ReactNode } from 'react'
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '@mortar/core'
import { canAccessBooking, DEFAULT_SEED, DEMO_PROFILES, REFERENCE_DATE, STORIES, todayInMalaysia } from '@mortar/core'
import { App } from '@/App'
import { AskPanel } from '@/components/brain/AskPanel'
import { ChatProvider } from '@/components/brain/ChatProvider'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { ThemeProvider } from '@/hooks/useTheme'
import type { SavedChat, SavedTurn } from '@/lib/api'
import { PersonaProvider, usePersona } from '@/lib/persona'

configure({ defaultIgnore: 'script, style, [data-announcer]' })

const mocks = vi.hoisted(() => ({
  ask: vi.fn(),
  decide: vi.fn(),
  due: vi.fn(),
  chats: vi.fn(),
  chat: vi.fn(),
  deleteChat: vi.fn(),
  signOut: vi.fn(),
  error: vi.fn(),
  snapshot: { current: null as unknown }
}))

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({
    snapshot: mocks.snapshot.current,
    loading: false,
    error: null,
    refresh: async () => {},
    refreshQuietly: async () => {}
  }),
  useCases: () => []
}))
vi.mock('@/lib/api', async (actual) => ({
  ...(await actual<typeof import('@/lib/api')>()),
  askAssistantStream: mocks.ask,
  decideAssistantAction: mocks.decide,
  updateAssistantActionDue: mocks.due,
  fetchChats: mocks.chats,
  fetchChat: mocks.chat,
  deleteChat: mocks.deleteChat,
  fetchTellContext: () => new Promise(() => {}),
  fetchBrief: async () => ({ ready: [], first: false, rows: [] })
}))
vi.mock('@/lib/session', async (actual) => ({
  ...(await actual<typeof import('@/lib/session')>()),
  signOut: mocks.signOut
}))
vi.mock('@/components/ui/toastConfig', async (actual) => {
  const real = await actual<typeof import('@/components/ui/toastConfig')>()
  return { ...real, notify: { ...real.notify, error: mocks.error } }
})

const nurul = DEMO_PROFILES.find((p) => p.id === 'sales-nurul-aina')!
const manager = DEMO_PROFILES.find((p) => p.persona === 'manager')!
const mine = STORIES.map((s) => s.booking).filter((b) => canAccessBooking(b, nurul))
const [first, second] = mine as [(typeof mine)[number], (typeof mine)[number]]
const name = (b: (typeof mine)[number]) => `${b.buyer.name} · ${b.unit}`
const base: Snapshot = {
  bookings: mine,
  applications: [],
  events: [],
  messages: [],
  playbooks: [],
  tasks: [],
  extractions: [],
  signals: [],
  nextActions: [],
  meta: { seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, resetAt: null }
}

const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY)
const todayRow = (questionCount = 1): SavedChat => ({
  id: 'c-today',
  day: todayInMalaysia(),
  updatedAt: new Date().toISOString(),
  questionCount
})
const dayRow = (days: number): SavedChat => ({
  id: `c-day-${days}`,
  day: todayInMalaysia(ago(days)),
  updatedAt: ago(days).toISOString(),
  questionCount: 1
})
const bookingRow = (bookingId: string, days: number): SavedChat => ({
  id: `c-${bookingId}`,
  bookingId,
  updatedAt: ago(days).toISOString(),
  questionCount: 1
})
const list = (rows: { today?: SavedChat; earlierDays?: SavedChat[]; bookings?: SavedChat[] } = {}) => ({
  today: rows.today ?? null,
  earlierDays: rows.earlierDays ?? [],
  bookings: rows.bookings ?? []
})
const turn = (question: string, more: Partial<Exclude<SavedTurn, { withheld: true }>> = {}): SavedTurn => ({
  id: question,
  question,
  answer: `About ${question}`,
  status: 'complete',
  citations: [],
  blocks: [],
  actions: [],
  suggestions: [],
  ...more
})
const card = (id: string, status: 'pending' | 'approved' | 'cancelled' | 'expired' | 'failed') => ({
  id,
  status,
  bookingId: first.id,
  kind: 'propose_add_task' as const,
  title: `Call ${id}`,
  summary: `Call ${id}`,
  dueOn: REFERENCE_DATE,
  expiresAt: new Date(Date.now() + 600_000).toISOString()
})

/** Each call waits until the test answers it. */
function held<T>() {
  const resolve: ((value: T) => void)[] = []
  const call = () => new Promise<T>((done) => resolve.push(done))
  return { resolve, call }
}

let setProfile: ReturnType<typeof usePersona>['setProfile']
let go: ReturnType<typeof useNavigate>
function Probe() {
  const persona = usePersona()
  const navigate = useNavigate()
  useEffect(() => {
    setProfile = persona.setProfile
    go = navigate
  })
  return null
}

async function open() {
  const view = render(
    <MemoryRouter initialEntries={['/ai']}>
      <ThemeProvider>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <App />
            <Probe />
          </ChatProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
  await act(async () => {})
  return view
}

const field = () => screen.getByLabelText('Ask about your bookings') as HTMLTextAreaElement
async function send(question: string) {
  fireEvent.change(field(), { target: { value: question } })
  await act(async () => fireEvent.keyDown(field(), { key: 'Enter' }))
}
const click = async (el: Element) => act(async () => void fireEvent.click(el))
const log = () => screen.getByRole('log', { name: 'Chat with Mortar AI' })
const todaysThreads = () => screen.queryByRole('list', { name: 'Booking threads' })
const earlier = () => screen.queryByRole('list', { name: 'Earlier threads' })
const links = (list: HTMLElement) =>
  within(list)
    .getAllByRole('link')
    .map((a) => a.textContent)
const said = () => log().querySelector('[data-announcer]')!.textContent

beforeEach(() => {
  localStorage.clear()
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {}
  }) as unknown as typeof window.matchMedia
  mocks.snapshot.current = base
  mocks.ask.mockReset().mockImplementation(async (_input, onEvent) => {
    // The network never answers in the same tick, so the question is drawn first.
    await null
    onEvent({ type: 'answer', answer: { answer: 'Here it is.', citations: [] } })
  })
  mocks.decide.mockReset().mockResolvedValue({})
  mocks.due.mockReset().mockResolvedValue({ dueOn: REFERENCE_DATE, summary: 'Call a' })
  mocks.chats.mockReset().mockResolvedValue(list())
  mocks.chat.mockReset().mockResolvedValue({ turns: [] })
  mocks.deleteChat.mockReset().mockResolvedValue({ ok: true })
  mocks.signOut.mockReset().mockResolvedValue(undefined)
  mocks.error.mockReset()
})
afterEach(() => vi.useRealTimers())

const pane = () => screen.getByRole('complementary', { name: 'Side Panel' })

describe('saved threads come back', () => {
  it('restores Today, and reads a booking thread only when it is opened', async () => {
    mocks.chats.mockResolvedValue(list({ today: todayRow(), bookings: [bookingRow(first.id, 0)] }))
    mocks.chat.mockImplementation(async (id: string) => ({
      turns: [turn(id === 'c-today' ? 'Today one' : 'Booking one')]
    }))
    await open()
    expect(within(log()).getByText('About Today one')).toBeTruthy()
    // A refresh does not bring back what the first question put away: its lists are in the side pane.
    expect(within(screen.getByRole('main')).queryByRole('heading', { name: /^What do you need/ })).toBeNull()
    expect(within(pane()).getByText('Nothing to act on today.')).toBeTruthy()
    expect(mocks.chat.mock.calls).toEqual([['c-today']])
    expect(links(todaysThreads()!)).toEqual([name(first)])
    expect(within(pane()).getByRole('region', { name: 'Threads' }).textContent).toContain('1 Question')
    await click(within(todaysThreads()!).getByRole('link'))
    expect(within(log()).getByText('About Booking one')).toBeTruthy()
    expect(mocks.chat).toHaveBeenCalledTimes(2)
    // A restored answer is not read out as new.
    expect(said()).toBe('')
  })

  it('brings back the questions to ask next under the newest answer only, and never in an earlier day', async () => {
    mocks.chats.mockResolvedValue(list({ today: todayRow(2), earlierDays: [dayRow(1)] }))
    mocks.chat.mockImplementation(async (id: string) => ({
      turns: [
        turn(`${id} one`, { suggestions: ['Old one?'] }),
        turn(`${id} two`, { suggestions: ['Who is next?', 'Which bank?'] })
      ]
    }))
    await open()
    const offered = () => within(log()).queryByRole('group', { name: 'Suggested Questions' })
    expect(offered()!.textContent).toBe('Who is next?Which bank?')
    await click(within(earlier()!).getByRole('link'))
    expect(within(log()).getByText('About c-day-1 two')).toBeTruthy()
    expect(offered()).toBeNull()
  })

  it('shows the page at once, keeps what is typed, and adds a question after the saved turns', async () => {
    const lists = held<ReturnType<typeof list>>()
    mocks.chats.mockImplementation(lists.call)
    mocks.chat.mockResolvedValue({ turns: [turn('Saved one')] })
    await open()
    expect(screen.getByText('Loading Thread')).toBeTruthy()
    // Whether Today is new is not known yet, so nothing says it is.
    const opening = () => [
      ...screen.queryAllByRole('heading', { name: /What do you need/ }),
      ...screen.queryAllByRole('region', { name: /^(Since|Needs You Today)/ }),
      ...screen.queryAllByRole('button', { name: 'What Needs Me Today?' })
    ]
    expect(opening()).toEqual([])
    const node = field()
    await send('Early one')
    fireEvent.change(field(), { target: { value: 'half typed' } })
    expect(mocks.ask).not.toHaveBeenCalled()
    await act(async () => lists.resolve[0]!(list({ today: todayRow() })))
    expect(field()).toBe(node)
    expect(field().value).toBe('half typed')
    expect(opening()).toEqual([])
    const asked = [...log().querySelectorAll('[data-turn] p.self-end')].map((p) => p.textContent)
    expect(asked).toEqual(['Saved one', 'Early one'])
    expect(mocks.ask).toHaveBeenCalledTimes(1)
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({ question: 'Early one', save: true })
    expect(mocks.ask.mock.calls[0]![0].bookingId).toBeUndefined()
    expect(mocks.chats).toHaveBeenCalledTimes(1)
  })

  it('keeps a thread asked before the list arrived among today’s', async () => {
    const lists = held<ReturnType<typeof list>>()
    mocks.chats.mockImplementation(lists.call)
    await open()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Thread options for Today' }), { key: 'ArrowDown' })
    await click(screen.getByRole('menuitem', { name: 'Find My Bookings' }))
    fireEvent.change(screen.getByLabelText('Find a booking'), { target: { value: first.id } })
    await act(async () => void fireEvent.keyDown(screen.getByLabelText('Find a booking'), { key: 'Enter' }))
    await send('About this booking')
    await act(async () => lists.resolve[0]!(list({ bookings: [bookingRow(first.id, 3)] })))
    expect(links(todaysThreads()!)).toEqual([name(first)])
    expect(earlier()).toBeNull()
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({ bookingId: first.id, save: true })
  })

  /** The stage and the cards of a thread nothing was asked in. */
  const looksNew = () => [
    ...screen.queryAllByRole('heading', { level: 3 }),
    ...within(screen.getByRole('main')).queryAllByRole('button', { name: /Follow-Up|Missing Paper|What Changed/ })
  ]

  it('says when a thread does not load, and never shows it as new', async () => {
    mocks.chats.mockResolvedValue(list({ bookings: [bookingRow(first.id, 0)] }))
    mocks.chat.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ turns: [turn('Booking one')] })
    await open()
    await click(within(todaysThreads()!).getByRole('link'))
    expect(screen.getByRole('alert').textContent).toContain('Could not load this thread.')
    expect(looksNew()).toEqual([])
    await click(screen.getByRole('button', { name: 'Try Again' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(within(log()).getByText('About Booking one')).toBeTruthy()
  })

  it.each(['its turns', 'the list'])('never shows a booking thread as new while %s is on the way', async (what) => {
    const lists = held<ReturnType<typeof list>>()
    const turns = held<{ turns: SavedTurn[] }>()
    if (what === 'the list') mocks.chats.mockImplementation(lists.call)
    else mocks.chats.mockResolvedValue(list({ bookings: [bookingRow(first.id, 0)] }))
    mocks.chat.mockImplementation(turns.call)
    await open()
    if (what === 'the list') {
      fireEvent.keyDown(screen.getByRole('button', { name: 'Thread options for Today' }), { key: 'ArrowDown' })
      await click(screen.getByRole('menuitem', { name: 'Find My Bookings' }))
      fireEvent.change(screen.getByLabelText('Find a booking'), { target: { value: first.id } })
      await act(async () => void fireEvent.keyDown(screen.getByLabelText('Find a booking'), { key: 'Enter' }))
    } else await click(within(todaysThreads()!).getByRole('link'))
    const node = field()
    expect(screen.getByText('Loading Thread')).toBeTruthy()
    expect(looksNew()).toEqual([])
    // Read, and with nothing in it: now it is new.
    if (what === 'the list') await act(async () => lists.resolve[0]!(list()))
    else await act(async () => turns.resolve[0]!({ turns: [] }))
    expect(screen.queryByText('Loading Thread')).toBeNull()
    expect(looksNew().length).toBeGreaterThan(1)
    expect(field()).toBe(node)
  })

  it('keeps the failure and its focus while trying again, then moves focus to the newest turn', async () => {
    mocks.chats.mockResolvedValue(list({ bookings: [bookingRow(first.id, 0)] }))
    const again = held<{ turns: SavedTurn[] }>()
    mocks.chat.mockRejectedValueOnce(new Error('offline')).mockImplementation(again.call)
    await open()
    await click(within(todaysThreads()!).getByRole('link'))
    const button = screen.getByRole('button', { name: 'Try Again' })
    button.focus()
    await click(button)
    expect(document.activeElement).toBe(button)
    expect(button.isConnected).toBe(true)
    await act(async () => again.resolve[0]!({ turns: [turn('Older one'), turn('Newest one')] }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.activeElement!.matches('[data-turn]')).toBe(true)
    expect(document.activeElement!.textContent).toContain('About Newest one')
  })

  it('reads the list again after a 404, so a thread deleted elsewhere opens empty', async () => {
    mocks.chats.mockResolvedValue(list({ bookings: [bookingRow(first.id, 0)] }))
    mocks.chat.mockRejectedValue(Object.assign(new Error('chat not found'), { status: 404 }))
    await open()
    await click(within(todaysThreads()!).getByRole('link'))
    mocks.chats.mockResolvedValue(list())
    await click(screen.getByRole('button', { name: 'Try Again' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(mocks.chat).toHaveBeenCalledTimes(1)
  })

  it('holds each question once when the saved turns are read later, and loses none the server never kept', async () => {
    mocks.chats.mockRejectedValue(new Error('offline'))
    await open()
    expect(screen.getByRole('alert')).toBeTruthy()
    const answer = { type: 'answer', answer: { answer: 'Here it is.', citations: [] } }
    mocks.ask.mockImplementationOnce(async (_input, onEvent) => {
      onEvent(answer)
      onEvent({ type: 'saved' })
    })
    await send('Kept one')
    // The model fails after the server kept the question.
    mocks.ask.mockImplementationOnce(async (_input, onEvent) => {
      onEvent({ type: 'saved' })
      throw new Error('could not check')
    })
    await send('Kept without an answer')
    // Its save fails, so the page holds the only copy.
    mocks.ask.mockImplementationOnce(async (_input, onEvent) => onEvent(answer))
    await send('Never kept')
    mocks.ask.mockImplementationOnce((_input, _onEvent, signal: AbortSignal) => {
      return new Promise((_, fail) => signal.addEventListener('abort', () => fail(new Error('aborted'))))
    })
    await send('Stopped one')
    await click(screen.getByRole('button', { name: 'Stop' }))
    mocks.chats.mockResolvedValue(list({ today: todayRow(3) }))
    mocks.chat.mockResolvedValue({
      turns: [
        turn('Kept one'),
        turn('Kept without an answer', { status: 'failed', answer: '' }),
        turn('Stopped one', { status: 'stopped', answer: '' })
      ]
    })
    await click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try Again' }))
    for (const question of ['Kept one', 'Kept without an answer', 'Never kept', 'Stopped one'])
      expect(within(log()).getAllByText(question)).toHaveLength(1)
  })

  it('draws saved marks, a drawing, and only one line for a withheld turn', async () => {
    mocks.chats.mockResolvedValue(list({ today: todayRow(4) }))
    mocks.chat.mockResolvedValue({
      turns: [
        { id: 'w', withheld: true },
        turn('Stopped one', { status: 'stopped', answer: 'Half' }),
        turn('Failed one', { status: 'failed', answer: '' }),
        turn('Drawn one', {
          status: 'cut_short',
          answer: 'Words. This answer was cut short.',
          blocks: [{ kind: 'buyer_message', bookingId: first.id, en: 'Please send it', ms: 'Sila hantar' }]
        })
      ]
    })
    await open()
    const turns = [...log().querySelectorAll<HTMLElement>('[data-turn]')]
    expect(turns[0]!.textContent).toBe('Question 1This answer names a booking you can no longer open.')
    expect(within(turns[1]!).getByText('Stopped')).toBeTruthy()
    expect(within(turns[2]!).getByText('Failed')).toBeTruthy()
    expect(turns[2]!.textContent).not.toContain('do not hold the answer')
    expect(within(turns[3]!).getByText(/This answer was cut short/)).toBeTruthy()
    expect(within(turns[3]!).getByText(/Please send it/)).toBeTruthy()
  })

  it('opens each proposal in its real state, with buttons only on one still waiting', async () => {
    mocks.chats.mockResolvedValue(list({ today: todayRow(2) }))
    mocks.chat.mockResolvedValue({
      turns: [
        turn('Old one', {
          actions: [card('b', 'approved'), card('c', 'cancelled'), card('d', 'expired'), card('e', 'failed')]
        }),
        turn('New one', { actions: [card('a', 'pending')] })
      ]
    })
    await open()
    const of = (id: string) => screen.getByText(`Call ${id}`).closest<HTMLElement>('[data-proposal]')!
    for (const [id, outcome] of [
      ['b', 'Approved'],
      ['c', 'Dismissed'],
      ['d', 'Expired'],
      ['e', 'Failed']
    ] as const) {
      expect(within(of(id)).getByText(outcome)).toBeTruthy()
      expect(within(of(id)).queryByRole('button')).toBeNull()
    }
    expect(within(of('a')).getByRole('button', { name: /Due/ })).toBeTruthy()
    expect(within(of('a')).getByRole('button', { name: 'Dismiss' })).toBeTruthy()
    await click(within(of('a')).getByRole('button', { name: 'Approve' }))
    expect(mocks.decide).toHaveBeenCalledWith('a', 'approve', REFERENCE_DATE)
    expect(within(of('a')).getByText('Approved')).toBeTruthy()
  })

  it('ends a waiting proposal from before the refresh at the next question', async () => {
    mocks.chats.mockResolvedValue(list({ today: todayRow() }))
    mocks.chat.mockResolvedValue({ turns: [turn('Old one', { actions: [card('a', 'pending')] })] })
    await open()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy()
    await send('Make it Friday')
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })
})

describe('the rail', () => {
  it('lists today’s threads, then the rest under Earlier, ten before Show All', async () => {
    const days = Array.from({ length: 11 }, (_, i) => dayRow(i + 2))
    mocks.chats.mockResolvedValue(
      list({ earlierDays: days, bookings: [bookingRow(first.id, 0), bookingRow(second.id, 1)] })
    )
    mocks.chat.mockResolvedValue({ turns: [turn('Long ago', { actions: [] })] })
    await open()
    expect(links(todaysThreads()!)).toEqual([name(first)])
    expect(screen.getByRole('heading', { name: 'Earlier' })).toBeTruthy()
    const label = (days: number) =>
      new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' })
        .format(ago(days))
        .replace('Sept', 'Sep')
    expect(links(earlier()!)).toHaveLength(10)
    expect(links(earlier()!).slice(0, 2)).toEqual([name(second), label(2)])
    await click(screen.getByRole('button', { name: 'Show All' }))
    expect(links(earlier()!)).toHaveLength(12)
    expect(document.activeElement).toBe(within(earlier()!).getAllByRole('link')[10])

    await click(within(earlier()!).getByRole('link', { name: label(2) }))
    expect(within(log()).getByText('About Long ago')).toBeTruthy()
    expect(screen.queryByLabelText('Ask about your bookings')).toBeNull()
    expect(screen.queryByRole('button', { name: /Try Again|Retry/ })).toBeNull()
    const crumb = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(crumb.textContent).toContain(label(2))
    await click(within(crumb).getByRole('button', { name: 'Today' }))
    expect(field()).toBeTruthy()

    await click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(earlier()).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Earlier' })).toBeNull()
  })

  it('has no Earlier heading with nothing under it', async () => {
    mocks.chats.mockResolvedValue(list({ bookings: [bookingRow(first.id, 0)] }))
    await open()
    expect(screen.queryByRole('heading', { name: 'Earlier' })).toBeNull()
  })

  it('leaves out a thread that holds no question', async () => {
    mocks.chats.mockResolvedValue(
      list({
        today: todayRow(0),
        earlierDays: [{ ...dayRow(1), questionCount: 0 }],
        bookings: [{ ...bookingRow(first.id, 0), questionCount: 0 }]
      })
    )
    await open()
    expect(screen.getByRole('heading', { name: /What do you need/ })).toBeTruthy()
    expect(todaysThreads()).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Earlier' })).toBeNull()
  })

  async function confirmDelete() {
    fireEvent.keyDown(screen.getByRole('button', { name: `Thread options for ${name(first)}` }), { key: 'ArrowDown' })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Thread' }))
    await click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete Thread' }))
  }

  it('deletes on the server first, and keeps the thread when that fails', async () => {
    mocks.chats.mockResolvedValue(list({ bookings: [bookingRow(first.id, 0)] }))
    mocks.deleteChat.mockRejectedValueOnce(Object.assign(new Error('no'), { status: 500 }))
    await open()
    await confirmDelete()
    expect(mocks.error).toHaveBeenCalledWith('Could Not Delete The Thread. Try Again.')
    expect(links(todaysThreads()!)).toEqual([name(first)])
    await confirmDelete()
    expect(mocks.deleteChat).toHaveBeenLastCalledWith(`c-${first.id}`)
    expect(todaysThreads()).toBeNull()
  })
})

describe('whose threads', () => {
  it.each(['profile switch', 'sign-out'])('drops a list that arrives after a %s', async (how) => {
    const lists = held<ReturnType<typeof list>>()
    mocks.chats.mockImplementationOnce(lists.call)
    await open()
    if (how === 'profile switch') act(() => setProfile(manager))
    else {
      fireEvent.keyDown(screen.getByRole('button', { name: new RegExp(nurul.name) }), { key: 'ArrowDown' })
      await click(screen.getByRole('menuitem', { name: 'Sign Out' }))
      // Nothing is read again while signed out, which would open a session once more.
      expect(mocks.chats).toHaveBeenCalledTimes(1)
    }
    await act(async () => lists.resolve[0]!(list({ today: todayRow(), bookings: [bookingRow(first.id, 0)] })))
    if (how === 'sign-out') await act(async () => go('/ai'))
    expect(screen.queryByRole('list', { name: 'Booking threads' })).toBeNull()
    expect(mocks.chat).not.toHaveBeenCalled()
  })

  it('drops saved turns that arrive after a profile switch', async () => {
    const turns = held<{ turns: SavedTurn[] }>()
    mocks.chats.mockResolvedValueOnce(list({ today: todayRow() }))
    mocks.chat.mockImplementationOnce(turns.call)
    await open()
    await act(async () => setProfile(manager))
    await act(async () => turns.resolve[0]!({ turns: [turn('Theirs')] }))
    expect(screen.queryByText('About Theirs')).toBeNull()
  })

  it('saves from the Ask window into Today', async () => {
    mocks.chats.mockResolvedValueOnce(list())
    render(
      <MemoryRouter>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <Dialog open>
              <DialogContent>
                <AskPanel onNavigate={() => {}} initialQuestion="What is stuck?" />
              </DialogContent>
            </Dialog>
          </ChatProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    await waitFor(() => expect(mocks.ask).toHaveBeenCalled())
    expect(mocks.ask.mock.calls[0]![0].save).toBe(true)
    expect(mocks.chats).toHaveBeenCalledTimes(1)
  })

  it('lists a thread Ask started only once it was asked in or opened', async () => {
    mocks.chats.mockResolvedValue(list())
    const window = (bookingId: string) => (
      <Dialog open>
        <DialogContent>
          <AskPanel onNavigate={() => {}} bookingId={bookingId} />
        </DialogContent>
      </Dialog>
    )
    const at = (body: ReactNode) => (
      <MemoryRouter initialEntries={['/ai']}>
        <PersonaProvider initialPersona="sales-admin">
          <ThemeProvider>
            <ChatProvider>{body}</ChatProvider>
          </ThemeProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    const view = render(at(window(first.id)))
    await screen.findByLabelText('Ask about your bookings')
    view.rerender(at(<App />))
    await screen.findByRole('heading', { name: 'Mortar AI' })
    expect(todaysThreads()).toBeNull()
    view.rerender(at(window(first.id)))
    fireEvent.change(field(), { target: { value: 'Which papers are missing?' } })
    await click(screen.getByRole('button', { name: 'Ask' }))
    view.rerender(at(<App />))
    await waitFor(() => expect(links(todaysThreads()!)).toHaveLength(1))
    // Open In Mortar AI lists one that was never asked in.
    view.rerender(at(window(second.id)))
    await click(await screen.findByRole('button', { name: 'Open In Mortar AI' }))
    view.rerender(at(<App />))
    await waitFor(() => expect(links(todaysThreads()!)).toHaveLength(2))
  })
})

describe('midnight in Malaysia', () => {
  it('never puts turns read for the old day into the new Today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-22T23:59:00+08:00'))
    mocks.chats.mockResolvedValue(list({ today: todayRow() }))
    const slow = held<{ turns: SavedTurn[] }>()
    mocks.chat.mockImplementation(slow.call)
    await open()
    vi.setSystemTime(new Date('2026-12-23T00:01:00+08:00'))
    await send('New day')
    await act(async () => slow.resolve[0]!({ turns: [turn('Yesterday one')] }))
    expect(within(log()).queryByText('Yesterday one')).toBeNull()
    expect(within(log()).getByText('Here it is.')).toBeTruthy()
  })

  it('starts a new Today at the next question and moves the old one under Earlier', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-22T23:59:00+08:00'))
    mocks.chats.mockResolvedValue(list({ today: todayRow() }))
    mocks.chat.mockResolvedValue({ turns: [turn('Yesterday one'), turn('Yesterday two')] })
    await open()
    expect(earlier()).toBeNull()
    // Back from the dashboard, the page opens over the turns already there.
    await act(async () => go('/chase?midnight'))
    await act(async () => go('/ai'))
    vi.setSystemTime(new Date('2026-12-23T00:01:00+08:00'))
    const node = field()
    await send('New day')
    expect(field()).toBe(node)
    expect(within(log()).queryByText('Yesterday one')).toBeNull()
    expect(within(log()).getByRole('heading', { name: 'Question 1' })).toBeTruthy()
    expect(said()).toBe('Here it is.')
    expect(links(earlier()!)).toEqual(['22 Dec'])
    await click(within(earlier()!).getByRole('link'))
    expect(within(log()).getByText('Yesterday one')).toBeTruthy()
  })
})

describe('threads that Today asks', () => {
  const asked = (bookingId: string, status: 'waiting' | 'answered' | 'failed', answer = '') => ({
    kind: 'thread_ask' as const,
    bookingId,
    question: 'What is missing?',
    answer,
    status,
    drawnAt: new Date().toISOString()
  })
  const cards = () => screen.queryAllByRole('region', { name: /^Thread For/ })
  /** Sends a question on Today whose events the test gives one by one. */
  const asking = async () => {
    let emit!: (event: unknown) => void
    let end!: () => void
    mocks.ask.mockImplementationOnce((_input, onEvent, signal: AbortSignal) => {
      emit = onEvent
      return new Promise<void>((resolve, reject) => {
        end = resolve
        signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')))
      })
    })
    await send('Ask the threads')
    return { emit: (event: unknown) => act(async () => emit(event)), end: () => act(async () => end()) }
  }

  it('a card waits with its question, takes its answer, and the thread it asked holds the new turn', async () => {
    mocks.chats.mockResolvedValue(list({ bookings: [bookingRow(first.id, 0)] }))
    mocks.chat.mockResolvedValue({ turns: [turn('Old one')] })
    await open()
    // The first booking's thread is here already. The second has none.
    await click(within(todaysThreads()!).getByRole('link'))
    expect(within(log()).getByText('About Old one')).toBeTruthy()
    await click(within(screen.getByRole('main')).getByRole('button', { name: 'Today' }))

    const { emit, end } = await asking()
    await emit({ type: 'block', block: asked(first.id, 'waiting') })
    await emit({ type: 'block', block: asked(second.id, 'waiting') })
    expect(cards().map((c) => c.textContent)).toEqual([
      `${name(first)}Open ThreadWhat is missing?Answering`,
      `${name(second)}Open ThreadWhat is missing?Answering`
    ])

    mocks.chats.mockResolvedValue(
      list({ bookings: [{ ...bookingRow(first.id, 0), questionCount: 2 }, bookingRow(second.id, 0)] })
    )
    mocks.chat.mockResolvedValue({ turns: [turn('Old one'), turn('What is missing?', { answer: 'A payslip.' })] })
    await emit({ type: 'block', block: asked(first.id, 'answered', `**A payslip** on ${first.id}.`) })
    await emit({ type: 'block', block: asked(second.id, 'failed') })
    expect(cards()).toHaveLength(2)
    expect(within(cards()[0]!).getByText('A payslip').tagName).toBe('STRONG')
    expect(within(cards()[0]!).getByRole('link').getAttribute('href')).toBe(`/bookings/${first.id}`)
    expect(cards()[1]!.textContent).toContain('Could Not Answer')
    await emit({ type: 'answer', answer: { answer: 'One is short.', citations: [] } })
    await end()
    expect(said()).toContain(`The thread for ${first.id} answered.`)
    // The thread nobody opened here is listed now too.
    expect(links(todaysThreads()!).sort()).toEqual([name(first), name(second)].sort())

    await click(within(cards()[0]!).getByRole('button', { name: `Open Thread, ${first.buyer.name}` }))
    expect(within(log()).getByText('A payslip.')).toBeTruthy()
    expect(within(log()).getAllByText('About Old one')).toHaveLength(1)
  })

  it('Stop takes the waiting card away, and the thread is read again for the turn it kept', async () => {
    await open()
    const { emit } = await asking()
    await emit({ type: 'block', block: asked(first.id, 'waiting') })
    mocks.chats.mockResolvedValue(list({ bookings: [bookingRow(first.id, 0)] }))
    await click(screen.getByRole('button', { name: 'Stop' }))
    expect(cards()).toEqual([])
    await waitFor(() => expect(links(todaysThreads()!)).toEqual([name(first)]), { timeout: 3000 })
  })

  it('a thread that cannot be read again offers Try Again and doubles nothing', async () => {
    mocks.chats.mockResolvedValue(list({ bookings: [bookingRow(first.id, 0)] }))
    mocks.chat.mockResolvedValue({ turns: [turn('Old one')] })
    await open()
    await click(within(todaysThreads()!).getByRole('link'))
    await click(within(screen.getByRole('main')).getByRole('button', { name: 'Today' }))
    const { emit, end } = await asking()
    mocks.chat.mockRejectedValueOnce(new Error('offline'))
    await emit({ type: 'block', block: asked(first.id, 'answered', 'A payslip.') })
    await emit({ type: 'answer', answer: { answer: 'Done.', citations: [] } })
    await end()
    await click(within(todaysThreads()!).getByRole('link'))
    expect(screen.getByText('Could not load this thread.')).toBeTruthy()
    await click(screen.getByRole('button', { name: 'Try Again' }))
    expect(within(log()).getAllByText('About Old one')).toHaveLength(1)
  })

  it('the card comes back after a refresh and opens the thread', async () => {
    mocks.chats.mockResolvedValue(list({ today: todayRow() }))
    mocks.chat.mockResolvedValue({ turns: [turn('Ask', { blocks: [asked(first.id, 'answered', 'A payslip.')] })] })
    await open()
    expect(cards()[0]!.textContent).toContain('A payslip.')
    await click(within(cards()[0]!).getByRole('button', { name: /^Open Thread/ }))
    expect(within(screen.getByRole('main')).getByRole('navigation', { name: 'Breadcrumb' }).textContent).toContain(
      first.buyer.name
    )
  })
})
