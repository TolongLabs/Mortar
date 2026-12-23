/** The one sidebar around Mortar AI and the dashboard, and what a press on Today does. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE, STORIES } from '@mortar/core'
import { App } from '@/App'
import { ChatProvider } from '@/components/brain/ChatProvider'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'

const mocks = vi.hoisted(() => ({ ask: vi.fn(), snapshot: null as unknown }))
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({
    snapshot: mocks.snapshot,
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
  fetchTellContext: () => new Promise(() => {}),
  fetchBrief: async () => ({ ready: [], first: false, rows: [] }),
  fetchChats: async () => ({ today: null, earlierDays: [], bookings: [] })
}))
// The dashboard screen is not under test, only what is around it.
vi.mock('@/pages/ChasePage', () => ({ ChasePage: () => <p>Today Screen</p> }))

/** `lg` and up, or a phone. Reduced motion is on for neither. */
let desktop = true
type Played = { on: Element; options: KeyframeAnimationOptions | number }
let played: Played[]
let scrolled: ScrollToOptions[]
/** Holds every play before its end. */
let hold: boolean

beforeEach(() => {
  desktop = true
  hold = false
  played = []
  scrolled = []
  localStorage.clear()
  window.matchMedia = ((query: string) => ({
    matches: query.includes('min-width') && desktop,
    addEventListener: () => {},
    removeEventListener: () => {}
  })) as unknown as typeof window.matchMedia
  mocks.snapshot = {
    bookings: STORIES.map((s) => s.booking).filter((b) => b.salesOwner === 'Nurul Aina'),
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
  mocks.ask.mockReset().mockImplementation(async (_input: unknown, onEvent: (event: unknown) => void) => {
    onEvent({ type: 'answer', answer: { answer: 'Here it is.', citations: [] } })
  })
  // jsdom plays and scrolls nothing. Each play ends as it starts.
  Element.prototype.animate = function (_frames, options) {
    played.push({ on: this, options: options! })
    const play = { currentTime: 0, cancel: () => {}, finished: Promise.resolve() } as unknown as Animation
    queueMicrotask(() => !hold && act(() => void play.onfinish?.(new Event('finish') as AnimationPlaybackEvent)))
    return play
  }
  Element.prototype.scrollTo = function (this: Element, to: ScrollToOptions) {
    if (this.matches('[data-thread]')) scrolled.push(to)
  } as Element['scrollTo']
})
afterEach(() => {
  vi.restoreAllMocks()
  delete (Element.prototype as Partial<Element>).animate
  delete (Element.prototype as Partial<Element>).scrollTo
})

async function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <App />
          </ChatProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
  await act(async () => {})
}
const press = (el: Element) => act(async () => void fireEvent.click(el))
const link = (name: string) => screen.getByRole('link', { name })
const field = () => screen.getByLabelText('Ask about your bookings') as HTMLTextAreaElement
/** The rings that left the question box. */
const rings = () => played.filter((p) => p.on === field().parentElement)
async function openThread() {
  await press(screen.getByRole('button', { name: 'New booking thread' }))
  await press(within(screen.getByRole('list', { name: 'Bookings' })).getAllByRole('button')[0]!)
}

describe('one sidebar for both views', () => {
  it('keeps everything above and below its middle, and the focus, when the view changes', async () => {
    await open('/ai')
    const shared = () => [
      document.querySelector('[data-sidebar]'),
      link('Mortar home'),
      screen.getByRole('navigation', { name: 'Switch view' }),
      screen.getByRole('button', { name: 'Search bookings' }),
      screen.getByRole('button', { name: /Open profile menu/ }),
      screen.getByRole('radiogroup', { name: 'Theme' })
    ]
    const before = shared()
    expect(played).toEqual([])
    for (const [to, there, gone] of [
      ['Dashboard', 'Add', 'New booking thread'],
      ['Mortar AI', 'New booking thread', 'Add']
    ] as const) {
      link(to).focus()
      await press(link(to))
      shared().forEach((el, i) => expect(el).toBe(before[i]))
      expect(document.activeElement).toBe(link(to))
      expect(screen.getByRole('button', { name: there })).toBeTruthy()
      expect(screen.queryByRole('button', { name: gone })).toBeNull()
    }
    expect(played.length).toBeGreaterThan(0)
  })

  it('keeps the link of the page left lit while the links leave', async () => {
    await open('/chase')
    hold = true
    await press(link('Mortar AI'))
    const pages = screen.getByRole('navigation', { name: 'Pages' })
    expect(pages.closest('[inert]')).toBeTruthy()
    expect(pages.querySelector('[aria-current="page"]')!.textContent).toMatch(/^Overview/)
  })
})

describe('a press on Today', () => {
  it('answers when Today is already open: the tab goes down, and the question box takes the focus with one ring', async () => {
    await open('/ai')
    await press(link('Today'))
    expect(document.activeElement).toBe(field())
    expect(rings()).toHaveLength(1)
    expect(played.filter((p) => p.on.contains(link('Today')))).toHaveLength(1)
  })

  it("moves from a thread to Today's own question box", async () => {
    await open('/ai')
    await openThread()
    const threads = field()
    await press(link('Today'))
    expect(field()).not.toBe(threads)
    expect(document.activeElement).toBe(field())
    expect(rings()).toHaveLength(1)
  })

  it('brings the newest turn into view', async () => {
    await open('/ai')
    for (const question of ['First?', 'Second?']) {
      fireEvent.change(field(), { target: { value: question } })
      await act(async () => void fireEvent.keyDown(field(), { key: 'Enter' }))
    }
    // jsdom lays nothing out, so the turns are placed here, the newest 300 px down.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return new DOMRect(0, this.textContent!.includes('Second?') && this.matches('[data-turn]') ? 300 : 0, 100, 100)
    })
    await press(link('Today'))
    expect(scrolled).toEqual([{ top: 300, behavior: 'smooth' }])
  })

  it('closes the drawer on a phone without focusing the question box, which still answers', async () => {
    desktop = false
    await open('/ai')
    const menu = screen.getByRole('button', { name: 'Open menu' })
    await press(menu)
    const keyboard = vi.fn()
    field().addEventListener('focus', keyboard)
    await press(link('Today'))
    expect(screen.queryByRole('dialog', { name: 'Navigation' })).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(menu))
    expect(keyboard).not.toHaveBeenCalled()
    expect(rings()).toHaveLength(1)
  })
})
