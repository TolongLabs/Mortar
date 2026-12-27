import { StrictMode } from 'react'
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '@mortar/core'
import {
  DEFAULT_PROJECT_SETTINGS,
  DEFAULT_SEED,
  DEMO_PROFILES,
  FORECAST_DOCUMENT_QUESTIONS,
  PLAYBOOKS,
  REFERENCE_DATE,
  STORIES,
  generate
} from '@mortar/core'
import { PersonaProvider, usePersona } from '@/lib/persona'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { AskPanel } from '../AskPanel'
import { ChatProvider } from '../ChatProvider'

const mocks = vi.hoisted(() => ({
  decideAssistantAction: vi.fn(),
  refresh: vi.fn(),
  importBookings: vi.fn(),
  postTask: vi.fn(),
  askAssistantStream: vi.fn()
}))

// The canonical dataset, so the answers under test are the real ones rather
// than a fixture that could disagree with what ships.
const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
const SNAP: Snapshot = {
  bookings: [...generated.bookings, ...STORIES.map((s) => s.booking)],
  applications: [...generated.applications, ...STORIES.flatMap((s) => s.applications)],
  events: [...generated.events, ...STORIES.flatMap((s) => s.events)],
  messages: STORIES.flatMap((s) => s.messages),
  playbooks: PLAYBOOKS,
  tasks: [],
  extractions: [],
  signals: [],
  nextActions: [],
  meta: { seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, resetAt: null }
}
let activeSnapshot = SNAP

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: activeSnapshot, loading: false, error: null, refresh: mocks.refresh }),
  useCases: () => []
}))

// The announcement for screen readers repeats the answer; these queries are about what is on screen.
configure({ defaultIgnore: 'script, style, [data-announcer]' })

vi.mock('@/lib/api', () => ({
  decideAssistantAction: mocks.decideAssistantAction,
  fetchInventory: async () => ({ held: [] }),
  fetchProjectSettings: async () => ({ settings: DEFAULT_PROJECT_SETTINGS }),
  importBookings: mocks.importBookings,
  askAssistantStream: mocks.askAssistantStream,
  postTask: mocks.postTask,
  fetchChats: vi.fn().mockResolvedValue({ today: null, earlierDays: [], bookings: [] }),
  fetchChat: vi.fn().mockResolvedValue({ turns: [] })
}))

vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))

function renderPanel(path = '/', onNavigate = vi.fn()) {
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <PersonaProvider>
            <ChatProvider>
              <Dialog open>
                <DialogContent>
                  <AskPanel onNavigate={onNavigate} />
                </DialogContent>
              </Dialog>
            </ChatProvider>
          </PersonaProvider>
        )
      }
    ],
    { initialEntries: [path] }
  )
  render(<RouterProvider router={router} />)
  return router
}

function strictPanel(question: string, panelKey = 'profile-a') {
  return (
    <StrictMode>
      <MemoryRouter>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <Dialog open>
              <DialogContent>
                <AskPanel key={panelKey} onNavigate={vi.fn()} initialQuestion={question} />
              </DialogContent>
            </Dialog>
          </ChatProvider>
        </PersonaProvider>
      </MemoryRouter>
    </StrictMode>
  )
}

/** The server refusing to run a model, which is what an unset key looks like. */
const noModel = () => {
  const err = new Error('Ask Mortar AI is not set up')
  Object.assign(err, { status: 503 })
  return Promise.reject(err)
}

const ask = (question: string) =>
  fireEvent.change(screen.getByLabelText('Ask about your bookings'), { target: { value: question } })
const submit = () => fireEvent.click(screen.getByRole('button', { name: /^Ask$/ }))
const chip = (text: string) => fireEvent.click(screen.getByText(text))

