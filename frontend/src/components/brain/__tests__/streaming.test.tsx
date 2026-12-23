import { act, configure, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '@mortar/core'
import { DEFAULT_SEED, REFERENCE_DATE, STORIES } from '@mortar/core'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { PersonaProvider } from '@/lib/persona'
import { AskPanel } from '../AskPanel'
import { ChatProvider } from '../ChatProvider'
import { ThreadScroller } from '../ThreadScroller'
import type { Chat } from '../chatSessions'

const mocks = vi.hoisted(() => ({ ask: vi.fn() }))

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
  decideAssistantAction: vi.fn(),
  postTask: vi.fn(),
  fetchChats: vi.fn().mockResolvedValue({ today: null, earlierDays: [], bookings: [] }),
  fetchChat: vi.fn().mockResolvedValue({ turns: [] })
}))

configure({ defaultIgnore: 'script, style, [data-announcer]' })

/** One request the test writes by hand. An abort rejects it, as `fetch` does. */
type Call = {
  input: { question: string; history: { question: string; answer: string }[] }
  signal: AbortSignal
  emit: (...events: unknown[]) => Promise<void>
  end: () => Promise<void>
  fail: () => Promise<void>
}
let calls: Call[] = []

beforeEach(() => {
  calls = []
  mocks.ask.mockReset().mockImplementation(
    (input: Call['input'], onEvent: (e: unknown) => void, signal: AbortSignal) =>
      new Promise<void>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')))
        calls.push({
          input,
          signal,
          emit: (...events) => act(async () => events.forEach(onEvent)),
          end: () => act(async () => resolve()),
          fail: () => act(async () => reject(new Error('Stream dropped')))
        })
      })
  )
})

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
const button = (name: 'Ask' | 'Stop') => screen.queryByRole('button', { name })
const turns = () => [...document.querySelectorAll<HTMLElement>('[data-turn]')]
const words = (turn = turns().at(-1)!) => turn.querySelector('.v2-body')?.textContent ?? ''
const followUps = () =>
  [...document.querySelectorAll('[aria-label="Suggested Questions"] button')].map((chip) => chip.textContent)
const waiting = () => document.querySelector('[data-waiting]')
const announcer = () => document.querySelector('[data-announcer]')!

async function send(question: string) {
  fireEvent.change(field(), { target: { value: question } })
  await act(async () => void fireEvent.click(button('Ask')!))
  return calls.at(-1)!
}
const stop = () => act(async () => void fireEvent.click(button('Stop')!))

const delta = (text: string) => ({ type: 'delta', text })
const check = { type: 'tool_call', label: 'Looking Up Bookings' }
const answer = (text: string) => ({ type: 'answer', answer: { answer: text, citations: [] } })
const proposal = {
  type: 'action',
  action: {
    id: 'a1',
    bookingId: 'BK-9001',
    summary: 'Call them',
    expiresAt: new Date(Date.now() + 600_000).toISOString()
  }
}

