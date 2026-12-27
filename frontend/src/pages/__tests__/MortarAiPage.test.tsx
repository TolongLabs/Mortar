import { useEffect, type ReactNode } from 'react'
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot, Task } from '@mortar/core'
import {
  bookingJourney,
  bookingOpening,
  buildAskContext,
  canAccessBooking,
  DEFAULT_PROJECT_SETTINGS,
  DEFAULT_SEED,
  DEMO_PROFILES,
  generate,
  REFERENCE_DATE,
  STORIES,
  summarizeCases,
  todayInMalaysia
} from '@mortar/core'
import { App } from '@/App'
import { ChatProvider } from '@/components/brain/ChatProvider'
import { AskPanel } from '@/components/brain/AskPanel'
import type { ChatSessions } from '@/components/brain/chatSessions'
import { useChatStore } from '@/components/brain/chatStore'
import { JourneyLine } from '@/components/case-v2/JourneyLine'
import { DemoDataCard } from '@/components/settings/DemoDataCard'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider, usePersona } from '@/lib/persona'

// The announcement for screen readers repeats the answer; these queries are about what is on screen.
configure({ defaultIgnore: 'script, style, [data-announcer]' })

const mocks = vi.hoisted(() => ({
  ask: vi.fn(),
  decide: vi.fn(),
  refresh: vi.fn(),
  importBookings: vi.fn(),
  signOut: vi.fn(),
  deleteDemoData: vi.fn(),
  brief: vi.fn(),
  chats: vi.fn(),
  chat: vi.fn(),
  deleteChat: vi.fn(),
  snapshot: { current: null as unknown },
  error: { current: null as string | null }
}))

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({
    snapshot: mocks.snapshot.current,
    loading: false,
    error: mocks.error.current,
    refresh: mocks.refresh,
    refreshQuietly: mocks.refresh
  }),
  useCases: () => {
    const s = mocks.snapshot.current as Snapshot
    return s ? summarizeCases(s, s.meta.referenceDate) : []
  }
}))
vi.mock('@/lib/api', async (actual) => ({
  ...(await actual<typeof import('@/lib/api')>()),
  fetchInventory: async () => ({ held: [] }),
  fetchProjectSettings: async () => ({ settings: DEFAULT_PROJECT_SETTINGS }),
  importBookings: mocks.importBookings,
  askAssistantStream: mocks.ask,
  decideAssistantAction: mocks.decide,
  deleteDemoData: mocks.deleteDemoData,
  fetchTellContext: () => new Promise(() => {}),
  fetchBrief: mocks.brief,
  fetchChats: mocks.chats,
  fetchChat: mocks.chat,
  deleteChat: mocks.deleteChat
}))
vi.mock('@/lib/session', async (actual) => ({
  ...(await actual<typeof import('@/lib/session')>()),
  signOut: mocks.signOut
}))
// The dashboard screen is not under test; only the way to it and back.
vi.mock('@/pages/ChasePage', () => ({ ChasePage: () => <p>Today Screen</p> }))

const base: Snapshot = {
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

const action = (id: string, expiresIn = 600_000) => ({
  id,
  bookingId: 'BK-9001',
  summary: `Call ${id}`,
  title: `Call ${id}`,
  expiresAt: new Date(Date.now() + expiresIn).toISOString()
})

type OnEvent = (event: unknown) => void
const answers =
  (text: string, actions: ReturnType<typeof action>[] = [], citations: string[] = []) =>
  async (_input: unknown, onEvent: OnEvent) => {
    // The network never answers in the same tick, so the question is drawn first.
    await null
    for (const a of actions) onEvent({ type: 'action', action: a })
    onEvent({ type: 'answer', answer: { answer: text, citations } })
  }

let go: ReturnType<typeof useNavigate>
let setProfile: ReturnType<typeof usePersona>['setProfile']
let remember: ChatSessions['rememberDashboard']
function Probe() {
  const navigate = useNavigate()
  const persona = usePersona()
  const chats = useChatStore()!
  useEffect(() => {
    go = navigate
    setProfile = persona.setProfile
    remember = chats.rememberDashboard
  })
  return <output data-testid="location">{useLocation().pathname}</output>
}

let reads = 0
/** Renders the sidebar and the page once more, over the mocked snapshot as it is now. */
const readAgain = () => act(() => remember(`/chase?read=${reads++}`))

/** Renders, and lets the saved threads arrive. */
async function open(path = '/ai', beside: ReactNode = null) {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <App />
            <Probe />
            {beside}
          </ChatProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
  await act(async () => {})
  return view
}

const at = () => screen.getByTestId('location').textContent
const field = () => screen.getByLabelText('Ask about your bookings') as HTMLTextAreaElement
function send(question: string) {
  fireEvent.change(field(), { target: { value: question } })
  fireEvent.keyDown(field(), { key: 'Enter' })
}
const thread = () => screen.getByRole('log', { name: 'Chat with Mortar AI' })
const todayDots = () => screen.getByRole('button', { name: 'Thread options for Today' })
/** Opens the picker from Today's three dots. */
function findBookings() {
  fireEvent.keyDown(todayDots(), { key: 'ArrowDown' })
  fireEvent.click(screen.getByRole('menuitem', { name: 'Find My Bookings' }))
}

/** Waits for an answer's words, and for its turn to end: the words show just before it, the cards and Send with it. */
async function answered(text: string) {
  await screen.findByText(text)
  await waitFor(() => expect(screen.getByRole('log').getAttribute('aria-busy')).toBe('false'))
}

beforeEach(() => {
  localStorage.clear()
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {}
  }) as unknown as typeof window.matchMedia
  mocks.snapshot.current = base
  mocks.error.current = null
  mocks.ask.mockReset().mockImplementation(answers('Here it is.'))
  mocks.decide.mockReset().mockResolvedValue({})
  mocks.importBookings.mockReset().mockResolvedValue({ importId: 'chat-1', bookings: [{ id: 'BK-9912' }] })
  mocks.refresh.mockReset().mockResolvedValue(undefined)
  mocks.signOut.mockReset().mockResolvedValue(undefined)
  mocks.deleteDemoData.mockReset().mockResolvedValue({ ok: true })
  mocks.brief.mockReset().mockResolvedValue({ ready: [], first: false, rows: [] })
  mocks.chats.mockReset().mockResolvedValue({ today: null, earlierDays: [], bookings: [] })
  mocks.chat.mockReset().mockResolvedValue({ turns: [] })
  mocks.deleteChat.mockReset().mockResolvedValue({ ok: true })
})

