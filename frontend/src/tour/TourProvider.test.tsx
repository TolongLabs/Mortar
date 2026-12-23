/**
 * The Guided Tour as a person meets it: one story for every role, run on a
 * practice copy in place of the app, and gone without a trace when it ends.
 * The app itself is a small stand-in here, so these tests cover the tour's own
 * plumbing; `tourAnchors.test.tsx` draws every step on the real pages.
 */
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { profileFor } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { ApiError } from '@/lib/api'
import { PersonaProvider, usePersona } from '@/lib/persona'
import { practiceServer } from '@/lib/practice'
import { TourButton } from './TourButton'
import { TourProvider, useTour } from './TourProvider'
import { practiceProject, practiceSnapshot, practiceSnapshotFor, STORY_BOOKING } from './story/practiceCopy'
import { createPracticeServer, PRACTICE_APPROVE_ID } from './story/practiceServer'
import { TOUR_STEPS, chapterStart } from './story/script'

const pageClick = vi.hoisted(() => vi.fn())
const pageKey = vi.hoisted(() => vi.fn())
const pageShortcut = vi.hoisted(() => vi.fn())

vi.mock('@/App', async () => {
  const { useLocation } = await import('react-router-dom')
  const { usePersona } = await import('@/lib/persona')
  const { useSnapshot } = await import('@/lib/data')
  const { useEffect } = await import('react')
  const { useChatStore } = await import('@/components/brain/chatStore')
  return {
    App: function StagePage() {
      // A page shortcut bound the way the Sales Chart binds its own, when the page first draws.
      useEffect(() => {
        window.addEventListener('keydown', pageShortcut, true)
        return () => window.removeEventListener('keydown', pageShortcut, true)
      }, [])
      const chats = useChatStore()!
      const { pathname } = useLocation()
      const { profile } = usePersona()
      const { snapshot } = useSnapshot()
      return (
        <main>
          <output data-testid="stage-route">{pathname}</output>
          <output data-testid="stage-thread">{chats.active.bookingId}</output>
          <output data-testid="stage-profile">{profile.name}</output>
          <output data-testid="stage-sees-lim">
            {String(snapshot?.bookings.some((booking) => booking.id === 'BK-9004'))}
          </output>
          <section data-tour="ai-today-cards">
            <a data-tour="ai-review-reading" href="#reading">
              Review Reading
            </a>
          </section>
          <section data-tour="proposal-card">
            <button
              type="button"
              data-tour="proposal-approve"
              onClick={() => {
                pageClick()
                void chats.decide(chats.active.id, PRACTICE_APPROVE_ID, 'approve', async () => {})
              }}
            >
              Approve
            </button>
          </section>
          <section data-tour="forecast-map">
            <button type="button" onMouseOver={pageClick}>
              Map Marker
            </button>
          </section>
          <button type="button" onClick={pageClick}>
            Page Button
          </button>
          <input aria-label="Page Field" onKeyDown={pageKey} />
        </main>
      )
    }
  }
})

const QUIET = TOUR_STEPS.findIndex((step) => step.title === 'It Has Already Looked')
const APPROVE = TOUR_STEPS.findIndex((step) => step.title === 'Ask, Then Approve')
const EMAIL = TOUR_STEPS.findIndex((step) => step.title === 'An Email Finds Its Booking')
const MAP = TOUR_STEPS.findIndex((step) => step.title === 'What Lim Was Looking At')
const LAST = TOUR_STEPS.length - 1

function RealPage() {
  const { pathname, search } = useLocation()
  const { profile } = usePersona()
  const { start } = useTour()
  return (
    <>
      <p>The Real App</p>
      <output data-testid="real-route">{pathname + search}</output>
      <output data-testid="real-profile">{profile.id}</output>
      <button type="button" onClick={() => start(QUIET)}>
        Start At The Quiet One
      </button>
      <button type="button" onClick={() => start(APPROVE)}>
        Start At Approve
      </button>
      <button type="button" onClick={() => start(EMAIL)}>
        Start At The Email
      </button>
      <button type="button" onClick={() => start(MAP)}>
        Start At The Map
      </button>
      <button type="button" onClick={() => start(LAST)}>
        Start At The End
      </button>
      <TourButton />
    </>
  )
}