describe('Stop', () => {
  it('replaces Send before any event, and stops before the first word', async () => {
    panel()
    const call = await send('What is stuck?')
    expect(button('Ask')).toBeNull()
    expect(button('Stop')!.getAttribute('type')).toBe('button')
    await stop()
    expect(call.signal.aborted).toBe(true)
    expect(screen.getByText('Stopped')).toBeTruthy()
    expect(waiting()).toBeNull()
    expect(screen.queryByText(/do not hold the answer/)).toBeNull()
    expect(turns()).toHaveLength(1)
    expect(button('Ask')).toBeTruthy()
    expect(announcer().textContent).toBe('Stopped')
  })

  it('keeps the words shown, and drops any that arrive late', async () => {
    panel()
    const call = await send('What is stuck?')
    await call.emit(check, delta('Gin still '), delta('needs'))
    await stop()
    await call.emit(delta(' four papers'), answer('Gin still needs four papers'))
    expect(words()).toBe('Gin still needs')
    expect(screen.getByText('Stopped')).toBeTruthy()
    expect(announcer().textContent).toBe('Gin still needs Stopped')
  })

  it('is over once the final answer is here: Send is back, and what comes after it lands under it', async () => {
    panel()
    const call = await send('What is stuck?')
    await call.emit(delta('All of it.'), answer('All of it.'))
    expect(button('Stop')).toBeNull()
    expect(button('Ask')).toBeTruthy()
    expect(call.signal.aborted).toBe(false)
    expect(followUps()).toEqual([])
    await call.emit({ type: 'suggestions', questions: ['Who is next?', 'Which bank is slow?'] })
    await call.end()
    expect(screen.queryByText('Stopped')).toBeNull()
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeTruthy()
    expect(followUps()).toEqual(['Who is next?', 'Which bank is slow?'])
    expect(turns()).toHaveLength(1)
  })

  it('still waits for an answer being saved after the question behind it is stopped', async () => {
    panel()
    const first = await send('What is stuck?')
    await first.emit(answer('Two bookings.'))
    await send('And the oldest?')
    await stop()
    await send('Who owns it?')
    expect(calls).toHaveLength(1)
    await first.end()
    expect(calls.map((call) => call.input.question)).toEqual(['What is stuck?', 'Who owns it?'])
  })

  it('keeps the final answer when the connection drops before the stream closes', async () => {
    panel()
    const call = await send('What is stuck?')
    await call.emit(delta('All of it.'), answer('All of it.'))
    await call.fail()
    expect(words()).toBe('All of it.')
    expect(turns()).toHaveLength(1)
    expect(button('Ask')).toBeTruthy()
    expect(followUps()).toEqual([])
  })

  it.each(['a double click on Stop', 'a Stop that lands just after the answer'])(
    'does not send the waiting draft on %s',
    async (how) => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
      panel()
      const call = await send('First')
      fireEvent.change(field(), { target: { value: 'Half a thou' } })
      if (how.startsWith('a double')) await stop()
      else {
        await call.emit(answer('Done.'))
        await call.end()
      }
      now.mockReturnValue(1400)
      await act(async () => void fireEvent.click(button('Ask')!, { detail: 1 }))
      expect(calls).toHaveLength(1)
      expect(field().value).toBe('Half a thou')
      now.mockReturnValue(1600)
      await act(async () => void fireEvent.click(button('Ask')!, { detail: 1 }))
      expect(calls).toHaveLength(2)
      now.mockRestore()
    }
  )

  it('does not send the draft when Stop is held past the end of the answer', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
    panel()
    const call = await send('First')
    fireEvent.change(field(), { target: { value: 'Half a thou' } })
    fireEvent.pointerDown(button('Stop')!)
    await call.emit(answer('Done.'))
    await call.end()
    now.mockReturnValue(3000)
    await act(async () => void fireEvent.click(button('Ask')!, { detail: 1 }))
    expect(calls).toHaveLength(1)
    fireEvent.pointerDown(button('Ask')!)
    await act(async () => void fireEvent.click(button('Ask')!, { detail: 1 }))
    expect(calls).toHaveLength(2)
    now.mockRestore()
  })

  it('takes the next question at once, with the stopped one in its history', async () => {
    panel()
    await (await send('First')).emit(delta('Half'))
    await stop()
    await send('Second')
    await stop()
    const third = await send('Third')
    expect(calls).toHaveLength(3)
    expect((third.input as { conversation?: string }).conversation).toBe(
      (calls[0]!.input as { conversation?: string }).conversation
    )
    expect((third.input as { save?: boolean }).save).toBe(true)
    await third.emit(answer('Third answer.'))
    await third.end()
    expect(turns()).toHaveLength(3)
    expect(words()).toBe('Third answer.')
  })

  it('ignores the second click of a double click on Send', async () => {
    panel()
    const call = await send('First')
    await act(async () => void fireEvent.click(button('Stop')!, { detail: 2 }))
    expect(call.signal.aborted).toBe(false)
    expect(calls).toHaveLength(1)
    await act(async () => void fireEvent.click(button('Stop')!, { detail: 1 }))
    expect(call.signal.aborted).toBe(true)
  })

  it('marks Stopped in the secondary text colour, which passes contrast in light', async () => {
    panel()
    await send('First')
    await stop()
    expect(screen.getByText('Stopped').classList).toContain('text-v2-text-secondary')
  })

  it('keeps a stopped request out of the next answer', async () => {
    panel()
    const first = await send('First')
    await stop()
    await send('Second')
    await first.emit(delta('Old words'))
    expect(screen.queryByText('Old words')).toBeNull()
    expect(waiting()).toBeTruthy()
  })

  it('shows no proposal card for the stopped turn', async () => {
    panel()
    const call = await send('Add a task')
    await call.emit(proposal, delta('Here is the task.'))
    await stop()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })

  it('leaves focus in the field, never sends the draft, and takes typing meanwhile', async () => {
    panel()
    await send('First')
    fireEvent.change(field(), { target: { value: 'Next one' } })
    await act(async () => void fireEvent.submit(field().closest('form')!))
    expect(field().value).toBe('Next one')
    button('Stop')!.focus()
    expect(document.activeElement).toBe(button('Stop'))
    // The click must not go on to submit the draft once the button is Send again.
    let proceeds = true
    await act(async () => void (proceeds = fireEvent.click(button('Stop')!)))
    expect(proceeds).toBe(false)
    expect(calls).toHaveLength(1)
    expect(field().value).toBe('Next one')
    expect(document.activeElement).toBe(field())
  })

  it('hands focus to the field when the answer ends under it', async () => {
    panel()
    const call = await send('First')
    button('Stop')!.focus()
    await call.emit(answer('Done.'))
    await call.end()
    expect(document.activeElement).toBe(field())
  })
})

