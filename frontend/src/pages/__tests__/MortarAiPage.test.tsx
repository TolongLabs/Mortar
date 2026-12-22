import { useEffect } from 'react'
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot, Task } from '@mortar/core'
import { DEFAULT_SEED, DEMO_PROFILES, REFERENCE_DATE, STORIES, summarizeCases } from '@mortar/core'
import { App } from '@/App'
import { ChatProvider } from '@/components/brain/ChatProvider'
import { AskPanel } from '@/components/brain/AskPanel'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider, usePersona } from '@/lib/persona'

// The announcement for screen readers repeats the answer; these queries are about what is on screen.
configure({ defaultIgnore: 'script, style, [data-announcer]' })

const mocks = vi.hoisted(() => ({
  ask: vi.fn(),
  decide: vi.fn(),
  refresh: vi.fn(),
  signOut: vi.fn(),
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
  askAssistantStream: mocks.ask,
  decideAssistantAction: mocks.decide,
  fetchTellContext: () => new Promise(() => {})
}))
vi.mock('@/lib/session', async (actual) => ({
  ...(await actual<typeof import('@/lib/session')>()),
  signOut: mocks.signOut
}))
// The dashboard screen is not under test; only the way to it and back.
vi.mock('@/pages/ChasePage', () => ({ ChasePage: () => <p>Today Screen</p> }))
vi.mock('@/components/layout/AppShell', async () => {
  const { Outlet } = await import('react-router-dom')
  const { ModeSwitch } = await import('@/components/layout/ModeSwitch')
  return {
    AppShell: () => (
      <>
        <ModeSwitch />
        <Outlet />
      </>
    )
  }
})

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
    for (const a of actions) onEvent({ type: 'action', action: a })
    onEvent({ type: 'answer', answer: { answer: text, citations } })
  }

let go: ReturnType<typeof useNavigate>
let setProfile: ReturnType<typeof usePersona>['setProfile']
function Probe() {
  const navigate = useNavigate()
  const persona = usePersona()
  useEffect(() => {
    go = navigate
    setProfile = persona.setProfile
  })
  return <output data-testid="location">{useLocation().pathname}</output>
}

function open(path = '/ai') {
  return render(
    <MemoryRouter initialEntries={[path]}>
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
}

const at = () => screen.getByTestId('location').textContent
const field = () => screen.getByLabelText('Ask about your bookings') as HTMLTextAreaElement
function send(question: string) {
  fireEvent.change(field(), { target: { value: question } })
  fireEvent.keyDown(field(), { key: 'Enter' })
}
const thread = () => screen.getByRole('log', { name: 'Chat with Mortar AI' })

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
  mocks.refresh.mockReset().mockResolvedValue(undefined)
  mocks.signOut.mockReset().mockResolvedValue(undefined)
})