function renderApp() {
  return render(
    <ThemeProvider>
      <PersonaProvider>
        <TourProvider>
          <MemoryRouter initialEntries={['/bookings?stage=loan_applied']}>
            <RealPage />
          </MemoryRouter>
        </TourProvider>
      </PersonaProvider>
    </ThemeProvider>
  )
}

// The whole app starts inside the tour, which takes over a second on a busy machine.
configure({ asyncUtilTimeout: 10_000 })

const card = () => document.querySelector<HTMLElement>('[data-tour-card]')
const title = () => card()?.querySelector('h2')?.textContent
const layer = () => document.querySelector<HTMLElement>('[data-tour-layer]')

async function startTour() {
  fireEvent.click(screen.getByRole('button', { name: 'Take A Guided Tour' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Start Tour' }))
  await waitFor(() => expect(title()).toBe(TOUR_STEPS[0].title))
}

async function startAt(name: string, index: number) {
  fireEvent.click(screen.getByRole('button', { name }))
  await waitFor(() => expect(title()).toBe(TOUR_STEPS[index].title))
}

/** Longer than a double press, so the next press counts as a new one. */
const pause = () => act(() => new Promise((resolve) => setTimeout(resolve, 450)))

async function endWithEscape() {
  fireEvent.keyDown(document.body, { key: 'Escape' })
  await screen.findByText('The Real App')
}

/** Every request a page makes; static files may load, nothing may reach `/api`. */
// A server call fails at once, so the next page's calls are still made and counted.
const fetchCalls = vi.fn((url: RequestInfo | URL) =>
  String(url).includes('/api/')
    ? Promise.reject(new TypeError('No server in this test'))
    : new Promise<Response>(() => {})
)
const serverCalls = () => fetchCalls.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('/api/'))

describe('TourProvider', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = () => {}
    window.scrollTo = () => {}
  })

  beforeEach(() => {
    window.localStorage.clear()
    window.localStorage.setItem('mortar.profile', 'manager')
    vi.mocked(pageClick).mockClear()
    vi.mocked(pageKey).mockClear()
    vi.mocked(pageShortcut).mockClear()
    fetchCalls.mockClear()
    vi.stubGlobal('fetch', fetchCalls)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.querySelectorAll('[data-tour-layer]').forEach((element) => element.remove())
  })

  it('offers one story for every role, with no role to pick', async () => {
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'Take A Guided Tour' }))
    const dialog = await screen.findByRole('dialog', { name: 'Take A Guided Tour?' })
    expect(within(dialog).getByText(/Follow one booking/)).toBeTruthy()
    expect(within(dialog).getByText(/practice copy that resets itself/)).toBeTruthy()
    expect(within(dialog).queryByRole('combobox')).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Not Now' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Start Tour' })).toBeTruthy()
  })

  it('shows Lim’s journey as his case page does, with his papers on file and the bank still to decide', async () => {
    renderApp()
    await startTour()
    const stops = within(screen.getByRole('list', { name: 'Lim’s Booking' })).getAllByRole('listitem')
    expect(stops.map((stop) => stop.textContent?.endsWith(', Done'))).toEqual([true, true, true, false, false])
  })

  it('takes the app off the page while the tour runs, and puts it back where it was', async () => {
    renderApp()
    await startTour()
    expect(screen.queryByText('The Real App')).toBeNull()
    expect(screen.getByTestId('stage-route').textContent).toBe('/ai')
    expect(screen.queryByRole('button', { name: 'Take A Guided Tour' })).toBeNull()
    await endWithEscape()
    expect(screen.getByTestId('real-route').textContent).toBe('/bookings?stage=loan_applied')
    expect(screen.getByTestId('real-profile').textContent).toBe('manager')
    expect(card()).toBeNull()
  })

  it('shows each step as the person whose screen it is, without signing in as them', async () => {
    renderApp()
    await startTour()
    expect(screen.getByTestId('stage-profile').textContent).toBe('Nurul Aina')
    fireEvent.click(screen.getByRole('button', { name: /^The Booking · 1 Of/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Legal' }))
    await waitFor(() => expect(title()).toBe('Meet Arvind, Legal'))
    expect(screen.getByTestId('stage-profile').textContent).toBe('Arvind Raj')
    expect(screen.getByTestId('stage-sees-lim').textContent).toBe('true')
    expect(window.localStorage.getItem('mortar.profile')).toBe('manager')
  })

  it('sends nothing to the server and leaves the browser’s saved data exactly as it was', async () => {
    window.localStorage.setItem('mortar.whatWorks', JSON.stringify({ sample: 2, run: 1, before: null }))
    const before = { ...window.localStorage }
    renderApp()
    await startTour()
    for (let i = 0; i < 12; i++) {
      act(() => {
        fireEvent.keyDown(document.body, { key: 'ArrowRight' })
      })
      await waitFor(() => expect(title()).toBe(TOUR_STEPS[i + 1].title))
    }
    await endWithEscape()
    expect(serverCalls()).toEqual([])
    expect({ ...window.localStorage }).toEqual(before)
  })

  it('answers the pages from the practice copy only while the tour runs', async () => {
    renderApp()
    expect(practiceServer()).toBeNull()
    await startTour()
    expect(practiceServer()).not.toBeNull()
    await endWithEscape()
    expect(practiceServer()).toBeNull()
  })

  it('starts What Works from nothing, and puts this browser’s own run back after', async () => {
    window.localStorage.setItem('mortar.whatWorks', JSON.stringify({ sample: 2, run: 1, before: null }))
    vi.resetModules()
    const store = await import('@/lib/whatWorks')
    expect(store.keptStep()).toBe('compare_nearby')
    const saved = window.localStorage.getItem('mortar.whatWorks')
    const restore = store.practiseWhatWorks()
    expect(store.keptStep()).toBeNull()
    store.runSample(1, 1)
    store.undoWhatWorks()
    expect(window.localStorage.getItem('mortar.whatWorks')).toBe(saved)
    restore()
    expect(store.keptStep()).toBe('compare_nearby')
  })

  it('moves on when the lit button on the page is pressed, as the card’s own button does', async () => {
    renderApp()
    await startAt('Start At The Email', EMAIL)
    expect(within(card()!).getByRole('button', { name: 'Review Reading' })).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Review Reading' }))
    await waitFor(() => expect(title()).toBe(TOUR_STEPS[EMAIL + 1].title))
    // The next step is that email, in Lim's own thread.
    expect(screen.getByTestId('stage-route').textContent).toBe('/ai')
    expect(screen.getByTestId('stage-thread').textContent).toBe('BK-9004')
  })

  it('approves step 8 in place without calling the server and turns the card button into Next', async () => {
    renderApp()
    await startAt('Start At Approve', APPROVE)
    expect(within(card()!).getByRole('button', { name: 'Approve' })).toBeTruthy()
    fireEvent.click(within(card()!).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(within(card()!).getByRole('button', { name: 'Next' })).toBeTruthy())
    expect(title()).toBe(TOUR_STEPS[APPROVE].title)
    expect(pageClick).toHaveBeenCalledTimes(1)
    expect(serverCalls()).toEqual([])
    await pause()
    fireEvent.click(within(card()!).getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(title()).toBe(TOUR_STEPS[APPROVE + 1].title))
  })

  it('approves step 8 in place when the ringed Approve button on the page is clicked directly', async () => {
    renderApp()
    await startAt('Start At Approve', APPROVE)
    fireEvent.click(document.querySelector<HTMLElement>('[data-tour="proposal-approve"]')!)
    await waitFor(() => expect(within(card()!).getByRole('button', { name: 'Next' })).toBeTruthy())
    expect(pageClick).toHaveBeenCalledTimes(1)
    expect(serverCalls()).toEqual([])
  })

  it('asks for the approval again when the person comes back to step 8', async () => {
    renderApp()
    await startAt('Start At Approve', APPROVE)
    for (let visit = 1; visit <= 2; visit++) {
      fireEvent.click(within(card()!).getByRole('button', { name: 'Approve' }))
      await waitFor(() => expect(within(card()!).getByRole('button', { name: 'Next' })).toBeTruthy())
      await pause()
      fireEvent.click(within(card()!).getByRole('button', { name: 'Next' }))
      await waitFor(() => expect(title()).toBe(TOUR_STEPS[APPROVE + 1].title))
      fireEvent.click(within(card()!).getByRole('button', { name: 'Back' }))
      await waitFor(() => expect(title()).toBe(TOUR_STEPS[APPROVE].title))
    }
  })

  it('stays on step 8 when Approve is pressed twice quickly', async () => {
    renderApp()
    await startAt('Start At Approve', APPROVE)
    fireEvent.click(within(card()!).getByRole('button', { name: 'Approve' }))
    const next = await waitFor(() => within(card()!).getByRole('button', { name: 'Next' }))
    fireEvent.click(next)
    expect(title()).toBe(TOUR_STEPS[APPROVE].title)
  })

  it('goes back to the page it covered, even after the browser’s Back', async () => {
    window.history.replaceState({ at: 'chase' }, '', '/chase')
    renderApp()
    await startTour()
    // What Back does under the tour: the address changes and nothing on the page hears it.
    window.history.replaceState(null, '', '/ai')
    await endWithEscape()
    expect(window.location.pathname).toBe('/chase')
    expect(window.history.state).toEqual({ at: 'chase' })
  })

  it('reaches the map with the keyboard on its own step only', async () => {
    renderApp()
    await startAt('Start At The Map', MAP)
    const marker = screen.getByRole('button', { name: 'Map Marker' })
    const tabbed = () => {
      const seen = new Set<Element | null>()
      for (let i = 0; i < 15; i++) {
        fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
        seen.add(document.activeElement)
      }
      return seen
    }
    expect(tabbed().has(marker)).toBe(true)
    act(() => marker.focus())
    await act(async () => {})
    expect(document.activeElement).toBe(marker)
    fireEvent.click(within(card()!).getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(title()).toBe(TOUR_STEPS[MAP + 1].title))
    expect(tabbed().has(screen.getByRole('button', { name: 'Map Marker' }))).toBe(false)
  })

  it('opens the chapters when the pointer comes to the bookmark from the page', async () => {
    renderApp()
    await startTour()
    const bookmark = layer()!.querySelector<HTMLElement>('[data-tour-bookmark]')!
    act(() => card()!.querySelector<HTMLElement>('[data-tour-next]')!.focus())
    fireEvent.mouseOut(screen.getByRole('button', { name: 'Page Button' }), { relatedTarget: bookmark })
    await waitFor(() => expect(bookmark.getAttribute('aria-expanded')).toBe('true'))
  })

  it('lets the person point at the map on its own step only', async () => {
    renderApp()
    await startAt('Start At The Map', MAP)
    fireEvent.mouseOver(screen.getByRole('button', { name: 'Map Marker' }))
    expect(pageClick).toHaveBeenCalledTimes(1)
    fireEvent.click(within(card()!).getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(title()).toBe(TOUR_STEPS[MAP + 1].title))
    fireEvent.mouseOver(screen.getByRole('button', { name: 'Map Marker' }))
    expect(pageClick).toHaveBeenCalledTimes(1)
  })

  it('ignores every other press and keystroke meant for the page', async () => {
    renderApp()
    await startAt('Start At The Quiet One', QUIET)
    fireEvent.click(screen.getByRole('button', { name: 'Page Button' }))
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Page Field' }), { key: 'a' })
    expect(pageClick).not.toHaveBeenCalled()
    expect(pageKey).not.toHaveBeenCalled()
    expect(title()).toBe(TOUR_STEPS[QUIET].title)
  })

  it('keeps shortcuts and the wheel from the page, even while focus is on the story', async () => {
    renderApp()
    await startAt('Start At The Quiet One', QUIET)
    const heard = vi.fn()
    window.addEventListener('keydown', heard)
    const pageButton = screen.getByRole('button', { name: 'Page Button' })
    pageButton.addEventListener('wheel', heard)
    pageButton.addEventListener('mouseover', heard)
    fireEvent.keyDown(card()!.querySelector<HTMLElement>('[data-tour-next]')!, { key: 'k', ctrlKey: true })
    fireEvent.keyDown(card()!.querySelector<HTMLElement>('[data-tour-next]')!, { key: '/' })
    fireEvent.wheel(pageButton, { deltaY: 100, ctrlKey: true })
    fireEvent.mouseOver(pageButton)
    window.removeEventListener('keydown', heard)
    expect(heard).not.toHaveBeenCalled()
    expect(pageShortcut).not.toHaveBeenCalled()
    expect(title()).toBe(TOUR_STEPS[QUIET].title)
  })

  it('opens the chapters when the bookmark gets focus during the tour', async () => {
    renderApp()
    await startTour()
    const bookmark = layer()!.querySelector<HTMLElement>('[data-tour-bookmark]')!
    act(() => bookmark.focus())
    await waitFor(() => expect(bookmark.getAttribute('aria-expanded')).toBe('true'))
    act(() => card()!.querySelector<HTMLElement>('[data-tour-next]')!.focus())
    await waitFor(() => expect(bookmark.getAttribute('aria-expanded')).toBe('false'))
  })

  it('steps with the arrow keys and ends with Escape', async () => {
    renderApp()
    await startTour()
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    await waitFor(() => expect(title()).toBe(TOUR_STEPS[1].title))
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    await waitFor(() => expect(title()).toBe(TOUR_STEPS[2].title))
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    await waitFor(() => expect(title()).toBe(TOUR_STEPS[1].title))
    await endWithEscape()
    expect(screen.getByText('The Real App')).toBeTruthy()
  })

  it('keeps Tab inside the story, so the keyboard never lands on the page behind it', async () => {
    renderApp()
    await startTour()
    await waitFor(() => expect(layer()?.contains(document.activeElement)).toBe(true))
    const next = card()!.querySelector<HTMLElement>('[data-tour-next]')!
    const bookmark = layer()!.querySelector<HTMLElement>('[data-tour-bookmark]')!
    act(() => next.focus())
    fireEvent.keyDown(next, { key: 'Tab' })
    expect(document.activeElement).toBe(bookmark)
    fireEvent.keyDown(bookmark, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(next)
    expect(document.activeElement?.closest('main')).toBeNull()
  })

  it('takes focus back from a page part that grabs it, such as a dialog the story opened', async () => {
    renderApp()
    await startAt('Start At The Quiet One', QUIET)
    act(() => screen.getByRole('textbox', { name: 'Page Field' }).focus())
    await waitFor(() => expect(document.activeElement?.hasAttribute('data-tour-next')).toBe(true))
  })

  it('offers to carry on from the step a person left at', async () => {
    renderApp()
    await startAt('Start At The Quiet One', QUIET)
    await endWithEscape()
    fireEvent.click(screen.getByRole('button', { name: 'Take A Guided Tour' }))
    const dialog = await screen.findByRole('dialog', { name: 'Take A Guided Tour?' })
    expect(within(dialog).getByRole('button', { name: 'Start Again' })).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: 'Not Now' })).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Carry On' }))
    await waitFor(() => expect(title()).toBe(TOUR_STEPS[QUIET].title))
    expect(screen.queryByText('The Real App')).toBeNull()
  })

  it('starts a finished story from the beginning next time', async () => {
    renderApp()
    await startAt('Start At The End', LAST)
    expect(within(card()!).getByRole('button', { name: 'Start Again' })).toBeTruthy()
    fireEvent.click(within(card()!).getByRole('button', { name: 'Finish' }))
    await screen.findByText('The Real App')
    fireEvent.click(screen.getByRole('button', { name: 'Take A Guided Tour' }))
    const dialog = await screen.findByRole('dialog', { name: 'Take A Guided Tour?' })
    expect(within(dialog).queryByRole('button', { name: 'Carry On' })).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Start Tour' })).toBeTruthy()
  })

  it('goes back to the first step from the last card', async () => {
    renderApp()
    await startAt('Start At The End', LAST)
    fireEvent.click(within(card()!).getByRole('button', { name: 'Start Again' }))
    await waitFor(() => expect(title()).toBe(TOUR_STEPS[0].title))
  })

  it('gives focus back to the tour button once the app is back', async () => {
    renderApp()
    await startTour()
    await endWithEscape()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Take A Guided Tour' })))
  })

  it('jumps to a chapter from the bar, as that chapter’s person', async () => {
    renderApp()
    await startTour()
    fireEvent.click(screen.getByRole('button', { name: /^The Booking · 1 Of/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Manager' }))
    await waitFor(() => expect(title()).toBe(TOUR_STEPS[chapterStart('Manager')].title))
    expect(screen.getByTestId('stage-profile').textContent).toBe('Robert Khoo')
  })

  it('keeps nothing of a tour across a reload', async () => {
    const stored = () => JSON.stringify([{ ...window.localStorage }, { ...window.sessionStorage }])
    const before = stored()
    const { unmount } = renderApp()
    await startAt('Start At The Quiet One', QUIET)
    // The page goes away mid-story, as a reload takes it.
    unmount()
    expect(stored()).toBe(before)
    expect(practiceServer()).toBeNull()
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'Take A Guided Tour' }))
    const dialog = await screen.findByRole('dialog', { name: 'Take A Guided Tour?' })
    expect(within(dialog).queryByRole('button', { name: 'Carry On' })).toBeNull()
  })

  it('draws the story in its own layer, which keeps its presses from the page’s dialogs', async () => {
    renderApp()
    await startTour()
    expect(document.body.lastElementChild).toBe(layer())
    const heard = vi.fn()
    document.body.addEventListener('pointerdown', heard)
    fireEvent.pointerDown(card()!)
    document.body.removeEventListener('pointerdown', heard)
    expect(heard).not.toHaveBeenCalled()
    await endWithEscape()
    expect(layer()).toBeNull()
  })
})