describe('questions to ask next', () => {
  const suggest = (...questions: string[]) => ({ type: 'suggestions', questions })

  it('asks the pressed one as the next question, and shows only the newest answer’s', async () => {
    panel()
    const first = await send('First')
    await first.emit(answer('One.'), suggest('Who is next?', 'Which bank is slow?'))
    await first.end()
    fireEvent.change(field(), { target: { value: 'Half typed' } })
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Which bank is slow?' })))
    expect(calls[1]!.input.question).toBe('Which bank is slow?')
    expect(field().value).toBe('Half typed')
    expect(followUps()).toEqual([])
    await calls[1]!.emit(answer('Two.'), suggest('Then what?'))
    await calls[1]!.end()
    expect(followUps()).toEqual(['Then what?'])
  })

  it('keeps one line for them from the end of the answer, so nothing moves when they come', async () => {
    panel()
    const call = await send('First')
    await call.emit(answer('One.'))
    const line = turns()[0]!.lastElementChild!
    expect(line.getAttribute('aria-hidden')).toBe('true')
    expect(line.className).toContain('h-9')
    await call.emit(suggest('Who is next?'))
    expect(followUps()).toEqual(['Who is next?'])
    expect(turns()[0]!.contains(line)).toBe(false)
  })

  it('offers none under an answer that was stopped, failed or counted by the script', async () => {
    panel()
    const stopped = await send('First')
    await stopped.emit(delta('Half'), suggest('Never shown?'))
    await stop()
    expect(followUps()).toEqual([])
    // None are coming, so no line is kept for them.
    expect(turns()[0]!.lastElementChild!.className).not.toContain('h-9')
    const failed = await send('Second')
    await failed.emit(suggest('Never shown?'))
    await failed.fail()
    expect(followUps()).toEqual([])
    expect(turns()).toHaveLength(2)
  })

  it('sends the next question at once, and asks it only when the one before it is saved', async () => {
    panel()
    const first = await send('First')
    await first.emit(answer('One.'))
    await act(async () => {
      fireEvent.change(field(), { target: { value: 'Second' } })
      fireEvent.submit(field().form!)
    })
    // It is on the page, but the server would not find the first answer in the thread yet.
    expect(turns()).toHaveLength(2)
    expect(calls).toHaveLength(1)
    await first.emit({ type: 'saved' })
    await first.end()
    expect(calls).toHaveLength(2)
    expect(calls[1]!.input.question).toBe('Second')
    await calls[1]!.emit(answer('Two.'))
    expect(words()).toBe('Two.')
  })
})