describe('Mortar AI route', () => {
  it.each(['sales-admin', 'manager'] as const)(
    'opens a blank form from Today for %s without replacing a draft',
    async (persona) => {
      await open()
      if (persona === 'manager') await act(async () => setProfile(DEMO_PROFILES.find((p) => p.persona === persona)!))
      fireEvent.change(field(), { target: { value: 'What needs me today?' } })
      const dots = todayDots()
      fireEvent.keyDown(dots, { key: 'ArrowDown' })
      fireEvent.click(screen.getByRole('menuitem', { name: 'Add Booking' }))
      const dialog = await screen.findByRole('dialog', { name: 'Review New Booking' })
      expect(within(dialog).getByLabelText('Buyer Name')).toHaveProperty('value', '')
      expect(within(dialog).getByLabelText('Unit')).toHaveProperty('value', '')
      expect(within(dialog).getByRole('button', { name: 'Create Booking' })).toHaveProperty('disabled', true)
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(document.activeElement).toBe(dots))
      expect(field().value).toBe('What needs me today?')
      expect(mocks.ask).not.toHaveBeenCalled()
      expect(mocks.importBookings).not.toHaveBeenCalled()
    }
  )

  it.each(['loan-admin', 'legal-admin'] as const)('hides Add Booking from %s', async (persona) => {
    await open()
    await act(async () => setProfile(DEMO_PROFILES.find((p) => p.persona === persona)!))
    fireEvent.keyDown(todayDots(), { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Find My Bookings' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'Add Booking' })).toBeNull()
  })

  it('opens a local review for an explicit booking request without sending or saving', async () => {
    await open()
    send('Create a booking for Gin')
    const review = await screen.findByRole('dialog', { name: 'Review New Booking' })
    expect(within(review).getByLabelText('Buyer Name')).toHaveProperty('value', 'Gin')
    expect(mocks.ask).not.toHaveBeenCalled()
    expect(mocks.importBookings).not.toHaveBeenCalled()
  })

  it('asks before reviewing pasted booking details and writes only after confirmation', async () => {
    mocks.snapshot.current = { ...base, meta: { ...base.meta, referenceDate: '2026-12-28' } }
    await open()
    send('Unit A-18-06\nBuyer Gin\nPrice RM 480,000\nBooked 24/12/2026\nIncome RM 8,200')
    await screen.findByRole('heading', { name: /^Do You Want To Create A New Booking\?$/i })
    expect(screen.queryByRole('button', { name: 'Create Booking' })).toBeNull()
    expect(mocks.importBookings).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Review Booking' }))
    const review = await screen.findByRole('dialog', { name: 'Review New Booking' })
    expect(within(review).getByLabelText('Unit')).toHaveProperty('value', 'A-18-06')
    const create = within(review).getByRole('button', { name: 'Create Booking' })
    await waitFor(() => expect(create).toHaveProperty('disabled', false))
    expect(mocks.importBookings).not.toHaveBeenCalled()
    fireEvent.click(create)
    expect(await screen.findByRole('link', { name: 'Open BK-9912' })).toBeTruthy()
    expect(mocks.importBookings).toHaveBeenCalledTimes(1)
    expect(mocks.ask).not.toHaveBeenCalled()
  })

  it('sends /app to /ai', async () => {
    await open('/app')
    await waitFor(() => expect(at()).toBe('/ai'))
    expect(screen.getByRole('heading', { level: 1, name: 'Mortar AI' })).toBeTruthy()
  })

  it('sends a sign-in to /ai', async () => {
    await open('/sign-in')
    fireEvent.click(screen.getByRole('button', { name: /^Continue As/ }))
    await waitFor(() => expect(at()).toBe('/ai'))
  })

  it('switches to the dashboard and back to the same chat and dashboard page', async () => {
    await open()
    send('What is stuck?')
    await answered('Here it is.')
    expect(screen.getByText('Here it is.')).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
    expect(at()).toBe('/chase')
    fireEvent.click(screen.getByRole('link', { name: 'Mortar AI' }))
    expect(at()).toBe('/ai')
    expect(within(thread()).getByText('What is stuck?')).toBeTruthy()
    expect(within(thread()).getByText('Here it is.')).toBeTruthy()
  })
})

describe('the same thread in Mortar AI and in Ask', () => {
  const ask = () => screen.getByRole('dialog', { name: 'Ask Mortar AI' })
  const openAsk = async () => {
    await act(async () => void fireEvent.keyDown(window, { key: 'k', ctrlKey: true }))
    return ask()
  }
  const closeAsk = async () => {
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ask Mortar AI' })).toBeNull())
  }
  /** Every question that can be pressed. */
  const offered = (scope: HTMLElement) =>
    [
      ...scope.querySelectorAll<HTMLElement>(
        'form ~ * button, [data-thread] button, [data-tour="ai-thread-opening"] button'
      )
    ]
      .map((b) => b.textContent!)
      .filter((text) => /\?$|^(Write|Add) A/.test(text))

  it('offers the same questions before the first one, on Today and on a booking', async () => {
    await open('/chase')
    const today = offered(await openAsk())
    await closeAsk()
    act(() => go('/ai'))
    const cards = screen.getAllByRole('button').map((b) => b.textContent!)
    expect(today).toHaveLength(3)
    expect(cards.filter((text) => text.endsWith('?'))).toEqual(today)

    act(() => go('/bookings/BK-9001'))
    const { questions } = bookingOpening(buildAskContext(base), 'BK-9001')
    expect(questions.length).toBeGreaterThan(0)
    expect(offered(await openAsk())).toEqual(questions.map((q) => q.label))
  })
})

describe('the dashboard page the person was last on', () => {
  const sent = () => mocks.ask.mock.calls.map((call) => (call[0] as { page?: unknown }).page)
  const ask = async (question: string) => {
    send(question)
    await waitFor(() => expect(thread().getAttribute('aria-busy')).toBe('false'))
  }
  const without = (label: string) => screen.queryByRole('button', { name: `Ask Without ${label}` })

  it('goes with a question once there is one, and can be left out of the next question only', async () => {
    await open()
    await ask('Before any page')
    act(() => remember('/forecast?report=lost'))
    expect(screen.getByText('Forecast')).toBeTruthy()
    await ask('With it')
    fireEvent.click(without('Forecast')!)
    expect(without('Forecast')).toBeNull()
    expect(document.activeElement).toBe(field())
    await ask('Without it')
    await ask('With it again')
    const forecast = { name: 'Forecast', from: 'dashboard' }
    expect(sent()).toEqual([undefined, forecast, undefined, forecast])
  })

  it('names the booking of a case, and leaves out a page or a booking the role cannot open', async () => {
    await open()
    act(() => remember('/bookings/BK-9001'))
    await ask('This one')
    for (const closed of ['/team', '/bookings/BK-0404', '/nowhere']) {
      act(() => remember(closed))
      await ask(closed)
    }
    expect(sent()).toEqual([{ name: 'Case', bookingId: 'BK-9001', from: 'dashboard' }, undefined, undefined, undefined])
  })

  it('is the page still on screen when the role changes there', async () => {
    await open('/forecast')
    await act(async () => setProfile(DEMO_PROFILES.find((p) => p.id === 'manager')!))
    await act(async () => go('/ai'))
    expect(without('Forecast')).toBeTruthy()
  })

  it('is forgotten on a profile switch and on sign-out', async () => {
    await open()
    act(() => remember('/forecast'))
    expect(without('Forecast')).toBeTruthy()
    await act(async () => setProfile(DEMO_PROFILES.find((p) => p.id === 'manager')!))
    expect(without('Forecast')).toBeNull()

    act(() => remember('/forecast'))
    expect(without('Forecast')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('button', { name: /Open profile menu/ }), { key: 'ArrowDown' })
    await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Sign Out' })))
    await act(async () => go('/ai'))
    expect(without('Forecast')).toBeNull()
  })

  it('is not sent from the Guided Tour’s own chats', async () => {
    render(
      <MemoryRouter initialEntries={['/ai']}>
        <ThemeProvider>
          <PersonaProvider initialPersona="sales-admin">
            <ChatProvider saved={false}>
              <App />
              <Probe />
            </ChatProvider>
          </PersonaProvider>
        </ThemeProvider>
      </MemoryRouter>
    )
    act(() => remember('/forecast'))
    await ask('In the tour')
    expect(sent()).toEqual([undefined])
  })
})

describe('Mortar AI announcements', () => {
  it('announces a new answer, and does not read it out again on coming back', async () => {
    await open()
    const said = () => thread().querySelector('[data-announcer]')!.textContent
    send('What is stuck?')
    await waitFor(() => expect(said()).toBe('Here it is.'))
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
    fireEvent.click(screen.getByRole('link', { name: 'Mortar AI' }))
    expect(said()).toBe('')
  })
})

describe('Mortar AI queue', () => {
  const task: Task = {
    id: 'TK-1',
    bookingId: 'BK-9001',
    action: 'call_buyer',
    title: 'Call The Banker',
    ownerRole: 'sales_admin',
    ownerName: DEMO_PROFILES.find((p) => p.id === 'sales-nurul-aina')!.name,
    dueOn: '2030-01-01',
    status: 'open',
    origin: 'staff',
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: null
  }

  it('shows the person their cards, and suggested questions under them', async () => {
    mocks.snapshot.current = { ...base, tasks: [task] }
    await open()
    // The card shows its first rows, and its title opens them all.
    expect(within(queue()).getAllByRole('listitem')).toHaveLength(3)
    openLists()
    expect(within(lists()!).getByRole('button', { name: /Call The Banker/ })).toBeTruthy()
    expect(screen.queryByText('Nothing to act on today.')).toBeNull()
    fireEvent.keyDown(lists()!, { key: 'Escape' })
    await waitFor(() => expect(lists()).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'What Needs Me Today?' }))
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({ question: 'What Needs Me Today?' })
    expect(mocks.ask.mock.calls[0]![0].about).toBeUndefined()
  })

  it('starts a chat in the booking’s own thread from a row, and never leaves the page', async () => {
    mocks.snapshot.current = { ...base, tasks: [task] }
    await open()
    openLists()
    const buyer = base.bookings.find((b) => b.id === 'BK-9001')!.buyer.name
    await act(async () => fireEvent.click(within(lists()!).getByRole('button', { name: /Call The Banker/ })))
    expect(mocks.ask).toHaveBeenCalledTimes(1)
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({
      question: `What is next for ${buyer}?`,
      bookingId: 'BK-9001',
      about: { kind: 'next_step', bookingId: 'BK-9001' }
    })
    expect(at()).toBe('/ai')
    expect(lists()).toBeNull()
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent).toContain(buyer)
    expect(within(thread()).getByText(`What is next for ${buyer}?`)).toBeTruthy()
    // The row went away with its pane, so the keyboard carries on from the answer.
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })

  it('asks a row next when its thread is still answering, once however often it is pressed', async () => {
    mocks.snapshot.current = { ...base, tasks: [task] }
    let finish = () => {}
    mocks.ask.mockImplementationOnce(
      (_input: unknown, onEvent: (e: unknown) => void) =>
        new Promise<void>((resolve) => {
          finish = () => {
            onEvent({ type: 'answer', answer: { answer: 'The first one.', citations: [] } })
            resolve()
          }
        })
    )
    const buyer = base.bookings.find((b) => b.id === 'BK-9001')!.buyer.name
    const today = () => fireEvent.click(screen.getByRole('link', { name: 'Today' }))
    const press = async () => {
      today()
      openLists()
      await act(async () => fireEvent.click(within(lists()!).getByRole('button', { name: /Call The Banker/ })))
    }
    await open()
    findBookings()
    fireEvent.click(
      within(screen.getByRole('list', { name: 'Bookings' })).getByRole('button', { name: new RegExp(buyer) })
    )
    send('Anything else?')
    await press()
    await press()
    expect(mocks.ask).toHaveBeenCalledTimes(1)
    expect(screen.getByText(`Asking Next: What is next for ${buyer}?`)).toBeTruthy()
    await act(async () => finish())
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(2))
    expect(mocks.ask.mock.calls[1]![0]).toMatchObject({ about: { kind: 'next_step', bookingId: 'BK-9001' } })
    await answered('Here it is.')
    expect(screen.queryByText(/^Asking Next/)).toBeNull()
    expect(mocks.ask).toHaveBeenCalledTimes(2)
  })

  it('does not ask again for the row it is answering', async () => {
    mocks.snapshot.current = { ...base, tasks: [task] }
    let finish = () => {}
    mocks.ask.mockImplementationOnce(
      (_input: unknown, onEvent: (e: unknown) => void) =>
        new Promise<void>((resolve) => {
          finish = () => {
            onEvent({ type: 'answer', answer: { answer: 'The first one.', citations: [] } })
            resolve()
          }
        })
    )
    const press = async () => {
      openLists()
      await act(async () => fireEvent.click(within(lists()!).getByRole('button', { name: /Call The Banker/ })))
    }
    await open()
    await press()
    fireEvent.click(screen.getByRole('link', { name: 'Today' }))
    await press()
    expect(screen.queryByText(/^Asking Next/)).toBeNull()
    await act(async () => finish())
    await answered('The first one.')
    expect(mocks.ask).toHaveBeenCalledTimes(1)
  })

  it('asks as the row again after a stop, whose drawing stays', async () => {
    mocks.snapshot.current = { ...base, tasks: [task] }
    const about = { kind: 'next_step', bookingId: 'BK-9001' }
    mocks.ask.mockImplementationOnce(
      (_input: unknown, onEvent: (e: unknown) => void, signal: AbortSignal) =>
        new Promise<void>((_, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')))
          onEvent({
            type: 'block',
            block: {
              ...about,
              why: 'Buyer is doubting',
              whyKind: 'buyer_doubt',
              channel: 'call',
              sentence: 'Call the buyer today.',
              say: null,
              waited: null,
              steps: [],
              closed: null,
              drawnAt: '2026-12-17T10:00:00+08:00'
            }
          })
        })
    )
    await open()
    openLists()
    await act(async () => fireEvent.click(within(lists()!).getByRole('button', { name: /Call The Banker/ })))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Stop' })))
    expect(within(thread()).getByText('Stopped')).toBeTruthy()
    expect(within(thread()).getByText('Call the buyer today.')).toBeTruthy()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try Again' })))
    expect(mocks.ask.mock.calls[1]![0]).toMatchObject({ about })
  })

  it('says a row was settled when the server no longer has it, and keeps the thread', async () => {
    mocks.snapshot.current = { ...base, tasks: [task] }
    mocks.ask.mockRejectedValue(Object.assign(new Error('Not found'), { status: 404 }))
    await open()
    openLists()
    await act(async () => fireEvent.click(within(lists()!).getByRole('button', { name: /Call The Banker/ })))
    expect(within(thread()).getByText('This is no longer waiting for you.')).toBeTruthy()
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeTruthy()
    expect(screen.queryByText('Counted From Your Bookings')).toBeNull()
  })

  it('says calmly when there is nothing to do', async () => {
    mocks.snapshot.current = { ...base, bookings: [], applications: [], events: [], messages: [] }
    await open()
    expect(screen.getByText('Nothing to act on today.')).toBeTruthy()
  })
})