describe('Mortar AI route', () => {
  it('sends /app to /ai', async () => {
    open('/app')
    await waitFor(() => expect(at()).toBe('/ai'))
    expect(screen.getByRole('heading', { level: 1, name: 'Mortar AI' })).toBeTruthy()
  })

  it('sends a sign-in to /ai', async () => {
    open('/sign-in')
    fireEvent.click(screen.getByRole('button', { name: /^Continue As/ }))
    await waitFor(() => expect(at()).toBe('/ai'))
  })

  it('switches to the dashboard and back to the same chat and dashboard page', async () => {
    open()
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

describe('Mortar AI announcements', () => {
  it('announces a new answer, and does not read it out again on coming back', async () => {
    open()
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

  it('shows the person their cards, and suggested questions under them', () => {
    mocks.snapshot.current = { ...base, tasks: [task] }
    open()
    const queue = screen.getByRole('region', { name: 'Needs You Today' })
    expect(
      within(queue)
        .getByText(/Call The Banker/)
        .closest('a')
        ?.getAttribute('href')
    ).toBe('/bookings/BK-9001')
    expect(screen.queryByText('Nothing to act on today.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'What Needs Me Today?' }))
    expect(mocks.ask.mock.calls[0]![0]).toMatchObject({ question: 'What Needs Me Today?' })
  })

  it('says calmly when there is nothing to do', () => {
    mocks.snapshot.current = { ...base, bookings: [], applications: [], events: [], messages: [] }
    open()
    expect(screen.getByText('Nothing to act on today.')).toBeTruthy()
  })
})

describe('Mortar AI on a phone and without data', () => {
  it('offers another try when the bookings do not load', () => {
    mocks.snapshot.current = null
    mocks.error.current = 'offline'
    open()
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
    open()
    expect(screen.queryByRole('link', { name: 'Today' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    fireEvent.click(await screen.findByRole('link', { name: 'Today' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Today' })).toBeNull())
  })
})

const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
const queue = () => screen.getByRole('region', { name: 'Needs You Today' })
const chips = () => screen.queryAllByRole('button', { name: /\?$/ })

describe('Mortar AI opening', () => {
  it('shows Today only: no New Chat and no past chats', async () => {
    open()
    send('What is stuck?')
    await answered('Here it is.')
    expect(screen.queryByRole('button', { name: 'New Chat' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Past chats' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Today' }).getAttribute('aria-current')).toBe('page')
  })

  it('opens on the heading, the composer, three questions, then the queue', () => {
    open()
    const heading = screen.getByRole('heading', { level: 2, name: 'What do you need, Nurul?' })
    expect(chips()).toHaveLength(3)
    expect(before(heading, field())).toBe(true)
    expect(before(field(), chips()[0]!)).toBe(true)
    expect(before(chips()[2]!, queue())).toBe(true)
    expect(screen.queryByText('Try Asking')).toBeNull()
  })

  it.each(DEMO_PROFILES.map((p) => p.id))('offers What Needs Me Today? to %s', (id) => {
    open()
    act(() => setProfile(DEMO_PROFILES.find((p) => p.id === id)!))
    expect(screen.getByRole('button', { name: 'What Needs Me Today?' })).toBeTruthy()
  })

  it('keeps the same composer on the first question, with its focus, and puts the queue above the thread', async () => {
    open()
    const before_ = field()
    before_.focus()
    send('What is stuck?')
    fireEvent.change(field(), { target: { value: 'Next one' } })
    await answered('Here it is.')
    expect(field()).toBe(before_)
    expect(document.activeElement).toBe(before_)
    expect(field().value).toBe('Next one')
    expect(screen.queryByRole('heading', { name: /What do you need/ })).toBeNull()
    expect(before(queue(), thread())).toBe(true)
    expect(before(thread(), field())).toBe(true)
    expect(chips()).toHaveLength(0)
  })

  it('offers the Guided Tour', () => {
    open()
    expect(screen.getByRole('button', { name: 'Take A Guided Tour' })).toBeTruthy()
  })
})

describe('Mortar AI sidebar', () => {
  const aside = () => screen.getByRole('complementary', { name: 'Sidebar' })
  const inert = (el: Element) => el.closest('[inert]') !== null

  it('collapses to one button that goes to the dashboard, and stores it for both views', () => {
    open()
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

  it('opens collapsed when the stored value says so', () => {
    localStorage.setItem('mortar.sidebar.collapsed', '1')
    open()
    expect(aside().getAttribute('data-state')).toBe('collapsed')
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeTruthy()
  })
})

describe('Mortar AI composer and thread', () => {
  it('sends on Enter, not on Shift+Enter, and keeps focus in the field', async () => {
    open()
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
    open()
    expect(screen.queryByRole('log')).toBeNull()
    send('Slow one')
    expect(thread().getAttribute('aria-busy')).toBe('true')
    await act(async () => finish())
    expect(thread().getAttribute('aria-busy')).toBe('false')
    expect(within(thread()).getByRole('heading', { name: 'Question 1' })).toBeTruthy()
  })

  it('draws each cited booking as a card', async () => {
    mocks.ask.mockImplementation(answers('One booking.', [], ['BK-9001']))
    open()
    send('Which?')
    await answered('One booking.')
    const card = within(thread()).getByRole('link', { name: /BK-9001/ })
    expect(card.getAttribute('href')).toBe('/bookings/BK-9001')
    expect(card.textContent).toContain(base.bookings.find((b) => b.id === 'BK-9001')!.buyer.name)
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
    open()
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
    open()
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
    open()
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
    open()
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
    open()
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
    open()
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
          <Dialog open>
            <DialogContent>
              <AskPanel onNavigate={() => {}} initialQuestion="Add a task" />
            </DialogContent>
          </Dialog>
        </PersonaProvider>
      </MemoryRouter>
    )
    await answered('Please review.')
    expect(card()).toBe(onPage)
  })
})