describe('words arriving', () => {
  it('names the current check, and keeps that line over the words until the answer is done', async () => {
    panel()
    const call = await send('What is stuck?')
    expect(waiting()!.textContent).toBe('Reading Your Question')
    expect(waiting()!.closest('.bg-v2-tint-lavender')).toBeNull()
    await call.emit({ ...check, label: 'Reading Documents' }, check)
    expect(waiting()!.textContent).toBe('Looking Up Bookings')
    expect(screen.queryByText('Reading Documents')).toBeNull()
    await call.emit(delta('Two are '))
    expect(waiting()!.textContent).toBe('Looking Up Bookings')
    expect(words()).toBe('Two are ')
    await call.emit(answer('Two are stuck.'))
    await call.end()
    expect(waiting()).toBeNull()
  })

  it('removes the words on reset and brings the line back', async () => {
    panel()
    const call = await send('What is stuck?')
    await call.emit(check, delta('Let me look'))
    await call.emit({ type: 'reset' })
    expect(screen.queryByText('Let me look')).toBeNull()
    expect(waiting()!.textContent).toBe('Looking Up Bookings')
    await call.emit(delta('Two bookings.'), answer('Two bookings.'))
    await call.end()
    expect(words()).toBe('Two bookings.')
  })

  it('falls back after an error, leaving no half answer', async () => {
    panel()
    const call = await send('Which Documents Are We Still Chasing?')
    await call.emit(delta('Half of an'))
    await call.fail()
    expect(screen.queryByText('Half of an')).toBeNull()
    expect(screen.getByText('Counted From Your Bookings')).toBeTruthy()
    expect(words()).toMatch(/document is outstanding/)
    expect(button('Ask')).toBeTruthy()
  })

  it('shows an answer a server sends whole', async () => {
    panel()
    const call = await send('What is stuck?')
    await call.emit(check, answer('Nothing is stuck.'))
    expect(words()).toBe('Nothing is stuck.')
    await call.end()
    expect(words()).toBe('Nothing is stuck.')
    expect(document.querySelector('[data-fresh]')).toBeNull()
    expect(announcer().textContent).toBe('Nothing is stuck.')
  })

  it('fades only the newest piece, and keeps the same nodes when the answer completes', async () => {
    panel()
    const call = await send('What is stuck?')
    await call.emit(delta('Two '), delta('bookings.'))
    const turn = turns()[0]!
    const paragraph = turn.querySelector('.v2-body')!
    const fresh = paragraph.querySelector('[data-fresh]')!
    expect(fresh.textContent).toBe('bookings.')
    expect(paragraph.querySelectorAll('span')).toHaveLength(1)
    await call.emit(answer('Two bookings.'))
    await call.end()
    expect(turns()[0]).toBe(turn)
    expect(turn.querySelector('.v2-body')).toBe(paragraph)
    expect(paragraph.querySelector('[data-fresh]')).toBe(fresh)
  })

  it('moves nothing for a person who asked for less motion', async () => {
    panel()
    const call = await send('What is stuck?')
    const dot = () => waiting()!.querySelector('[aria-hidden]')!.getAttribute('class')!.split(' ')
    expect(dot().filter((c) => c.includes('animate-'))).toEqual(['motion-safe:animate-pulse'])
    await call.emit(delta('Two.'))
    const fade = document.querySelector('[data-fresh]')!.getAttribute('class')!.split(' ')
    expect(fade.filter((c) => c.includes('animate-'))).toEqual(['motion-safe:animate-[ask-words-in_200ms_ease-out]'])
  })
})

describe('screen readers', () => {
  it('keeps the log quiet while words arrive and announces each answer once', async () => {
    panel()
    const heard: string[] = []
    new MutationObserver(() => {
      const said = announcer().textContent!
      if (said) heard.push(said)
    }).observe(announcer(), { childList: true, subtree: true, characterData: true })
    const call = await send('What is stuck?')
    expect(screen.getByRole('log').getAttribute('aria-live')).toBe('off')
    await call.emit(delta('Two '))
    await call.emit(delta('bookings.'))
    expect(heard).toEqual([])
    await call.emit(answer('Two bookings.'))
    await call.end()
    await call.emit(delta(' late'))
    expect(heard).toEqual(['Two bookings.'])
  })
})

describe('a proposal', () => {
  it('is announced once with its answer', async () => {
    panel()
    const call = await send('Add a task')
    await call.emit(proposal, delta('Here is the task.'))
    expect(announcer().textContent).toBe('')
    await call.emit(answer('Here is the task.'))
    await call.end()
    expect(announcer().textContent).toBe('Here is the task. Call them. Waiting For Your Approval')
  })

  it('is not announced for a stopped question', async () => {
    panel()
    await (await send('Add a task')).emit(proposal)
    await stop()
    expect(announcer().textContent).toBe('Stopped')
  })
})