describe('starting and leaving', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = () => {}
    window.scrollTo = () => {}
  })

  afterEach(() => {
    document.querySelectorAll('[data-tour-layer]').forEach((element) => element.remove())
  })

  it('closes the offer on Not Now and leaves the app as it was', async () => {
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'Take A Guided Tour' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Not Now' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(card()).toBeNull()
    expect(screen.getByText('The Real App')).toBeTruthy()
  })

  it('ends from the bar’s End Tour, and has no Back on the first step', async () => {
    renderApp()
    await startTour()
    expect(within(card()!).getByRole('button', { name: 'Back' }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /^The Booking · 1 Of/ }))
    fireEvent.click(screen.getByRole('button', { name: 'End Tour' }))
    await screen.findByText('The Real App')
    expect(card()).toBeNull()
  })
})

describe('the practice server', () => {
  const project = practiceProject('2026-12-17')
  let beat: Parameters<typeof practiceSnapshot>[1] = 'quiet'
  const serve = createPracticeServer(() => practiceSnapshot(project, beat))

  it('answers the reads the story’s pages make', async () => {
    expect(await serve('/api/health')).toMatchObject({ ok: true })
    expect(await serve('/api/settings')).toHaveProperty('settings.projectName')
    expect(await serve('/api/tell-context')).toEqual({ offers: {}, bankers: {} })
  })

  it('reads Lim as unsure until he says he is staying', async () => {
    beat = 'quiet'
    expect(await serve(`/api/bookings/${STORY_BOOKING}/signals`)).toMatchObject({ hesitation: { score: 1 } })
    beat = 'lim-stays'
    expect(await serve(`/api/bookings/${STORY_BOOKING}/signals`)).toMatchObject({ hesitation: { score: 0 } })
  })

  it('lists Lim’s papers as the story has them so far', async () => {
    beat = 'quiet'
    expect(await serve(`/api/bookings/${STORY_BOOKING}/documents`)).toEqual({ documents: [] })
    beat = 'payslip-in'
    const { documents } = (await serve(`/api/bookings/${STORY_BOOKING}/documents`)) as {
      documents: { fileName: string }[]
    }
    expect(documents.map((paper) => paper.fileName)).toEqual(['lim-payslips.pdf'])
  })

  it('files the dropped payslip on Lim’s booking, with a while to undo it', async () => {
    beat = 'payslip-in'
    const body = new FormData()
    body.append('file', new File(['%PDF'], 'lim-payslips.pdf'))
    const { result } = (await serve('/api/documents', { method: 'POST', body })) as {
      result: { outcome: string; bookingId: string; undoUntil: string }
    }
    expect(result.outcome).toBe('auto')
    expect(result.bookingId).toBe(STORY_BOOKING)
    expect(Date.parse(result.undoUntil)).toBeGreaterThan(Date.now())
  })

  it('refuses, and says so, any call the story did not plan for', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(serve('/api/events', { method: 'POST', body: '{}' })).rejects.toBeInstanceOf(ApiError)
    expect(said).toHaveBeenCalledWith('The Guided Tour has no practice answer for POST /api/events')
    said.mockRestore()
  })
})

