import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ThreadScroller } from '../ThreadScroller'
import type { Chat, Turn } from '../chatSessions'

afterEach(() => vi.restoreAllMocks())

describe('ThreadScroller', () => {
  it('brings a new question into view below the room the box keeps above it', () => {
    let top = 0
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(() => top)
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'set').mockImplementation((value) => void (top = value))
    // The turn sits 300 px down the box.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { top: this.hasAttribute('data-turn') ? 300 : 0 } as DOMRect
    })
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ scrollPaddingTop: '40px' } as CSSStyleDeclaration)
    const chat: Chat = { id: 'c', turns: [], pending: null, decisions: {} }
    const view = render(
      <ThreadScroller chat={chat} className="">
        <p />
      </ThreadScroller>
    )
    const asked = { id: 0, question: 'Q', answer: null, reply: null, source: 'assistant' as const, tools: [] }
    view.rerender(
      <ThreadScroller chat={{ ...chat, pending: asked }} className="">
        <p data-turn="" />
      </ThreadScroller>
    )
    expect(top).toBe(260)
  })

  // Under a long answer, the suggested questions are at the end: opened anywhere else, the page or Ask seems to have none.
  it.each(['forecast_chart', 'analysis'])('opens a loaded chat at the end of its newest turn, a %s too', (kind) => {
    let top = 0
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(() => top)
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'set').mockImplementation((value) => void (top = Math.min(value, 800)))
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(1000)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { top: this.dataset.turn === '1' ? 420 - top : 0 } as DOMRect
    })
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ scrollPaddingTop: '24px' } as CSSStyleDeclaration)
    const turn = { question: 'Q', answer: null, reply: null, source: 'assistant', tools: [] }
    const chat = {
      id: 'c',
      history: 'loaded',
      at: '2026-12-23T00:00:00Z',
      turns: [
        { ...turn, id: 0 },
        { ...turn, id: 1, blocks: [{ kind }] }
      ],
      pending: null,
      decisions: {},
      due: {}
    } as unknown as Chat
    render(
      <ThreadScroller chat={chat} className="">
        <p data-turn="0" />
        <p data-turn="1" />
      </ThreadScroller>
    )
    expect(top).toBe(800)
  })

  it('keeps an analysis and a row’s drawing at their question, and follows other answers to their end', () => {
    let top = 0
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(() => top)
    let height = 200
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'set').mockImplementation(
      (value) => void (top = Math.min(value, height - 200))
    )
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => height)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
    // The turn sits 100 px down the thread.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { top: this.hasAttribute('data-turn') ? 100 - top : 0 } as DOMRect
    })
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ scrollPaddingTop: '24px' } as CSSStyleDeclaration)
    const asked: Turn = { id: 0, question: 'Q', answer: null, reply: null, source: 'assistant', tools: [] }
    const answered = (kind: string) => {
      top = 0
      height = 200
      const chat = { id: kind, history: 'loaded', at: '', turns: [], pending: asked, decisions: {}, due: {} } as Chat
      const draw = (pending: Chat['pending']) => (
        <ThreadScroller chat={{ ...chat, pending }} className="">
          <p data-turn="" />
        </ThreadScroller>
      )
      const view = render(draw(asked))
      height = 1000
      view.rerender(
        draw({
          ...asked,
          answer: { text: 'Here.', citations: [] },
          blocks: [{ kind }] as unknown as NonNullable<Chat['pending']>['blocks']
        })
      )
      view.unmount()
      return top
    }
    expect(answered('analysis')).toBe(76)
    expect(answered('forecast_chart')).toBe(800)
    // One drawing that a row of the first view asked for.
    asked.about = { kind: 'next_step', bookingId: 'BK-1' }
    expect(answered('next_step')).toBe(76)
  })

  it('leaves a person at the end of a drawing there while its words still arrive', () => {
    let top = 0
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(() => top)
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'set').mockImplementation((value) => void (top = Math.min(value, 800)))
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(1000)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { top: this.hasAttribute('data-turn') ? 100 - top : 0 } as DOMRect
    })
    const chat = { id: 'c', history: 'loaded', at: '', turns: [], pending: null, decisions: {}, due: {} }
    const draw = (text: string | null) => {
      const answer = text === null ? null : { text, citations: [] }
      const blocks = text === null ? [] : [{ kind: 'thread_ask' }]
      const pending = { id: 0, question: 'Q', answer, reply: null, source: 'assistant', tools: [], blocks }
      return (
        <ThreadScroller chat={{ ...chat, pending } as unknown as Chat} className="">
          <p data-turn="" />
        </ThreadScroller>
      )
    }
    const { container, rerender } = render(draw(null))
    const box = container.querySelector('[data-thread]')!
    rerender(draw('One'))
    top = 800
    fireEvent.scroll(box)
    rerender(draw('One two'))
    rerender(draw('One two three'))
    expect(top).toBe(800)
  })

  it('stays at the end of an answer being followed when the width changes, and leaves one being read alone', () => {
    let top = 0
    let height = 1000
    let width = 720
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(() => top)
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'set').mockImplementation(
      (value) => void (top = Math.max(0, Math.min(value, height - 200)))
    )
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => height)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 0 } as DOMRect)
    let resized = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(run: () => void) {
          resized = run
        }
        observe() {}
        disconnect() {}
      }
    )
    const answer = { text: 'Here.', citations: [] }
    const pending: Turn = { id: 0, question: 'Q', answer, reply: null, source: 'assistant', tools: [] }
    const chat = { id: 'c', history: 'loaded', at: '', turns: [], pending, decisions: {}, due: {} } as Chat
    const { container } = render(
      <ThreadScroller chat={chat} className="">
        <p data-turn="" />
      </ThreadScroller>
    )
    const box = container.querySelector('[data-thread]')!
    const rewrap = (to: number, tall: number) => {
      width = to
      height = tall
      act(() => resized())
    }
    top = 800
    fireEvent.scroll(box)
    rewrap(600, 1200)
    expect(top).toBe(1000)
    top = 300
    fireEvent.scroll(box)
    rewrap(720, 1000)
    expect(top).toBe(300)
    vi.unstubAllGlobals()
  })

  it('keeps the end in view when the question box grows over it, and leaves a line being read alone', () => {
    let top = 0
    let shown = 200
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(() => top)
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'set').mockImplementation(
      (value) => void (top = Math.max(0, Math.min(value, 1000 - shown)))
    )
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(1000)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => shown)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 0 } as DOMRect)
    let resized = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(run: () => void) {
          resized = run
        }
        observe() {}
        disconnect() {}
      }
    )
    const turn = { id: 0, question: 'Q', answer: null, reply: null, source: 'assistant', tools: [] }
    const chat = { id: 'c', history: 'loaded', at: '', turns: [turn], pending: null, decisions: {}, due: {} }
    const { container } = render(
      <ThreadScroller chat={chat as unknown as Chat} className="">
        <p data-turn="" />
      </ThreadScroller>
    )
    const grow = (to: number) => {
      shown = to
      act(() => resized())
    }
    expect(top).toBe(800)
    grow(180)
    grow(164)
    expect(top).toBe(836)
    top = 300
    fireEvent.scroll(container.querySelector('[data-thread]')!)
    grow(150)
    expect(top).toBe(300)
    vi.unstubAllGlobals()
  })
})