describe('Mortar AI on a phone and without data', () => {
  it('offers another try when the bookings do not load', async () => {
    mocks.snapshot.current = null
    mocks.error.current = 'offline'
    await open()
    mocks.refresh.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })

  it('keeps the rail behind a menu button, which closes on Today', async () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {}
    }) as unknown as typeof window.matchMedia
    await open()
    expect(screen.queryByRole('link', { name: 'Today' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    fireEvent.click(await screen.findByRole('link', { name: 'Today' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Today' })).toBeNull())
  })
})

const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
const queue = () => screen.getByRole('region', { name: 'Needs You Today' })
const chips = () => screen.queryAllByRole('button', { name: /\?$/ })
/** The sheet that holds every row, opened here from the card's own title. */
const lists = () => screen.queryByRole('dialog', { name: 'Side Panel' })
/** The same lists beside a started chat, and the button that opens and closes them. */
const pane = () => screen.queryByRole('complementary', { name: 'Side Panel' })
const control = () => screen.getByRole('button', { name: /^Side Panel/ })
const openLists = () => fireEvent.click(within(queue()).getByRole('button', { name: /^Needs You Today/ }))
/** The page renders once more over the mocked snapshot. */

describe('Mortar AI opening', () => {
  it('shows Today only: no New Chat and no past chats', async () => {
    await open()
    send('What is stuck?')
    await answered('Here it is.')
    expect(screen.queryByRole('button', { name: 'New Chat' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Past chats' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Today' }).getAttribute('aria-current')).toBe('page')
  })

  it('opens on the heading, the composer, three questions, then the queue', async () => {
    await open()
    const heading = screen.getByRole('heading', { level: 2, name: 'What do you need, Nurul?' })
    expect(chips()).toHaveLength(3)
    expect(before(heading, field())).toBe(true)
    expect(before(field(), chips()[0]!)).toBe(true)
    expect(before(chips()[2]!, queue())).toBe(true)
    expect(screen.queryByText('Try Asking')).toBeNull()
  })

  it.each(DEMO_PROFILES.map((p) => p.id))('offers What Needs Me Today? to %s', async (id) => {
    await open()
    // The questions wait until that profile's saved Today was looked for.
    await act(async () => setProfile(DEMO_PROFILES.find((p) => p.id === id)!))
    expect(screen.getByRole('button', { name: 'What Needs Me Today?' })).toBeTruthy()
  })

  it('keeps the same composer on the first question, with its focus', async () => {
    await open()
    const before_ = field()
    before_.focus()
    send('What is stuck?')
    fireEvent.change(field(), { target: { value: 'Next one' } })
    await answered('Here it is.')
    expect(field()).toBe(before_)
    expect(document.activeElement).toBe(before_)
    expect(field().value).toBe('Next one')
    expect(screen.queryByRole('heading', { name: /What do you need/ })).toBeNull()
    expect(before(thread(), field())).toBe(true)
    expect(chips()).toHaveLength(0)
  })

  it('leaves a half-typed question alone when a suggested one is pressed', async () => {
    await open()
    fireEvent.change(field(), { target: { value: 'Half typed' } })
    fireEvent.click(screen.getByRole('button', { name: 'What Needs Me Today?' }))
    await answered('Here it is.')
    expect(field().value).toBe('Half typed')
    expect(mocks.ask).toHaveBeenCalledTimes(1)
  })

  it('offers the Guided Tour', async () => {
    await open()
    expect(screen.getByRole('button', { name: 'Take A Guided Tour' })).toBeTruthy()
  })
})

describe('Mortar AI sidebar', () => {
  const aside = () => screen.getByRole('complementary', { name: 'Sidebar' })
  const inert = (el: Element) => el.closest('[inert]') !== null

  it('collapses to one button that goes to the dashboard, and stores it for both views', async () => {
    await open()
    expect(inert(screen.getByRole('link', { name: 'Go To Dashboard' }))).toBe(true)
    const today = screen.getByRole('link', { name: 'Today' })
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(aside().getAttribute('data-state')).toBe('collapsed')
    expect(localStorage.getItem('mortar.sidebar.collapsed')).toBe('1')
    expect(inert(screen.getByRole('navigation', { name: 'Switch view' }))).toBe(true)
    // The same element, so its width moves with the rail.
    expect(screen.getByRole('link', { name: 'Today' })).toBe(today)
    const go = screen.getByRole('link', { name: 'Go To Dashboard' })
    expect(inert(go)).toBe(false)
    fireEvent.click(go)
    expect(at()).toBe('/chase')
  })

  it('opens collapsed when the stored value says so', async () => {
    localStorage.setItem('mortar.sidebar.collapsed', '1')
    await open()
    expect(aside().getAttribute('data-state')).toBe('collapsed')
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeTruthy()
  })
})

describe('Mortar AI search', () => {
  const search = () => screen.getByRole('button', { name: 'Search bookings' })
  const dialog = () => screen.queryByRole('dialog', { name: 'Find A Booking' })
  const slash = (target: Element) => fireEvent.keyDown(target, { key: '/' })

  it('sits between the switch and Today, and opens the picked booking', async () => {
    await open()
    expect(before(screen.getByRole('navigation', { name: 'Switch view' }), search())).toBe(true)
    expect(before(search(), screen.getByRole('link', { name: 'Today' }))).toBe(true)
    fireEvent.click(search())
    fireEvent.click(within(dialog()!).getByRole('button', { name: /BK-9001/ }))
    expect(at()).toBe('/bookings/BK-9001')
  })

  it('finds only bookings the person may open', async () => {
    mocks.snapshot.current = { ...base, bookings: base.bookings.filter((b) => b.id !== 'BK-9002') }
    await open()
    fireEvent.click(search())
    const query = screen.getByLabelText('Unit, booking ID or buyer')
    fireEvent.change(query, { target: { value: 'BK-9001' } })
    expect(within(dialog()!).getByRole('button', { name: /BK-9001/ })).toBeTruthy()
    fireEvent.change(query, { target: { value: 'BK-9002' } })
    expect(within(dialog()!).getByText('No Booking Matches')).toBeTruthy()
  })

  it('leaves the tab order with the collapsed rail, where the slash key still opens it and hands focus back', async () => {
    localStorage.setItem('mortar.sidebar.collapsed', '1')
    await open()
    const button = screen.getByRole('button', { name: 'Search bookings', hidden: true })
    expect(button.closest('[inert]')).toBeTruthy()
    const today = screen.getByRole('link', { name: 'Today' })
    today.focus()
    slash(today)
    fireEvent.keyDown(within(dialog()!).getByRole('textbox'), { key: 'Escape' })
    await waitFor(() => expect(dialog()).toBeNull())
    expect(document.activeElement).toBe(today)
  })

  it('opens on the slash key, but not while typing', async () => {
    await open()
    slash(field())
    expect(dialog()).toBeNull()
    slash(document.body)
    expect(dialog()).toBeTruthy()
  })

  it('does not open over another dialog, even once focus has left it', async () => {
    await open('/ai', <div role="dialog" aria-label="Delete This Thread?" />)
    slash(document.body)
    expect(dialog()).toBeNull()
  })

  it('is in the drawer on a phone', async () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {}
    }) as unknown as typeof window.matchMedia
    await open()
    expect(screen.queryByRole('button', { name: 'Search bookings' })).toBeNull()
    // The key works while the drawer is closed.
    slash(document.body)
    expect(dialog()).toBeTruthy()
    fireEvent.keyDown(dialog()!, { key: 'Escape' })
    await waitFor(() => expect(dialog()).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    const drawer = await screen.findByRole('dialog', { name: 'Navigation' })
    fireEvent.click(within(drawer).getByRole('button', { name: 'Search bookings' }))
    fireEvent.click(within(dialog()!).getByRole('button', { name: /BK-9001/ }))
    expect(at()).toBe('/bookings/BK-9001')
  })
})

describe('Mortar AI composer and thread', () => {
  it('sends on Enter, not on Shift+Enter, and keeps focus in the field', async () => {
    await open()
    fireEvent.change(field(), { target: { value: 'One line' } })
    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true })
    expect(mocks.ask).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    await answered('Here it is.')
    expect(screen.getByText('Here it is.')).toBeTruthy()
    expect(document.activeElement).toBe(field())
  })

  it('marks the log busy only while the answer is written', async () => {
    let finish = () => {}
    mocks.ask.mockImplementation(
      (_input, onEvent: OnEvent) =>
        new Promise<void>((resolve) => {
          finish = () => {
            onEvent({ type: 'answer', answer: { answer: 'Done now.', citations: [] } })
            resolve()
          }
        })
    )
    await open()
    expect(screen.queryByRole('log')).toBeNull()
    send('Slow one')
    expect(thread().getAttribute('aria-busy')).toBe('true')
    await act(async () => finish())
    expect(thread().getAttribute('aria-busy')).toBe('false')
    expect(within(thread()).getByRole('heading', { name: 'Question 1' })).toBeTruthy()
  })

  it('lists the bookings the answers named beside the chat, newest answer first and once each', async () => {
    await open()
    for (const ids of [['BK-9001', 'BK-9002'], ['BK-9003', 'BK-9001'], ['BK-0000']]) {
      mocks.ask.mockImplementation(answers(`About ${ids[0]}.`, [], ids))
      await act(async () => send('Which?'))
      await waitFor(() => expect(thread().getAttribute('aria-busy')).toBe('false'))
    }
    // One the person cannot open has nothing to open.
    const cards = within(within(pane()!).getByRole('region', { name: 'Bookings' })).getAllByRole('link')
    expect(cards.map((card) => card.getAttribute('href'))).toEqual(
      ['BK-9003', 'BK-9001', 'BK-9002'].map((id) => `/bookings/${id}`)
    )
    const { buyer, unit } = base.bookings.find((b) => b.id === 'BK-9001')!
    expect(cards[1]!.textContent).toContain(buyer.name)
    // The answer has no list under it, and still says what it named to a screen reader.
    expect(within(thread()).queryByRole('list', { name: 'Bookings Cited' })).toBeNull()
    expect(
      within(thread()).getByText(new RegExp(`^Bookings Named: .*BK-9001, ${buyer.name}, ${unit}; BK-9002`))
    ).toBeTruthy()
  })

  it('keeps a photo attached while the first answer arrives on the composer', async () => {
    let finish = () => {}
    mocks.ask.mockImplementation(
      (_input, onEvent: OnEvent) =>
        new Promise<void>((resolve) => {
          finish = () => {
            onEvent({ type: 'answer', answer: { answer: 'Here it is.', citations: [] } })
            resolve()
          }
        })
    )
    await open()
    const node = field()
    fireEvent.click(screen.getByRole('button', { name: 'What Needs Me Today?' }))
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [new File([new Uint8Array([0xff, 0xd8])], 'letter.jpg', { type: 'image/jpeg' })] }
    })
    await screen.findByText('letter.jpg')
    await act(async () => finish())
    expect(field()).toBe(node)
    expect(screen.getByText('letter.jpg')).toBeTruthy()
  })

  it('offers questions again inside the unanswered turn, which holds the room that keeps it at the top', async () => {
    mocks.ask.mockRejectedValue(new Error('offline'))
    await open()
    send('zzz')
    const chip = await screen.findByRole('button', { name: 'What Needs Me Today?' })
    expect(chip.closest('[data-turn]')).toBe(document.querySelector('[data-turn]'))
  })

  it('clears the photo it sent, and keeps one attached in its place while waiting', async () => {
    let finish = () => {}
    const late = (_input: unknown, onEvent: OnEvent) =>
      new Promise<void>((resolve) => {
        finish = () => {
          onEvent({ type: 'answer', answer: { answer: 'Here it is.', citations: [] } })
          resolve()
        }
      })
    mocks.ask.mockImplementation(late)
    await open()
    const attach = async (name: string) => {
      fireEvent.change(document.querySelector('input[type="file"]')!, {
        target: { files: [new File([new Uint8Array([0xff, 0xd8])], name, { type: 'image/jpeg' })] }
      })
      await screen.findByText(name)
    }
    await attach('first.jpg')
    send('What is this?')
    await attach('second.jpg')
    await act(async () => finish())
    expect(screen.getByText('second.jpg')).toBeTruthy()
    send('And this?')
    await act(async () => finish())
    expect(screen.queryByText('second.jpg')).toBeNull()
  })

  it('lands a late answer in Today after a switch of view', async () => {
    let finish = () => {}
    mocks.ask.mockImplementationOnce(
      (_input, onEvent: OnEvent) =>
        new Promise<void>((resolve) => {
          finish = () => {
            onEvent({ type: 'answer', answer: { answer: 'Late answer.', citations: [] } })
            resolve()
          }
        })
    )
    await open()
    send('First question')
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
    await act(async () => finish())
    fireEvent.click(screen.getByRole('link', { name: 'Mortar AI' }))
    expect(within(thread()).getByText('Late answer.')).toBeTruthy()
  })

  it.each(['profile switch', 'sign-out'])('clears the chats and stops the request on %s', async (how) => {
    let finish = () => {}
    mocks.ask.mockImplementation((_input, onEvent: OnEvent) =>
      mocks.ask.mock.calls.length === 1
        ? answers('Private answer.')(_input, onEvent)
        : new Promise<void>((resolve) => {
            finish = () => {
              onEvent({ type: 'answer', answer: { answer: 'Too late.', citations: [] } })
              resolve()
            }
          })
    )
    await open()
    send('Private question')
    await answered('Private answer.')
    send('Still running')
    const signal = mocks.ask.mock.calls[1]![2] as AbortSignal
    if (how === 'sign-out') {
      fireEvent.keyDown(screen.getByRole('button', { name: /profile menu/ }), { key: 'ArrowDown' })
      fireEvent.click(screen.getByRole('menuitem', { name: /Sign Out/ }))
      await waitFor(() => expect(at()).toBe('/sign-in'))
    } else {
      act(() => setProfile(DEMO_PROFILES.find((p) => p.id === 'loan-tan-mei-ling')!))
    }
    expect(signal.aborted).toBe(true)
    await act(async () => finish())
    act(() => void go('/ai'))
    expect(screen.queryByText('Private question')).toBeNull()
    expect(screen.queryByText('Private answer.')).toBeNull()
    expect(screen.queryByText('Too late.')).toBeNull()
  })
})

