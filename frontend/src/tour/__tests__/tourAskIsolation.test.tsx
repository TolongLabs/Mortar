/**
 * The Guided Tour's Ask window runs on its own unsaved chat store and the
 * practice server: it shows no real thread, reads or saves nothing on the
 * server, shows no Not Saved warning, and leaves the real Today untouched.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAskContext, todayInMalaysia } from '@mortar/core'
import { ChatProvider } from '@/components/brain/ChatProvider'
import { useChatStore } from '@/components/brain/chatStore'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { PersonaProvider } from '@/lib/persona'
import { ThemeProvider } from '@/hooks/useTheme'
import { TourProvider, useTour } from '../TourProvider'
import { practiceProject, practiceSnapshot } from '../story/practiceCopy'
import { onStage } from '../useStageGuard'

const REAL_TURN = {
  id: 'real-1',
  question: 'Real morning question',
  answer: 'Real morning answer.',
  status: 'complete' as const,
  citations: [],
  blocks: [],
  actions: []
}

vi.mock('@/App', async () => {
  const { AskPanel } = await import('@/components/brain/AskPanel')
  const { useChatStore } = await import('@/components/brain/chatStore')
  const StageAsk = () => {
    const store = useChatStore()!
    return (
      <>
        <output data-testid="stage-turn-count">{store.today.turns.length}</output>
        <Dialog open>
          <DialogContent>
            <AskPanel onNavigate={() => {}} />
          </DialogContent>
        </Dialog>
      </>
    )
  }
  return { App: StageAsk }
})

const fetchSpy = vi.fn(async (url: RequestInfo | URL) => {
  const target = String(url)
  if (target.includes('/api/assistant/chats/c-real')) {
    return new Response(JSON.stringify({ turns: [REAL_TURN] }), {
      headers: { 'content-type': 'application/json' }
    })
  }
  if (target.includes('/api/assistant/chats')) {
    return new Response(
      JSON.stringify({
        today: {
          id: 'c-real',
          day: todayInMalaysia(),
          createdAt: '2026-12-23T01:00:00Z',
          updatedAt: '2026-12-23T01:00:00Z',
          usedAt: '2026-12-23T01:00:00Z',
          questionCount: 1
        },
        earlierDays: [],
        bookings: []
      }),
      { headers: { 'content-type': 'application/json' } }
    )
  }
  if (target.includes('/api/session')) {
    return new Response(JSON.stringify({ profileId: 'sales-nurul-aina' }), {
      headers: { 'content-type': 'application/json' }
    })
  }
  throw new Error(`unexpected fetch: ${target}`)
})

function RealApp() {
  const store = useChatStore()!
  const { start } = useTour()
  return (
    <div>
      <button type="button" onClick={() => void store.load(store.today)}>
        Load Real Today
      </button>
      <button
        type="button"
        onClick={() =>
          void store.send(store.today, {
            question: 'Asked before the tour',
            context: buildAskContext({
              ...practiceSnapshot(practiceProject(todayInMalaysia()), 'quiet'),
              partial: true
            }),
            persona: 'sales-admin'
          })
        }
      >
        Ask For Real
      </button>
      <button type="button" onClick={() => start(0)}>
        Start Tour
      </button>
      <output data-testid="real-questions">{store.today.turns.map((t) => t.question).join('|')}</output>
    </div>
  )
}

beforeEach(() => {
  window.localStorage.clear()
  fetchSpy.mockClear()
  vi.stubGlobal('fetch', fetchSpy)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Guided Tour Ask isolation', () => {
  it('shows no real thread, calls no chat or stream endpoint, and leaves real Today untouched', async () => {
    render(
      <ThemeProvider>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <TourProvider>
              <RealApp />
            </TourProvider>
          </ChatProvider>
        </PersonaProvider>
      </ThemeProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Load Real Today' }))
    await waitFor(() => expect(screen.getByTestId('real-questions').textContent).toBe('Real morning question'))
    fetchSpy.mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'Start Tour' }))
    expect(await screen.findByTestId('stage-turn-count', undefined, { timeout: 5000 })).toBeTruthy()
    expect(screen.getByTestId('stage-turn-count').textContent).toBe('0')
    expect(screen.queryByText('Real morning question')).toBeNull()
    expect(screen.queryByText('Loading Thread')).toBeNull()

    const field = screen.getByLabelText('Ask about your bookings')
    onStage(() => {
      fireEvent.change(field, { target: { value: 'Which documents are we still chasing?' } })
      fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    })
    await waitFor(() => expect(screen.getByText('Counted From Your Bookings')).toBeTruthy())
    expect(screen.queryByText('Not Saved')).toBeNull()

    const chatOrStreamCalls = fetchSpy.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes('/api/assistant/'))
    expect(chatOrStreamCalls).toEqual([])

    act(() => {
      fireEvent.keyDown(document.body, { key: 'Escape' })
    })
    expect(await screen.findByTestId('real-questions')).toBeTruthy()
    expect(screen.getByTestId('real-questions').textContent).toBe('Real morning question')
  })

  it('sends a question asked before the tour to the real server, not the practice one', async () => {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    const real = fetchSpy.getMockImplementation()!
    fetchSpy.mockImplementation(async (url) => {
      if (String(url).includes('/api/assistant/stream')) return new Response('', { status: 500 })
      if (String(url).endsWith('/api/assistant/chats')) await held
      return real(url)
    })
    render(
      <ThemeProvider>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <TourProvider>
              <RealApp />
            </TourProvider>
          </ChatProvider>
        </PersonaProvider>
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ask For Real' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start Tour' }))
    await screen.findByTestId('stage-turn-count', undefined, { timeout: 5000 })
    release()
    const calls = () => fetchSpy.mock.calls.map(([url]) => String(url))
    await waitFor(() => expect(calls().some((url) => url.includes('/api/assistant/stream'))).toBe(true))
    expect(calls().some((url) => url.includes('/api/assistant/chats/c-real'))).toBe(true)
    fetchSpy.mockImplementation(real)
  })
})