describe('the practice copy', () => {
  const project = practiceProject('2026-12-17')

  it('shows each person only the bookings their real session would', () => {
    const nurul = practiceSnapshotFor(project, 'quiet', profileFor('sales-nurul-aina')!)
    const robert = practiceSnapshotFor(project, 'quiet', profileFor('manager')!)
    expect(nurul.bookings.every((booking) => booking.salesOwner === 'Nurul Aina')).toBe(true)
    expect(robert.bookings.length).toBeGreaterThan(nurul.bookings.length)
  })

  it('moves the calendar with the story, with the payslips arriving today', () => {
    expect(practiceSnapshot(project, 'quiet').meta.referenceDate).toBe('2026-12-13')
    expect(practiceSnapshot(project, 'payslip-in').meta.referenceDate).toBe('2026-12-17')
    expect(practiceSnapshot(project, 'next-morning').meta.referenceDate).toBe('2026-12-28')
    const latest = (beat: Parameters<typeof practiceSnapshot>[1]) =>
      practiceSnapshot(project, beat)
        .events.filter((event) => event.bookingId === STORY_BOOKING)
        .map((event) => event.recordedAt.slice(0, 10))
        .sort()
        .at(-1)
    expect(latest('signed')).toBe('2026-12-27')
  })

  it('signs the SPA on the day Arvind set for it', () => {
    const appointment = practiceSnapshot(project, 'date-set').events.find(
      (event) => event.kind === 'spa_appointment_set' && event.bookingId === STORY_BOOKING
    )
    const signing = practiceSnapshot(project, 'signed').events.find(
      (event) => event.kind === 'spa_signed' && event.bookingId === STORY_BOOKING
    )
    expect(appointment?.note).toBe(`Appointment On ${signing?.occurredAt.slice(0, 10)}`)
  })
})