describe('AskPanel', () => {
  /** Waits for an answer's words, and for its turn to end: the words show just before it, the cards and Send with it. */
  async function answered(text: string) {
    await screen.findByText(text)
    await waitFor(() => expect(screen.getByRole('log').getAttribute('aria-busy')).toBe('false'))
  }

  beforeEach(() => {
    window.localStorage.clear()
    activeSnapshot = SNAP
    mocks.importBookings.mockReset().mockResolvedValue({ importId: 'chat-1', bookings: [{ id: 'BK-9912' }] })
    mocks.refresh.mockReset()
    mocks.postTask.mockReset().mockResolvedValue({})
    mocks.askAssistantStream.mockReset().mockImplementation(async (_input, onEvent) => {
      onEvent({ type: 'answer', answer: { answer: 'Nothing to add.', citations: [] } })
      onEvent({
        type: 'suggestions',
        questions: ['Who Owns The Next Step?', 'What Is Blocked?', 'Which Booking Is Oldest?']
      })
    })
  })

  it('opens a local review for an explicit booking request without sending or saving', async () => {
    localStorage.setItem('mortar.persona', 'manager')
    renderPanel()
    ask('Create a booking for Gin')
    submit()
    const review = await screen.findByRole('dialog', { name: 'Review New Booking' })
    expect(within(review).getByLabelText('Buyer Name')).toHaveProperty('value', 'Gin')
    expect(mocks.askAssistantStream).not.toHaveBeenCalled()
    expect(mocks.importBookings).not.toHaveBeenCalled()
  })

  it('asks before reviewing pasted booking details and writes only after confirmation', async () => {
    activeSnapshot = { ...SNAP, meta: { ...SNAP.meta, referenceDate: '2026-12-28' } }
    localStorage.setItem('mortar.persona', 'manager')
    const onNavigate = vi.fn()
    renderPanel('/', onNavigate)
    ask('Unit A-18-06\nBuyer Gin\nPrice RM 480,000\nBooked 24/12/2026\nIncome RM 8,200')
    submit()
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
    fireEvent.click(screen.getByRole('link', { name: 'Open BK-9912' }))
    expect(onNavigate).toHaveBeenCalledTimes(1)
    expect(mocks.askAssistantStream).not.toHaveBeenCalled()
  })

  function proposals(failure?: 'dropped' | 'unanswered') {
    mocks.decideAssistantAction.mockReset().mockResolvedValue({})
    mocks.askAssistantStream.mockImplementationOnce(async (_input, onEvent) => {
      for (const id of ['first', 'second'])
        onEvent({
          type: 'action',
          action: {
            id,
            bookingId: 'BK-9001',
            summary: 'Call ' + id,
            expiresAt: new Date(Date.now() + 600000).toISOString()
          }
        })
      if (failure === 'dropped') throw new Error('Stream dropped')
      if (failure === 'unanswered') return
      onEvent({ type: 'answer', answer: { answer: 'Please review.', citations: [] } })
    })
    renderPanel()
    ask(failure === 'dropped' ? 'Which Documents Are We Still Chasing?' : 'Add two tasks')
    submit()
  }

  it.each(['dropped', 'unanswered'] as const)('keeps both cards after a %s stream', async (failure) => {
    proposals(failure)
    const fallback = failure === 'dropped' ? /are waiting on a document/ : /do not hold the answer to that/
    expect(await screen.findByText(fallback)).toBeTruthy()
    expect(screen.getAllByText('Approve')).toHaveLength(2)
    fireEvent.click(screen.getAllByText('Dismiss')[1])
    await waitFor(() => expect(mocks.decideAssistantAction).toHaveBeenCalledWith('second', 'cancel'))
  })

  it('decides each card separately and links to the booking after approval', async () => {
    proposals()
    const buttons = await screen.findAllByText('Approve')
    expect(buttons).toHaveLength(2)
    fireEvent.click(buttons[0])
    expect(await screen.findByText('Approved')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: 'BK-9001' })[0]!.getAttribute('href')).toBe('/bookings/BK-9001')
    expect(mocks.decideAssistantAction).toHaveBeenCalledWith('first', 'approve')
    fireEvent.click(screen.getByText('Dismiss'))
    expect(await screen.findByText('Dismissed')).toBeTruthy()
    expect(mocks.decideAssistantAction).toHaveBeenCalledWith('second', 'cancel')
    expect(mocks.refresh).toHaveBeenCalledTimes(2)
  })

  it('keeps a route refusal visible and expires the other card on the next question', async () => {
    proposals()
    mocks.decideAssistantAction.mockRejectedValueOnce(new Error('Task already closed.'))
    fireEvent.click((await screen.findAllByText('Approve'))[0])
    expect(await screen.findByText('Task already closed.')).toBeTruthy()
    ask('What is next?')
    submit()
    expect(await screen.findByText('Expired')).toBeTruthy()
    expect(screen.queryByText('Approve')).toBeNull()
    const calls = mocks.askAssistantStream.mock.calls
    expect(calls[0][0].conversation).toBeTruthy()
    expect(calls[1][0].conversation).toBe(calls[0][0].conversation)
  })

  it('sends the forecast document question once and shows a scripted answer under StrictMode', async () => {
    mocks.askAssistantStream.mockImplementation(noModel)
    render(strictPanel(FORECAST_DOCUMENT_QUESTIONS.outlook))

    await waitFor(() => expect(screen.getByText('Counted From Your Bookings')).toBeTruthy())
    expect(screen.getByText(/The booking-day-30 outlook is unavailable|The estimate is/)).toBeTruthy()
    expect(screen.getAllByText(FORECAST_DOCUMENT_QUESTIONS.outlook)).toHaveLength(1)
    expect(mocks.askAssistantStream).toHaveBeenCalledTimes(1)
    expect(mocks.askAssistantStream.mock.calls[0][0]).toMatchObject({
      question: FORECAST_DOCUMENT_QUESTIONS.outlook,
      persona: 'sales-admin',
      save: true
    })
  })

  it('sets the answer in Inter body text, not the serif, and shows the composer key hints', async () => {
    mocks.askAssistantStream.mockImplementation(noModel)
    render(strictPanel(FORECAST_DOCUMENT_QUESTIONS.outlook))

    const answer = await screen.findByText(/The booking-day-30 outlook is unavailable|The estimate is/)
    expect(answer.closest('.font-v2-serif')).toBeNull()
    expect(answer.closest('.v2-body')).not.toBeNull()
    expect(screen.getByText('Enter to send · Shift+Enter for a new line · Esc to close')).toBeTruthy()
  })

  it('does not resend the initial question when the snapshot refreshes and the panel rerenders', async () => {
    mocks.askAssistantStream.mockImplementation(noModel)
    const view = render(strictPanel(FORECAST_DOCUMENT_QUESTIONS.outlook))
    await waitFor(() => expect(screen.getByText('Counted From Your Bookings')).toBeTruthy())

    await act(async () => {
      activeSnapshot = { ...SNAP }
      view.rerender(strictPanel(FORECAST_DOCUMENT_QUESTIONS.outlook))
    })

    expect(mocks.askAssistantStream).toHaveBeenCalledTimes(1)
    expect(screen.getAllByText(FORECAST_DOCUMENT_QUESTIONS.outlook)).toHaveLength(1)
    expect(screen.getAllByText('Counted From Your Bookings')).toHaveLength(1)
  })

  it('does not send an initial question after unmounting before its queued work runs', async () => {
    const view = render(strictPanel(FORECAST_DOCUMENT_QUESTIONS.outlook))
    view.unmount()

    await act(async () => {
      await Promise.resolve()
    })

    expect(mocks.askAssistantStream).not.toHaveBeenCalled()
  })

  it('starts a new question on profile switch without showing an in-flight old reply', async () => {
    let finishOld: (() => void) | undefined
    mocks.askAssistantStream
      .mockImplementationOnce(
        (_input, onEvent) =>
          new Promise<void>((resolve) => {
            finishOld = () => {
              onEvent({ type: 'answer', answer: { answer: 'Old profile reply.', citations: [] } })
              resolve()
            }
          })
      )
      .mockImplementation(noModel)
    const otherProfile = DEMO_PROFILES.find((p) => p.persona === 'loan-admin')!
    function SwitchablePanel({ question }: { question: string }) {
      const { profile, setProfile } = usePersona()
      return (
        <>
          <button type="button" onClick={() => setProfile(otherProfile)}>
            Switch Profile
          </button>
          <Dialog open>
            <DialogContent>
              <AskPanel key={profile.id} onNavigate={vi.fn()} initialQuestion={question} />
            </DialogContent>
          </Dialog>
        </>
      )
    }
    const view = render(
      <MemoryRouter>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <SwitchablePanel question={FORECAST_DOCUMENT_QUESTIONS.outlook} />
          </ChatProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    await waitFor(() => expect(mocks.askAssistantStream).toHaveBeenCalledTimes(1))
    const oldSignal = mocks.askAssistantStream.mock.calls[0][2] as AbortSignal

    fireEvent.click(screen.getByRole('button', { name: 'Switch Profile', hidden: true }))
    view.rerender(
      <MemoryRouter>
        <PersonaProvider initialPersona="sales-admin">
          <ChatProvider>
            <SwitchablePanel question={FORECAST_DOCUMENT_QUESTIONS.approved} />
          </ChatProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    await waitFor(() => expect(screen.getByText('Counted From Your Bookings')).toBeTruthy())
    expect(oldSignal.aborted).toBe(true)
    expect(mocks.askAssistantStream).toHaveBeenCalledTimes(2)
    expect(mocks.askAssistantStream.mock.calls[1][0]).toMatchObject({
      question: FORECAST_DOCUMENT_QUESTIONS.approved,
      persona: 'loan-admin',
      save: true
    })

    await act(async () => {
      finishOld?.()
    })
    expect(screen.queryByText(FORECAST_DOCUMENT_QUESTIONS.outlook)).toBeNull()
    expect(screen.queryByText('Old profile reply.')).toBeNull()
    expect(screen.getAllByText(FORECAST_DOCUMENT_QUESTIONS.approved)).toHaveLength(1)
    expect(screen.getAllByText('Counted From Your Bookings')).toHaveLength(1)
  })

  it('is titled Ask MortarAI, with no data disclaimer under the input', () => {
    renderPanel()
    expect(screen.getByText('Ask Mortar AI')).toBeTruthy()
    expect(screen.queryByText("Answers come from Mortar's data. Check before acting.")).toBeNull()
  })

  it('offers the desk its own questions before anything is typed', async () => {
    renderPanel()
    const chip = await screen.findByText('Which Documents Are We Still Chasing?')
    expect(chip).toBeTruthy()
    // A tile with its question's icon, as the Start frame draws it.
    expect(chip.closest('button')?.querySelectorAll('svg')).toHaveLength(2)
    expect(screen.getAllByRole('button').filter((button) => button.textContent?.includes('?'))).toHaveLength(3)
  })

  it('shows the question being answered above the Thinking card', async () => {
    mocks.askAssistantStream.mockImplementation(() => new Promise(() => {}))
    renderPanel()
    ask('Which bookings are stuck with the bank?')
    submit()
    await waitFor(() => expect(mocks.askAssistantStream).toHaveBeenCalledTimes(1))
    expect(screen.getByText('Which bookings are stuck with the bank?')).toBeTruthy()
  })

  it('sends the question, the desk, and asks the server to save it', async () => {
    renderPanel()
    ask('Which bookings are stuck with the bank?')
    submit()
    await waitFor(() => expect(mocks.askAssistantStream).toHaveBeenCalledTimes(1))
    expect(mocks.askAssistantStream.mock.calls[0][0]).toMatchObject({
      question: 'Which bookings are stuck with the bank?',
      persona: 'sales-admin',
      save: true
    })
  })

  it('shows the case pill beside the input and sends the case context', async () => {
    renderPanel('/bookings/BK-9001')
    const composer = screen.getByLabelText('Ask about your bookings').closest('form')
    expect(composer?.contains(screen.getByText('Case BK-9001'))).toBe(true)

    ask('What is blocking this booking?')
    submit()

    await answered('Nothing to add.')
    expect(mocks.askAssistantStream.mock.calls[0][0].page).toEqual({ name: 'Case', bookingId: 'BK-9001' })
  })

  it('updates the pill and sends the current route after navigating with a draft', async () => {
    const router = renderPanel('/bookings/BK-9001')
    ask('What should I check here?')

    await act(() => router.navigate('/chase'))

    expect(screen.queryByText('Case BK-9001')).toBeNull()
    expect(screen.getByText('Overview')).toBeTruthy()
    submit()

    await answered('Nothing to add.')
    expect(mocks.askAssistantStream.mock.calls[0][0]).toMatchObject({
      question: 'What should I check here?',
      page: { name: 'Overview' }
    })
  })

  it('hides the pill and omits page after navigating to an unmapped route', async () => {
    const router = renderPanel('/bookings/BK-9001')

    await act(() => router.navigate('/faq'))

    expect(screen.queryByText('Case BK-9001')).toBeNull()
    ask('What needs follow up?')
    submit()

    await answered('Nothing to add.')
    expect(mocks.askAssistantStream.mock.calls[0][0]).not.toHaveProperty('page')
  })

  it('shows the answer the server gave, with every booking it named as a link', async () => {
    mocks.askAssistantStream.mockImplementation(async (_input, onEvent) => {
      onEvent({ type: 'tool_call', label: 'Looking Up Bookings' })
      onEvent({ type: 'tool_result', label: 'Looking Up Bookings' })
      onEvent({
        type: 'answer',
        answer: {
          answer: 'BK-0001 is with Apex Bank and BK-0002 is waiting on a payslip.',
          citations: ['BK-0001', 'BK-0002']
        }
      })
      onEvent({
        type: 'suggestions',
        questions: ['Which Booking Is Oldest?', 'Who Owns The Next Step?', 'What Is Blocked?']
      })
    })
    renderPanel()
    ask('what is stuck?')
    submit()
    await waitFor(() => expect(screen.getByText(/is with Apex Bank/)).toBeTruthy())
    expect(screen.getByText('Check Before Acting')).toBeTruthy()
    const links = screen.getAllByRole('link').filter((a) => a.textContent?.startsWith('BK-'))
    // Each id is a link in the sentence, then a row in the cited list.
    expect(links.map((a) => a.textContent?.slice(0, 7))).toEqual(['BK-0001', 'BK-0002', 'BK-0001', 'BK-0002'])
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/bookings/BK-0001',
      '/bookings/BK-0002',
      '/bookings/BK-0001',
      '/bookings/BK-0002'
    ])
    const cited = screen.getByRole('list', { name: 'Bookings Cited' })
    expect(cited.querySelectorAll('li')).toHaveLength(2)
    const next = within(screen.getByRole('group', { name: 'Suggested Questions' })).getAllByRole('button')
    expect(next.map((button) => button.textContent)).toEqual([
      'Which Booking Is Oldest?',
      'Who Owns The Next Step?',
      'What Is Blocked?'
    ])
    expect(screen.queryByRole('button', { name: /check completed/i })).toBeNull()
  })

  it('sends the next question in the same saved conversation', async () => {
    renderPanel()
    ask('which bookings are stuck with the bank?')
    submit()
    await waitFor(() => expect(mocks.askAssistantStream).toHaveBeenCalledTimes(1))
    ask('and the oldest one?')
    submit()
    await waitFor(() => expect(mocks.askAssistantStream).toHaveBeenCalledTimes(2))
    expect(mocks.askAssistantStream.mock.calls[1][0].conversation).toBe(
      mocks.askAssistantStream.mock.calls[0][0].conversation
    )
    expect(mocks.askAssistantStream.mock.calls[1][0].save).toBe(true)
  })

  it('falls back to the scripted answer when the server has no model', async () => {
    mocks.askAssistantStream.mockImplementation(noModel)
    renderPanel()
    await screen.findByText('Which Documents Are We Still Chasing?')
    chip('Which Documents Are We Still Chasing?')
    await waitFor(() => expect(screen.getByText(/are waiting on a document/)).toBeTruthy())
    expect(screen.getByText('Counted From Your Bookings')).toBeTruthy()
    // The scripted answer still offers its task button, with its links.
    expect(screen.getByRole('button', { name: /^Chase All/ })).toBeTruthy()
    expect(screen.getAllByRole('link').some((a) => a.textContent?.startsWith('BK-'))).toBe(true)
  })

  it('falls back the same way when the request never lands', async () => {
    mocks.askAssistantStream.mockImplementation(noModel)
    renderPanel()
    ask('Which documents are we still chasing?')
    submit()
    await waitFor(() => expect(screen.getByText(/are waiting on a document/)).toBeTruthy())
  })

  it('offers no task button for a model answer, and never claims to have made one', async () => {
    renderPanel()
    ask('what is stuck?')
    submit()
    await waitFor(() => expect(screen.getByText('Nothing to add.')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /^Chase All/ })).toBeNull()
  })

  it('says so plainly when neither the model nor the script has an answer', async () => {
    mocks.askAssistantStream.mockImplementation(noModel)
    renderPanel()
    ask('what is the weather')
    submit()
    await waitFor(() => expect(screen.getByText(/do not hold the answer to that/)).toBeTruthy())
    // The suggestions come back, so a miss still leaves somewhere to go.
    expect(await screen.findByText('Which Documents Are We Still Chasing?')).toBeTruthy()
  })

  it('refuses an image that is not one, before it is sent', async () => {
    renderPanel()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const pdf = new File(['%PDF-1.4'], 'letter.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [pdf] } })
    await waitFor(() => expect(screen.getByText(/is not an image/i)).toBeTruthy())
    expect(mocks.askAssistantStream).not.toHaveBeenCalled()
  })

  it('sends a photo with the question when one is attached', async () => {
    const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'bank-letter.jpg', { type: 'image/jpeg' })
    // jsdom's FileReader never fires against a detached File, so the read is
    // stubbed to hand back the base64 the component sends on.
    class StubReader {
      onload: ((e: ProgressEvent) => void) | null = null
      onerror: ((e: ProgressEvent) => void) | null = null
      result: string | null = null
      readAsDataURL() {
        this.result = 'data:image/jpeg;base64,/9j/4AAQ'
        this.onload?.(new ProgressEvent('load'))
      }
    }
    vi.stubGlobal('FileReader', StubReader)
    try {
      renderPanel()
      const input = document.querySelector('input[type="file"]') as HTMLInputElement
      fireEvent.change(input, { target: { files: [jpeg] } })
      await waitFor(() => expect(screen.getByText('bank-letter.jpg')).toBeTruthy())
      ask('what does this letter say?')
      submit()
      await waitFor(() => expect(mocks.askAssistantStream).toHaveBeenCalled())
      expect(mocks.askAssistantStream.mock.calls[0][0].image).toEqual({ mimeType: 'image/jpeg', data: '/9j/4AAQ' })
      // Sent with the question, and cleared afterwards so it is not sent twice.
      await waitFor(() => expect(screen.queryByText('bank-letter.jpg')).toBeNull())
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('shows Open In Mortar AI instead of New Chat while a question is in flight', async () => {
    mocks.askAssistantStream.mockImplementation(
      (_input, _onEvent, signal: AbortSignal) =>
        new Promise<void>((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('Aborted'))))
    )
    class StubReader {
      onload: ((e: ProgressEvent) => void) | null = null
      result: string | null = null
      readAsDataURL() {
        this.result = 'data:image/jpeg;base64,/9j/4AAQ'
        this.onload?.(new ProgressEvent('load'))
      }
    }
    vi.stubGlobal('FileReader', StubReader)
    try {
      renderPanel()
      const jpeg = new File([new Uint8Array([0xff, 0xd8])], 'bank-letter.jpg', { type: 'image/jpeg' })
      fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [jpeg] } })
      await screen.findByText('bank-letter.jpg')
      ask('what does this letter say?')
      submit()
      await waitFor(() => expect(mocks.askAssistantStream).toHaveBeenCalled())
      expect(screen.queryByRole('button', { name: 'New Chat' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Open In Mortar AI' })).toBeTruthy()
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      })
      expect(await screen.findByText('Stopped')).toBeTruthy()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('raises one chase per booking a scripted answer named, then refreshes', async () => {
    mocks.askAssistantStream.mockImplementation(noModel)
    renderPanel()
    await screen.findByText('Which Documents Are We Still Chasing?')
    chip('Which Documents Are We Still Chasing?')
    await waitFor(() => expect(screen.getByText(/are waiting on a document/)).toBeTruthy())
    const cited = screen.getAllByRole('link').filter((a) => a.textContent?.startsWith('BK-')).length
    fireEvent.click(screen.getByRole('button', { name: /^Chase All/ }))
    await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(cited))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
    expect(screen.getByText("On Today's List")).toBeTruthy()
  })

  it('keeps the answer still once it has been given', async () => {
    mocks.askAssistantStream.mockImplementation(noModel)
    renderPanel()
    await screen.findByText('Which Documents Are We Still Chasing?')
    chip('Which Documents Are We Still Chasing?')
    await waitFor(() => expect(screen.getByText(/are waiting on a document/)).toBeTruthy())
    const answer = screen.getByText(/are waiting on a document/).textContent
    fireEvent.click(screen.getByRole('button', { name: /^Chase All/ }))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
    expect(screen.getByText(/are waiting on a document/).textContent).toBe(answer)
  })
})

describe('AskPanel composer focus', () => {
  // Frame 172:14842: no inner box in the composer; keyboard focus shows on the composer's own border instead.
  it('shows focus on the composer border, not as a box inside it', () => {
    renderPanel()
    const field = screen.getByLabelText('Ask about your bookings')
    expect(field.className).toContain('focus-visible:shadow-none')
    expect(field.parentElement?.className).toContain('has-[textarea:focus-visible]:border-v2-focus')
  })
})