describe('Mortar AI proposals', () => {
  async function propose(...actions: ReturnType<typeof action>[]) {
    mocks.ask.mockImplementation(answers('Please review.', actions))
    await open()
    send('Add a task')
    await answered('Please review.')
  }

  it('approves once for a double click, then shows Approved and reads again', async () => {
    await propose(action('a'))
    const button = screen.getByRole('button', { name: 'Approve' })
    await act(async () => {
      button.click()
      button.click()
    })
    expect(mocks.decide).toHaveBeenCalledTimes(1)
    expect(mocks.decide).toHaveBeenCalledWith('a', 'approve')
    expect(screen.getByText('Approved')).toBeTruthy()
    // The button is gone, so the keyboard stays with the card.
    expect(document.activeElement?.textContent).toContain('Approved')
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })

  it('dismisses without approving', async () => {
    await propose(action('a'))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Dismiss' })))
    expect(mocks.decide.mock.calls).toEqual([['a', 'cancel']])
    expect(screen.getByText('Dismissed')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })

  it.each([
    [410, 'This action expired. Ask again.', 'Expired'],
    [409, 'Task already closed.', 'Failed']
  ])('shows a %i refusal with its reason', async (status, reason, outcome) => {
    mocks.decide.mockRejectedValue(Object.assign(new Error(reason), { status }))
    await propose(action('a'))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Approve' })))
    expect(screen.getByText(outcome)).toBeTruthy()
    expect(screen.getByText(reason)).toBeTruthy()
  })

  it('shows a proposal that ran out of time as Expired', async () => {
    await propose(action('a', 30))
    expect(await screen.findByText('Expired')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(mocks.decide).not.toHaveBeenCalled()
  })

  it('keeps a waiting proposal in Today after a switch of view', async () => {
    await propose(action('a'))
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
    fireEvent.click(screen.getByRole('link', { name: 'Mortar AI' }))
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy()
  })

  it('draws the same card on the page and in the modal', async () => {
    await propose(action('a'))
    const card = () => screen.getByText('Call a').closest('[data-proposal]')!.outerHTML
    const onPage = card()
    document.body.innerHTML = ''
    render(
      <MemoryRouter>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <Dialog open>
              <DialogContent>
                <AskPanel onNavigate={() => {}} initialQuestion="Add a task" />
              </DialogContent>
            </Dialog>
          </ChatProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    await answered('Please review.')
    expect(card()).toBe(onPage)
  })
})

describe('Mortar AI booking threads', () => {
  const nurul = DEMO_PROFILES.find((p) => p.id === 'sales-nurul-aina')!
  const mine = base.bookings.filter((b) => canAccessBooking(b, nurul))
  // The last of her bookings, so a list in the records' own order would not put it first.
  const due = mine[mine.length - 1]!
  const other = mine[0]!
  // Nothing is stalled on it and nothing is due, so it does not need her today.
  const quiet = mine.find((b) => b.id === 'BK-9008')!
  const dueTask: Task = {
    id: 'TK-9',
    bookingId: due.id,
    action: 'call_buyer',
    title: 'Call About Papers',
    ownerRole: 'sales_admin',
    ownerName: nurul.name,
    dueOn: REFERENCE_DATE,
    status: 'open',
    origin: 'staff',
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: null
  }
  const name = (b: (typeof mine)[number]) => `${b.buyer.name} · ${b.unit}`

  beforeEach(() => {
    mocks.snapshot.current = { ...base, bookings: mine, tasks: [dueTask] }
  })

  const rail = () => screen.getByRole('list', { name: 'Booking threads' })
  const tabs = () => within(rail()).getAllByRole('link')
  const picker = () => screen.getByRole('dialog', { name: 'Find My Bookings' })
  const crumb = () => screen.queryByRole('navigation', { name: 'Breadcrumb' })
  const today = () => screen.getByRole('link', { name: 'Today' })
  const dots = (b: (typeof mine)[number]) => screen.getByRole('button', { name: `Thread options for ${name(b)}` })
  const scrim = () => document.querySelector('[data-focus-scrim]')

  /** Picks a booking by searching its ID in Today's picker. */
  function start(b: (typeof mine)[number]) {
    findBookings()
    const find = within(picker()).getByLabelText('Find a booking')
    fireEvent.change(find, { target: { value: b.id } })
    fireEvent.keyDown(find, { key: 'Enter' })
  }
  /** The records as read again: the page renders once more over them. */
  function reread(snapshot: unknown) {
    mocks.snapshot.current = snapshot
    readAgain()
  }
  const menu = (b: (typeof mine)[number]) => fireEvent.keyDown(dots(b), { key: 'ArrowDown' })
  async function confirmDelete(b: (typeof mine)[number]) {
    menu(b)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Thread' }))
    await act(async () =>
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete Thread' }))
    )
  }
  /** Holds each request until its answer is given. */
  function slow() {
    const finish: ((text: string) => void)[] = []
    mocks.ask.mockImplementation(
      (_input, onEvent: OnEvent) =>
        new Promise<void>((resolve) => {
          finish.push((text) => {
            onEvent({ type: 'answer', answer: { answer: text, citations: [] } })
            resolve()
          })
        })
    )
    return finish
  }

  it('opens a new thread on where the booking stands, and asks a pressed card once about that booking', async () => {
    const finish = slow()
    await open()
    start(other)
    const { stands, questions } = bookingOpening(buildAskContext(mocks.snapshot.current as Snapshot), other.id)
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe(stands)
    const main = within(screen.getByRole('main'))
    const cards = questions.map(({ label }) => main.getByRole('button', { name: label }))
    expect(cards.length).toBeGreaterThan(1)
    expect(main.queryByRole('button', { name: 'What Needs Me Today?' })).toBeNull()
    fireEvent.change(field(), { target: { value: 'Half typed' } })
    act(() => {
      cards[0]!.click()
      cards[0]!.click()
    })
    await act(async () => finish[0]!('Here it is.'))
    expect(mocks.ask).toHaveBeenCalledTimes(1)
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({ question: questions[0]!.question, bookingId: other.id })
    expect(field().value).toBe('Half typed')
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull()
    expect(main.queryByRole('button', { name: questions[1]!.label })).toBeNull()
  })

  it('opens Today and a new thread on the scene, and shows none of it once a chat has turns', async () => {
    const scene = () => screen.getByRole('main').querySelector('[data-opening-scene]')
    await open()
    expect(scene()).not.toBeNull()
    await act(async () => send('zzz'))
    await waitFor(() => expect(scene()).toBeNull())
    start(other)
    await waitFor(() => expect(scene()).not.toBeNull())
    fireEvent.click(today())
    expect(scene()).toBeNull()
  })

  it('counts the days as the booking page does, for every booking', () => {
    const { bookings, applications, events } = generate({
      seed: DEFAULT_SEED,
      referenceDate: REFERENCE_DATE,
      bookings: 140
    })
    const context = buildAskContext({ ...base, bookings, applications, events })
    let counted = 0
    for (const booking of bookings) {
      const summary = context.cases.find((c) => c.bookingId === booking.id)!
      const model = bookingJourney({ booking, summary, events, applications, referenceDate: REFERENCE_DATE })
      const page = render(<JourneyLine model={model} onLoanHistory={() => {}} />)
      // A stage reached today has no day to count yet.
      const onPage = /([1-9]\d*) days?$/.exec(
        page.container.querySelector('[aria-current=step]')?.textContent ?? ''
      )?.[1]
      const { stands } = bookingOpening(context, booking.id)
      const here = /, (\d+) Days?$/.exec(stands)?.[1]
      // Days since it was sent are not days with a bank that has said no.
      if (stands !== 'No Bank Deciding') expect(here, booking.id).toBe(onPage)
      counted += Number(!!here)
      page.unmount()
    }
    expect(counted).toBeGreaterThan(15)
  })

  it('lists what needs the person today first, and opens one thread for each booking', async () => {
    // Few enough that the list could hold them all.
    mocks.snapshot.current = { ...base, bookings: [other, quiet, due], tasks: [dueTask] }
    await open()
    findBookings()
    expect(within(picker()).getByText('Needs You Today')).toBeTruthy()
    expect(within(picker()).queryByRole('button', { name: name(quiet) })).toBeNull()
    fireEvent.click(within(picker()).getByRole('button', { name: name(due) }))
    expect(crumb()!.textContent).toContain(name(due))
    start(other)
    start(due)
    expect(tabs()).toHaveLength(2)
    expect(crumb()!.textContent).toContain(name(due))
  })

  it('searches every booking the person may open, those due today first', async () => {
    await open()
    findBookings()
    const find = within(picker()).getByLabelText('Find a booking')
    fireEvent.change(find, { target: { value: quiet.buyer.name } })
    expect(within(picker()).getByRole('button', { name: name(quiet) })).toBeTruthy()
    // Nine match and eight show: the one that does not need her is the one left out.
    fireEvent.change(find, { target: { value: 'BK-' } })
    expect(within(picker()).queryByRole('button', { name: name(quiet) })).toBeNull()
    expect(within(picker()).getByRole('button', { name: name(due) })).toBeTruthy()
  })

  it('asks about the thread booking, with that thread as the only history', async () => {
    mocks.ask.mockImplementation(async (input: { question: string }, onEvent: OnEvent) =>
      answers(`About ${input.question}`)(input, onEvent)
    )
    await open()
    send('Today question')
    await answered('About Today question')
    start(due)
    send('First here')
    await answered('About First here')
    send('Second here')
    await answered('About Second here')
    const [todays, , second] = mocks.ask.mock.calls.map((call) => call[0])
    expect(todays.bookingId).toBeUndefined()
    expect(second.bookingId).toBe(due.id)
    // The server reads the earlier turns from the saved thread.
    expect(second).toMatchObject({ save: true })
    expect(second.history).toBeUndefined()
    expect(second.conversation).not.toBe(todays.conversation)
    fireEvent.click(within(crumb()!).getByRole('button', { name: 'Today' }))
    expect(crumb()).toBeNull()
    expect(screen.queryByText('First here')).toBeNull()
  })

  it('orders threads by activity, and links each from Today with its question count', async () => {
    await open()
    start(due)
    start(other)
    expect(tabs().map((t) => t.textContent)).toEqual([name(other), name(due)])
    fireEvent.click(tabs()[1]!)
    send('One')
    await answered('Here it is.')
    send('Two')
    await waitFor(() => expect(mocks.ask).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(thread().getAttribute('aria-busy')).toBe('false'))
    expect(tabs().map((t) => t.textContent)).toEqual([name(due), name(other)])
    fireEvent.click(today())
    const rows = within(screen.getByRole('list', { name: 'Threads' })).getAllByRole('button')
    expect(pane()).toBeNull()
    expect(rows.map((r) => r.textContent)).toEqual([`${name(due)}· 2 Questions`, `${name(other)}· 0 Questions`])
    fireEvent.click(rows[1]!)
    expect(crumb()!.textContent).toContain(name(other))
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })

  it('lands an answer in the thread that asked while another is open', async () => {
    const finish = slow()
    await open()
    start(due)
    send('Slow one')
    fireEvent.click(today())
    expect(screen.getByRole('list', { name: 'Threads' }).textContent).toBe(`${name(due)}· 1 Question`)
    start(other)
    await act(async () => finish[0]!('Late words.'))
    expect(screen.queryByText('Late words.')).toBeNull()
    fireEvent.click(within(rail()).getByRole('link', { name: name(due) }))
    expect(within(thread()).getByText('Late words.')).toBeTruthy()
  })

  it('dims for either menu, and gives focus back on Esc and on Cancel', async () => {
    await open()
    findBookings()
    expect(scrim()).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(within(picker()).getByLabelText('Find a booking')))
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(todayDots()))
    await waitFor(() => expect(scrim()).toBeNull())
    start(due)
    // The picker's own scrim has to be gone, or it would stand in for the menu's.
    await waitFor(() => expect(scrim()).toBeNull())
    menu(due)
    expect(scrim()).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Open Booking' }).getAttribute('href')).toBe(`/bookings/${due.id}`)
    expect(screen.queryByRole('menuitem', { name: /Rename/ })).toBeNull()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(dots(due)))
    menu(due)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Thread' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(document.activeElement).toBe(dots(due)))
    expect(tabs()).toHaveLength(1)
  })

  it('opens the options as a tap ends, so the tap cannot fall on the drawer behind them', async () => {
    await open()
    // jsdom has no pointer events, so what Radix and React read of one is put on a mouse event.
    const tap = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })
    Object.defineProperty(tap, 'pointerType', { value: 'touch' })
    fireEvent(todayDots(), tap)
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(todayDots())
    expect(
      within(screen.getByRole('menu'))
        .getAllByRole('menuitem')
        .map((item) => item.textContent)
    ).toEqual(['Find My Bookings', 'Add Booking', 'Delete Thread'])
  })

  describe('Delete Thread on Today', () => {
    const day = todayInMalaysia()
    const row = { id: 'c-today', day, updatedAt: `${day}T04:00:00Z`, questionCount: 1 }
    const option = () => {
      fireEvent.keyDown(todayDots(), { key: 'ArrowDown' })
      return screen.getByRole('menuitem', { name: 'Delete Thread' })
    }
    const confirm = async () => {
      fireEvent.click(option())
      const dialog = screen.getByRole('dialog', { name: 'Delete This Thread?' })
      expect(dialog.textContent).toContain('Your booking threads and approved tasks stay.')
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Thread' })))
    }
    const fresh = () => screen.queryByRole('heading', { name: /What do you need/ })

    it('is off while nothing was asked', async () => {
      await open()
      expect(option().hasAttribute('data-disabled')).toBe(true)
    })

    it('stops the answer, keeps the booking threads, and starts Today again on both surfaces', async () => {
      const finish = slow()
      await open()
      start(due)
      fireEvent.click(today())
      send('Slow one')
      const signal = mocks.ask.mock.calls[0]![2] as AbortSignal
      mocks.chats.mockResolvedValue({ today: row, earlierDays: [], bookings: [] })
      await confirm()
      expect(mocks.deleteChat.mock.calls).toEqual([['c-today']])
      expect(signal.aborted).toBe(true)
      await act(async () => finish[0]!('Too late.'))
      expect(fresh()).toBeTruthy()
      expect(screen.queryByText('Slow one')).toBeNull()
      expect(tabs()).toHaveLength(1)
      await waitFor(() => expect(document.activeElement).toBe(today()))
      expect(option().hasAttribute('data-disabled')).toBe(true)
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
      act(() => go('/chase'))
      await act(async () => void fireEvent.keyDown(window, { key: 'k', ctrlKey: true }))
      const ask = screen.getByRole('dialog', { name: 'Ask Mortar AI' })
      expect(within(ask).queryByText('Slow one')).toBeNull()
      expect(within(ask).getByText('Try Asking')).toBeTruthy()
    })

    it('stays, with its answer still coming, when the server does not delete it', async () => {
      const finish = slow()
      await open()
      send('Slow one')
      mocks.chats.mockResolvedValue({ today: row, earlierDays: [], bookings: [] })
      mocks.deleteChat.mockRejectedValue(Object.assign(new Error('down'), { status: 500 }))
      await confirm()
      await waitFor(() => expect(document.activeElement).toBe(todayDots()))
      await act(async () => finish[0]!('Still here.'))
      expect(within(thread()).getByText('Still here.')).toBeTruthy()
    })
  })

  it('asks before deleting, stops the answer, and returns to Today for good', async () => {
    const finish = slow()
    await open()
    start(due)
    send('Slow one')
    const signal = mocks.ask.mock.calls[0]![2] as AbortSignal
    menu(due)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Thread' }))
    expect(signal.aborted).toBe(false)
    await act(async () =>
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete Thread' }))
    )
    expect(signal.aborted).toBe(true)
    expect(crumb()).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(today()))
    await act(async () => finish[0]!('Too late.'))
    expect(screen.queryByRole('list', { name: 'Booking threads' })).toBeNull()
    expect(screen.queryByText('Too late.')).toBeNull()
  })

  it('returns to Today when the deleted thread was not the open one', async () => {
    await open()
    start(due)
    start(other)
    await confirmDelete(due)
    expect(crumb()).toBeNull()
    expect(tabs()).toHaveLength(1)
  })

  it('closes a thread when the person may no longer open its booking', async () => {
    slow()
    await open()
    start(other)
    start(due)
    send('Slow one')
    const signal = mocks.ask.mock.calls[0]![2] as AbortSignal
    const all = mocks.snapshot.current as Snapshot
    reread({ ...all, bookings: mine.filter((b) => b.id !== due.id), tasks: [] })
    expect(signal.aborted).toBe(true)
    expect(crumb()).toBeNull()
    expect(tabs().map((t) => t.textContent)).toEqual([name(other)])
    // Access coming back does not bring the old thread with it.
    reread(all)
    expect(tabs()).toHaveLength(1)
  })

  it('keeps every thread while the records are not loaded', async () => {
    await open()
    start(due)
    const all = mocks.snapshot.current
    reread(null)
    expect(screen.queryByRole('list', { name: 'Booking threads' })).toBeNull()
    reread(all)
    expect(tabs()).toHaveLength(1)
  })

  it.each(['profile switch', 'Delete Demo Data'])('clears every thread on a %s', async (how) => {
    const finish = slow()
    const manager = DEMO_PROFILES.find((p) => p.persona === 'manager')!
    await open(
      '/ai',
      how === 'Delete Demo Data' && (
        <PersonaProvider initialPersona="manager">
          <DemoDataCard snapshot={base} referenceDate={REFERENCE_DATE} jevAnswers={0} onChange={async () => {}} />
        </PersonaProvider>
      )
    )
    start(due)
    send('Slow one')
    const signal = mocks.ask.mock.calls[0]![2] as AbortSignal
    if (how === 'profile switch') {
      act(() => setProfile(manager))
      act(() => setProfile(nurul))
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'Delete Demo Data' }))
      await act(async () =>
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete Demo Data' }))
      )
    }
    expect(signal.aborted).toBe(true)
    await act(async () => finish[0]!('Too late.'))
    expect(screen.queryByRole('list', { name: 'Booking threads' })).toBeNull()
    expect(crumb()).toBeNull()
  })

  it('shows only Today on a collapsed rail', async () => {
    await open()
    start(due)
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(screen.queryByRole('list', { name: 'Booking threads' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Thread options for Today' })).toBeNull()
    expect(today()).toBeTruthy()
  })

  it('closes the drawer when a thread is picked, and hands focus to its button', async () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {}
    }) as unknown as typeof window.matchMedia
    await open()
    const button = screen.getByRole('button', { name: 'Open menu' })
    const drawer = () => screen.queryByRole('dialog', { name: 'Navigation' })
    fireEvent.click(button)
    start(due)
    await waitFor(() => expect(drawer()).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(button))
    fireEvent.click(button)
    fireEvent.click(tabs()[0]!)
    await waitFor(() => expect(drawer()).toBeNull())
  })

  it('closes a lost thread while the dashboard is open, before access comes back', async () => {
    const finish = slow()
    await open()
    start(due)
    send('Slow one')
    const signal = mocks.ask.mock.calls[0]![2] as AbortSignal
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
    const all = mocks.snapshot.current as Snapshot
    mocks.snapshot.current = { ...all, bookings: mine.filter((b) => b.id !== due.id), tasks: [] }
    act(() => void go('/chase?read=again'))
    expect(signal.aborted).toBe(true)
    mocks.snapshot.current = all
    act(() => void go('/chase?read=once-more'))
    await act(async () => finish[0]!('Too late.'))
    fireEvent.click(screen.getByRole('link', { name: 'Mortar AI' }))
    expect(screen.queryByRole('list', { name: 'Booking threads' })).toBeNull()
    expect(screen.queryByText('Too late.')).toBeNull()
  })

  const refusal = (status: number) => Promise.reject(Object.assign(new Error('Mortar AI could not check.'), { status }))

  it('closes the thread on a 404, with no scripted answer from old records', async () => {
    mocks.ask.mockImplementation(() => refusal(404))
    await open()
    start(due)
    await act(async () => send('Which Documents Are We Still Chasing?'))
    expect(crumb()).toBeNull()
    expect(screen.queryByRole('list', { name: 'Booking threads' })).toBeNull()
    expect(screen.queryByRole('log')).toBeNull()
  })

  it('keeps a refused booking out of the picker until the records agree, then follows them', async () => {
    mocks.ask.mockImplementation(() => refusal(404))
    await open()
    start(due)
    await act(async () => send('Which Documents Are We Still Chasing?'))
    // The records here are still the old ones.
    start(due)
    expect(within(picker()).getByText('No Booking Matches')).toBeTruthy()
    expect(crumb()).toBeNull()
    fireEvent.keyDown(picker(), { key: 'Escape' })
    const all = mocks.snapshot.current as Snapshot
    reread({ ...all, bookings: all.bookings.filter((b) => b.id !== due.id) })
    reread(all)
    start(due)
    expect(crumb()).toBeTruthy()
  })

  it.each([
    ['a thread on a 500', 500, true],
    ['Today on a 404', 404, false]
  ])('keeps the scripted answer for %s', async (_case, status, inThread) => {
    mocks.ask.mockImplementation(() => refusal(status))
    await open()
    if (inThread) start(due)
    await act(async () => send('Which Documents Are We Still Chasing?'))
    expect(within(thread()).getByText('Counted From Your Bookings')).toBeTruthy()
    expect(!!crumb()).toBe(inThread)
  })

  it('counts a scripted answer in a thread from its booking only', async () => {
    mocks.ask.mockImplementation(() => refusal(500))
    localStorage.setItem('mortar.ai.pane', 'open')
    await open()
    const cited = () =>
      within(pane()!)
        .queryAllByRole('link', { name: /BK-\d{4}/ })
        .map((a) => a.getAttribute('href'))
    await act(async () => send('Who Has Gone Quiet?'))
    const others = cited().filter((href) => href !== `/bookings/${other.id}`)
    expect(others.length).toBeGreaterThan(0)
    start(other)
    await act(async () => send('Who Has Gone Quiet?'))
    expect(cited().filter((href) => href !== `/bookings/${other.id}`)).toEqual([])
    expect(within(thread()).getByText('Counted From Your Bookings')).toBeTruthy()
  })

  it('moves to the composer after a pick, and back to the dots after Esc', async () => {
    await open()
    start(due)
    await waitFor(() => expect(document.activeElement).toBe(field()))
    findBookings()
    await waitFor(() => expect(document.activeElement).toBe(within(picker()).getByLabelText('Find a booking')))
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(todayDots()))
  })

  it('dims above the drawer while it asks about a delete', async () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {}
    }) as unknown as typeof window.matchMedia
    await open()
    const button = screen.getByRole('button', { name: 'Open menu' })
    fireEvent.click(button)
    start(due)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull())
    fireEvent.click(button)
    menu(due)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Thread' }))
    const asking = screen.getByRole('dialog', { name: 'Delete This Thread?' })
    // jsdom paints nothing, so the layers are read from the classes; the browser check covers the paint.
    const layer = (el: Element) => Number(/(?:^|\s)z-\[(\d+)\]/.exec(el.className)![1])
    const drawer = document.querySelector('.drawer-scrim')!.parentElement!
    const overlay = asking.previousElementSibling!
    expect(layer(overlay)).toBeGreaterThan(layer(drawer))
    expect(layer(asking)).toBeGreaterThan(layer(overlay))
  })

  it('keeps the dashboard page to come back to when Delete Demo Data clears the chats', async () => {
    await open(
      '/bookings/BK-9001?kept=1',
      <PersonaProvider initialPersona="manager">
        <DemoDataCard snapshot={base} referenceDate={REFERENCE_DATE} jevAnswers={0} onChange={async () => {}} />
      </PersonaProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete Demo Data' }))
    await act(async () =>
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete Demo Data' }))
    )
    act(() => void go('/ai'))
    expect(screen.getByRole('link', { name: 'Dashboard' }).getAttribute('href')).toBe('/bookings/BK-9001?kept=1')
  })
})