describe('following the words', () => {
  /** jsdom lays nothing out, so the thread's box is given its sizes. */
  function box() {
    const el = screen.getByRole('log').closest<HTMLElement>('[tabindex="-1"]')!
    // A short question leaves the thread at its end.
    const size = { height: 1000, top: 600 }
    Object.defineProperties(el, {
      scrollHeight: { configurable: true, get: () => size.height },
      clientHeight: { configurable: true, get: () => 400 },
      scrollTop: {
        configurable: true,
        get: () => size.top,
        set: (v: number) => (size.top = Math.max(0, Math.min(v, size.height - 400)))
      }
    })
    const scrollTo = (top: number) => {
      size.top = top
      fireEvent.scroll(el)
    }
    return { size, scrollTo }
  }
  const jump = () => screen.queryByRole('button', { name: 'Jump To Latest' })
  /** Puts the newest turn `top` pixels under the box's edge. */
  function turnAt(top: number) {
    const real = Element.prototype.getBoundingClientRect
    return vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { ...real.call(this), top: this.matches('[data-turn]') ? top : 0 } as DOMRect
    })
  }

  it('follows at the bottom, stops on a scroll up, and Jump To Latest resumes', async () => {
    panel()
    const { size, scrollTo } = box()
    const call = await send('What is stuck?')
    size.height = 1200
    await call.emit(delta('One '))
    expect(size.top).toBe(800)
    expect(jump()).toBeNull()

    // A small move up, still close to the bottom, is enough.
    scrollTo(780)
    size.height = 1400
    await call.emit(delta('two '))
    expect(size.top).toBe(780)
    expect(jump()).toBeTruthy()

    await act(async () => void fireEvent.click(jump()!))
    expect(size.top).toBe(1000)
    expect(jump()).toBeNull()
    size.height = 1600
    await call.emit(delta('three'))
    expect(size.top).toBe(1200)
  })

  it('follows again when the person scrolls down to near the bottom', async () => {
    panel()
    const { size, scrollTo } = box()
    const call = await send('What is stuck?')
    size.height = 1400
    await call.emit(delta('One '))
    scrollTo(300)
    scrollTo(970)
    expect(jump()).toBeNull()
    size.height = 1600
    await call.emit(delta('two'))
    expect(size.top).toBe(1200)
  })

  it('leaves the keyboard on the newest turn after Jump To Latest', async () => {
    panel()
    const { size, scrollTo } = box()
    await (await send('First')).emit(answer('Done.'))
    await calls[0]!.end()
    const call = await send('Second')
    await call.emit(check, delta('Two '))
    size.height = 1400
    scrollTo(1000)
    scrollTo(100)
    await act(async () => void fireEvent.click(jump()!))
    const turn = turns().at(-1)!
    expect(document.activeElement).toBe(turn)
    expect(turn.getAttribute('tabindex')).toBe('-1')
    expect(turn.className).toContain('focus-visible:ring-2')
  })

  it('honours a move up whose scroll event has not arrived', async () => {
    panel()
    const { size } = box()
    const call = await send('What is stuck?')
    size.height = 1200
    await call.emit(delta('One '))
    size.top = 500
    await call.emit(delta('two'))
    expect(size.top).toBe(500)
  })

  it('follows again once the person scrolls back down, and does not jump at the end', async () => {
    panel()
    const { size, scrollTo } = box()
    const call = await send('What is stuck?')
    size.height = 1200
    await call.emit(delta('One '))
    scrollTo(300)
    await call.emit(answer('One two.'))
    await call.end()
    expect(size.top).toBe(300)
    scrollTo(800)
    expect(jump()).toBeNull()
  })

  it('stays at the foot of the answer when it completes', async () => {
    panel()
    const { size } = box()
    const call = await send('What is stuck?')
    size.height = 1200
    await call.emit(delta('One '))
    const spy = turnAt(-250)
    size.height = 1300
    await call.emit(answer('One two.'))
    await call.end()
    expect(size.top).toBe(900)
    spy.mockRestore()
  })

  it('opens on a long first question from its first line, and stays there while it is checked', () => {
    const chat = (tools: string[]): Chat => ({
      id: 'c1',
      turns: [],
      decisions: {},
      pending: { id: 0, question: 'Long', answer: { text: '', citations: [] }, reply: null, source: 'assistant', tools }
    })
    let top = 0
    const spies = [
      turnAt(250),
      vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(1000),
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400),
      vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(() => top),
      vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation((v) => (top = Math.min(v, 600)))
    ]
    const thread = (tools: string[]) => (
      <ThreadScroller chat={chat(tools)} className="">
        <div data-turn="" />
      </ThreadScroller>
    )
    const { rerender } = render(thread([]))
    expect(top).toBe(250)
    rerender(thread(['Reading Documents']))
    expect(top).toBe(250)
    expect(jump()).toBeTruthy()
    spies.forEach((s) => s.mockRestore())
  })

  it('brings a sent question into view once', async () => {
    panel()
    const { size, scrollTo } = box()
    await (await send('First')).emit(answer('Done.'))
    await calls[0]!.end()
    scrollTo(0)
    const spy = turnAt(250)
    const call = await send('Second')
    expect(size.top).toBe(250)
    scrollTo(100)
    await call.emit(check)
    expect(size.top).toBe(100)
    spy.mockRestore()
  })
})