describe('Mortar AI brief', () => {
  const [a, b, c, d] = base.bookings.filter((booking) => booking.salesOwner === 'Nurul Aina')
  const rows = [a!, b!, c!, d!].map((booking, i) => ({
    bookingId: booking.id,
    line: `Change ${i + 1}.`,
    at: '2026-09-18T10:00:00+08:00'
  }))
  const text = (booking: (typeof base.bookings)[number], line: string) =>
    `${booking.buyer.name} · ${booking.unit}${line}`
  const brief = (name = 'Since You Last Looked') => screen.queryByRole('region', { name })
  const changes = () => within(within(brief()!).getByRole('list')).getAllByRole('button')
  const listed = () => changes().map((row) => row.textContent)
  /** Opens the page, then the panel, once what changed has arrived. */
  const show = async () => {
    const view = await open()
    await act(async () => {})
    openLists()
    return view
  }

  it('shows nothing at all when nothing changed', async () => {
    await show()
    expect(mocks.brief).toHaveBeenCalledTimes(1)
    expect(lists()).toBeTruthy()
    expect(screen.queryByRole('heading', { name: /^Since/ })).toBeNull()
  })

  it('heads a first visit Since Yesterday, under what needs the person, each row asked in its own thread', async () => {
    mocks.brief.mockResolvedValue({ ready: [], first: true, rows: rows.slice(0, 1) })
    await show()
    const region = brief('Since Yesterday')!
    expect(before(queue(), region)).toBe(true)
    const row = within(within(region).getByRole('list')).getByRole('button')
    expect(row.textContent).toBe(text(a!, 'Change 1.'))
    await act(async () => fireEvent.click(row))
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({ question: 'What changed recently?', bookingId: a!.id })
    expect(mocks.ask.mock.calls[0]![0].about).toBeUndefined()
    expect(at()).toBe('/ai')
  })

  it('folds a list under its heading, which keeps the focus, and opens it again from its card', async () => {
    mocks.brief.mockResolvedValue({ ready: [], first: false, rows })
    await show()
    expect(changes()).toHaveLength(4)
    const heading = () => within(brief()!).getByRole('button', { name: 'Since You Last Looked' })
    heading().focus()
    fireEvent.click(heading())
    expect(heading().getAttribute('aria-expanded')).toBe('false')
    expect(within(brief()!).queryByRole('list')).toBeNull()
    expect(document.activeElement).toBe(heading())
    fireEvent.click(within(queue()).getByRole('button', { name: /^Needs You Today/ }))
    expect(within(queue()).queryByRole('list')).toBeNull()
    fireEvent.keyDown(lists()!, { key: 'Escape' })
    await waitFor(() => expect(lists()).toBeNull())
    openLists()
    expect(within(queue()).getByRole('list')).toBeTruthy()
    expect(within(brief()!).queryByRole('list')).toBeNull()
    expect(at()).toBe('/ai')
  })

  it('leaves focus on the row the person is on when the open list changes', async () => {
    mocks.brief.mockResolvedValue({ ready: [], first: false, rows })
    await show()
    const on = changes()[0]!
    on.focus()
    const last = listed()[3]
    const other = base.bookings.filter((booking) => booking.salesOwner === 'Nurul Aina')[4]!
    const kept = rows.filter(
      (row) =>
        text(
          base.bookings.find((x) => x.id === row.bookingId)!,
          row.line
        ) !== last
    )
    mocks.brief.mockResolvedValue({ ready: [], first: false, rows: [...kept, { ...rows[0]!, bookingId: other.id }] })
    mocks.snapshot.current = { ...base }
    readAgain()
    await waitFor(() => expect(mocks.brief).toHaveBeenLastCalledWith(true))
    await waitFor(() => expect(listed()).not.toContain(last))
    expect(changes()).toHaveLength(4)
    expect(document.activeElement).toBe(on)
  })

  it('puts the queue order first, then the newest as sent', async () => {
    const task = (id: string, bookingId: string) => ({ bookingId, line: id, at: '2026-09-18T10:00:00+08:00' })
    await show()
    const urgent = within(queue())
      .getAllByRole('listitem')
      .map((row) => base.bookings.find((x) => row.textContent!.includes(x.unit))!)
    expect(urgent.length).toBeGreaterThan(1)
    const quiet = base.bookings.find((x) => x.salesOwner === 'Nurul Aina' && !urgent.includes(x))!
    fireEvent.keyDown(lists()!, { key: 'Escape' })
    await waitFor(() => expect(lists()).toBeNull())
    mocks.brief.mockResolvedValue({
      ready: [],
      first: false,
      rows: [task('quiet', quiet.id), task('second', urgent[1]!.id), task('first', urgent[0]!.id)]
    })
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
    fireEvent.click(screen.getByRole('link', { name: 'Mortar AI' }))
    await act(async () => {})
    openLists()
    expect(listed()).toEqual([text(urgent[0]!, 'first'), text(urgent[1]!, 'second'), text(quiet, 'quiet')])
  })

  it('counts one visit for the page, and reads again without one when the records change', async () => {
    mocks.brief.mockResolvedValue({ ready: [], first: false, rows: rows.slice(0, 1) })
    const view = await open()
    send('What is stuck?')
    await answered('Here it is.')
    expect(listed()).toEqual([text(a!, 'Change 1.')])
    expect(mocks.brief.mock.calls).toEqual([[false]])
    mocks.brief.mockResolvedValue({ ready: [], first: false, rows: rows.slice(1, 2) })
    mocks.snapshot.current = { ...base }
    readAgain()
    await waitFor(() => expect(listed()).toEqual([text(b!, 'Change 2.')]))
    expect(mocks.brief.mock.calls).toEqual([[false], [true]])
    view.unmount()
  })

  it('leaves it out of a booking thread', async () => {
    mocks.brief.mockResolvedValue({ ready: [], first: false, rows: rows.slice(0, 1) })
    await open()
    findBookings()
    const find = within(screen.getByRole('dialog')).getByLabelText('Find a booking')
    fireEvent.change(find, { target: { value: a!.id } })
    fireEvent.keyDown(find, { key: 'Enter' })
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Needs You Today' })).toBeNull()
    // Before its first question there is no pane and no button for one, and after it only the booking.
    expect(screen.queryByRole('button', { name: /^Side Panel/ })).toBeNull()
    await act(async () => send('What is stuck?'))
    expect(pane()).toBeNull()
    fireEvent.click(control())
    const inPane = within(pane()!)
    expect(inPane.getAllByRole('region').map((x) => x.getAttribute('aria-label'))).toEqual(['Bookings'])
    expect(inPane.getByRole('link').getAttribute('href')).toBe(`/bookings/${a!.id}`)
  })

  it('says so and offers another try when the brief does not load', async () => {
    mocks.brief.mockRejectedValue(new Error('offline'))
    await show()
    // On the card it would otherwise read as no emails, and in the panel as no changes.
    expect(within(lists()!).getByText('Could not load your bank emails and what changed.')).toBeTruthy()
    fireEvent.keyDown(lists()!, { key: 'Escape' })
    await waitFor(() => expect(lists()).toBeNull())
    mocks.brief.mockResolvedValue({ ready: [], first: false, rows: rows.slice(0, 1) })
    const card = screen.getByRole('region', { name: 'Waiting For Your Check' })
    fireEvent.click(within(card).getByRole('button', { name: /Could not load bank emails.*Try Again/ }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Waiting For Your Check' })).toBeNull())
    openLists()
    expect(listed()).toEqual([text(a!, 'Change 1.')])
    expect(mocks.brief.mock.calls).toEqual([[false], [false]])
  })

  it('drops a booking the person has lost, even when the next read fails', async () => {
    const email = { bookingId: a!.id, sentence: 'Papers are in.', bank: 'Apex Bank', banks: 1, notAttached: [] }
    mocks.brief.mockResolvedValue({ ready: [email], first: false, rows: rows.slice(0, 2) })
    await show()
    expect(brief('Waiting For Your Check')).toBeTruthy()
    expect(listed()).toHaveLength(2)
    mocks.brief.mockRejectedValue(new Error('offline'))
    mocks.snapshot.current = { ...base, bookings: base.bookings.filter((x) => x.id !== a!.id) }
    readAgain()
    await waitFor(() => expect(mocks.brief).toHaveBeenLastCalledWith(true))
    expect(brief('Waiting For Your Check')).toBeNull()
    expect(listed()).toEqual([text(b!, 'Change 2.')])
  })

  it('keeps the brief already shown when a later read fails', async () => {
    mocks.brief.mockResolvedValue({ ready: [], first: false, rows: rows.slice(0, 1) })
    await show()
    mocks.brief.mockRejectedValue(new Error('offline'))
    mocks.snapshot.current = { ...base }
    readAgain()
    await waitFor(() => expect(mocks.brief).toHaveBeenLastCalledWith(true))
    await act(async () => {})
    expect(listed()).toEqual([text(a!, 'Change 1.')])
    expect(screen.queryByText(/^Could not load/)).toBeNull()
  })
})

describe('Today once it has started', () => {
  const booking = base.bookings.find((b) => b.salesOwner === 'Nurul Aina')!
  const changed = { bookingId: booking.id, line: 'Loan Submitted.', at: '2026-09-18T10:00:00+08:00' }
  const email = {
    bookingId: booking.id,
    sentence: 'All papers are in. Submit to the banks?',
    bank: 'Apex Bank',
    banks: 1,
    email: { to: 'banker@apex.example', subject: 'Subject', body: 'Body', attachments: [] },
    notAttached: []
  }
  const cards = () =>
    screen
      .queryAllByRole('region', { name: /^(Waiting For Your Check|Since|Needs You Today)/ })
      .filter((card) => !pane()?.contains(card))
  const names = (box: HTMLElement) =>
    within(box)
      .getAllByRole('region')
      .map((region) => region.getAttribute('aria-label'))
  /** A window with no room beside the chat, where the pane is a sheet. */
  const phone = () =>
    vi.mocked(window.matchMedia).mockReturnValue({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {}
    } as unknown as MediaQueryList)
  const never = (_input: unknown, _onEvent: unknown, signal: AbortSignal) =>
    new Promise((_, fail) => signal.addEventListener('abort', () => fail(new Error('aborted'))))

  beforeEach(() => mocks.brief.mockResolvedValue({ ready: [email], first: false, rows: [changed] }))

  it.each(['answered', 'stopped', 'failed'])('holds no card, picture or photo after a question %s', async (how) => {
    if (how === 'stopped') mocks.ask.mockImplementation(never)
    if (how === 'failed') mocks.ask.mockRejectedValue(new Error('offline'))
    await open()
    expect(cards()).toHaveLength(2)
    expect(screen.getByRole('main').querySelectorAll('img[src^="/heroes/"]')).toHaveLength(3)
    await act(async () => send('zzz'))
    if (how === 'stopped') await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Stop' })))
    expect(thread().getAttribute('aria-busy')).toBe('false')
    expect(cards()).toHaveLength(0)
    expect(screen.getByRole('main').querySelectorAll('img[src^="/heroes/"]')).toHaveLength(0)
  })

  it('counts what needs the person on the button, and lists it beside the chat in one order', async () => {
    await open()
    const count = (name: string) =>
      Number(/\d+$/.exec(screen.getByRole('region', { name }).querySelector('h3')!.textContent!)![0])
    const due = count('Needs You Today') + count('Waiting For Your Check')
    expect(count('Needs You Today')).toBeGreaterThan(0)
    expect(pane()).toBeNull()
    mocks.ask.mockImplementation(answers('Here it is.', [], [booking.id]))
    await act(async () => send('What is stuck?'))
    expect(control().textContent).toBe(`Side Panel${due}Need You`)
    expect(names(pane()!)).toEqual(['Bookings', 'Waiting For Your Check', 'Needs You Today', 'Since You Last Looked'])
    // The first view opens the same lists over itself.
    expect(lists()).toBeNull()
  })

  it('opens and closes from its button, keeps the draft focused, and is remembered on this device', async () => {
    const view = await open()
    await act(async () => send('What is stuck?'))
    expect(control().getAttribute('aria-expanded')).toBe('true')
    field().focus()
    expect(fireEvent.mouseDown(control())).toBe(false)
    fireEvent.click(control())
    await waitFor(() => expect(pane()).toBeNull())
    expect(control().getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(field())
    view.unmount()
    await open()
    await act(async () => send('What is stuck?'))
    expect(pane()).toBeNull()
    fireEvent.click(control())
    expect(pane()).toBeTruthy()
    expect(localStorage.getItem('mortar.ai.pane')).toBe('open')
  })

  it('stays closed until asked for where the window is only just wide enough', async () => {
    vi.mocked(window.matchMedia).mockImplementation(
      (query) =>
        ({
          matches: query !== '(min-width: 1280px)',
          addEventListener: () => {},
          removeEventListener: () => {}
        }) as unknown as MediaQueryList
    )
    await open()
    await act(async () => send('What is stuck?'))
    expect(pane()).toBeNull()
    fireEvent.click(control())
    expect(pane()).toBeTruthy()
  })

  it('starts a chat from a row beside the chat', async () => {
    await open()
    await act(async () => send('What is stuck?'))
    await act(async () => fireEvent.click(within(pane()!).getByRole('button', { name: /^Check Bank Email/ })))
    expect(mocks.ask.mock.calls[1]![0]).toMatchObject({ about: { kind: 'bank_email', bookingId: booking.id } })
    expect(document.activeElement).toBe(screen.getByRole('main'))
    fireEvent.click(screen.getByRole('link', { name: 'Today' }))
    const row = within(within(pane()!).getByRole('region', { name: 'Threads' })).getAllByRole('button')[1]!
    expect(row.textContent).toBe(`${booking.buyer.name} · ${booking.unit}1 Question`)
    fireEvent.click(row)
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent).toContain(booking.buyer.name)
  })

  it('shows a bank email that arrives while the pane is open', async () => {
    mocks.brief.mockResolvedValue({ ready: [], first: false, rows: [] })
    await open()
    await act(async () => send('What is stuck?'))
    expect(screen.queryByRole('region', { name: 'Waiting For Your Check' })).toBeNull()
    mocks.brief.mockResolvedValue({ ready: [email], first: false, rows: [] })
    mocks.snapshot.current = { ...base }
    readAgain()
    const list = await within(pane()!).findByRole('region', { name: 'Waiting For Your Check' })
    expect(within(list).getByTitle(/Bank Email Ready · To Apex Bank/)).toBeTruthy()
  })

  it('gives the draft back its focus and its place when the sheet closes', async () => {
    phone()
    await open()
    await act(async () => send('What is stuck?'))
    fireEvent.change(field(), { target: { value: 'Half typed' } })
    field().focus()
    field().setSelectionRange(4, 4)
    // The browser moves focus to a pressed button unless the press is stopped.
    expect(fireEvent.mouseDown(control())).toBe(false)
    fireEvent.click(control())
    expect(document.activeElement).toBe(lists())
    fireEvent.keyDown(lists()!, { key: 'Escape' })
    await waitFor(() => expect(lists()).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(field()))
    expect([field().value, field().selectionStart]).toEqual(['Half typed', 4])
  })

  it('gives focus back to the button when the keyboard opened it', async () => {
    phone()
    await open()
    await act(async () => send('What is stuck?'))
    control().focus()
    fireEvent.click(control())
    fireEvent.keyDown(lists()!, { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(control()))
  })
})

describe('Mortar AI ready emails', () => {
  const mine = base.bookings.filter((booking) => booking.salesOwner === 'Nurul Aina').slice(0, 4)
  const rows = mine.map((booking, i) => ({
    bookingId: booking.id,
    sentence: 'All papers are in. Submit to the banks?',
    bank: 'Apex Bank',
    banks: 1,
    email: {
      to: 'banker@apex.example',
      subject: `Subject ${i + 1}`,
      body: `Body ${i + 1}`,
      attachments: ['Payslip', 'IC Copy']
    },
    notAttached: [] as string[]
  }))
  const card = () => screen.queryByRole('region', { name: 'Waiting For Your Check' })
  const emails = () => within(card()!).getAllByRole('button', { name: /^Check Bank Email/ })
  const show = async (ready: unknown[]) => {
    mocks.brief.mockResolvedValue({ ready, first: false, rows: [] })
    // The server draws the email by its booking alone; the words come from the brief.
    mocks.ask.mockImplementation(async ({ about }: { about: { bookingId: string } }, onEvent: OnEvent) => {
      await null
      onEvent({
        type: 'block',
        block: { kind: 'bank_email', bookingId: about.bookingId, drawnAt: '2026-09-18T10:00:00+08:00' }
      })
      onEvent({ type: 'answer', answer: { answer: 'It is ready.', citations: [] } })
    })
    await open()
    await act(async () => {})
  }
  const drawn = () => within(screen.getByRole('region', { name: /^Bank Email For/ }))
  const press = (row: Element) => act(async () => void fireEvent.click(row))

  it('leaves the card out with no ready email, and gives the queue its width', async () => {
    await open()
    await act(async () => {})
    expect(card()).toBeNull()
    expect(queue().className).toContain('col-span-full')
  })

  it('draws the pressed email in its own thread, whole, with the way to check and send it', async () => {
    await show(rows.slice(0, 2))
    expect(emails().map((row) => row.textContent)).toEqual(
      mine.slice(0, 2).map((b) => `Check Bank Email: ${b.buyer.name} · ${b.unit}Bank Email Ready`)
    )
    expect(queue().className).not.toContain('col-span-full')
    await press(emails()[0]!)
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({
      question: `Show the bank email for ${mine[0]!.buyer.name}`,
      bookingId: mine[0]!.id,
      about: { kind: 'bank_email', bookingId: mine[0]!.id }
    })
    const email = drawn()
    expect(email.getByText('To Apex Bank')).toBeTruthy()
    expect(email.getByText('banker@apex.example')).toBeTruthy()
    expect(email.getByText('Subject 1')).toBeTruthy()
    expect(email.getByText('Body 1')).toBeTruthy()
    const papers = within(email.getByRole('list', { name: 'Attachments' })).getAllByRole('listitem')
    expect(papers.map((item) => item.textContent)).toEqual(['Payslip', 'IC Copy'])
    const send = email.getByRole('link', { name: 'Check And Send' })
    expect(send.getAttribute('href')).toBe(`/bookings/${mine[0]!.id}/flow?email=1`)
  })

  it('shows three rows on the card and every one in the side pane', async () => {
    await show(rows)
    expect(emails()).toHaveLength(3)
    const title = within(card()!).getByRole('button', { name: /^Waiting For Your Check/ })
    expect(title.textContent).toBe('Waiting For Your Check4')
    fireEvent.click(title)
    expect(emails()).toHaveLength(4)
    expect(within(lists()!).queryByRole('button', { name: 'Show All' })).toBeNull()
  })

  /** What the server has now, read again while the page is open. */
  const arrives = async (ready: unknown[]) => {
    mocks.brief.mockResolvedValue({ ready, first: false, rows: [] })
    mocks.snapshot.current = { ...base }
    const calls = mocks.brief.mock.calls.length
    readAgain()
    await waitFor(() => expect(mocks.brief.mock.calls.length).toBeGreaterThan(calls))
    await act(async () => {})
  }

  it('keeps the email being read open when a newer one arrives', async () => {
    await show(rows.slice(1, 2))
    await press(emails()[0]!)
    const send = drawn().getByRole('link', { name: 'Check And Send' })
    send.focus()
    await arrives(rows.slice(0, 2))
    expect(drawn().getByText('Body 2')).toBeTruthy()
    expect(document.activeElement).toBe(send)
  })

  it('says so once the email it drew is no longer waiting', async () => {
    await show(rows.slice(0, 1))
    await press(emails()[0]!)
    expect(drawn().getByText('Body 1')).toBeTruthy()
    await arrives([])
    expect(drawn().getByText('This email is no longer waiting to be sent.')).toBeTruthy()
    expect(drawn().queryByText('Body 1')).toBeNull()
    expect(drawn().queryByRole('link', { name: 'Check And Send' })).toBeNull()
  })

  it('says how many banks, or what the flow says with no bank', async () => {
    await show([
      { ...rows[0]!, banks: 3 },
      { ...rows[1]!, bank: null, banks: 0, email: null }
    ])
    expect(emails().map((row) => row.title)).toEqual([
      'Bank Email Ready · To 3 Banks',
      'All papers are in. Submit to the banks?'
    ])
    await press(emails()[1]!)
    expect(drawn().getByText('All papers are in. Submit to the banks?')).toBeTruthy()
    expect(drawn().queryByText('Subject')).toBeNull()
    expect(drawn().getByRole('link', { name: 'Check And Send' })).toBeTruthy()
  })
})
