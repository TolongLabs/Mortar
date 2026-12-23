import { render } from '@testing-library/react'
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

  it('opens a loaded chat at the newest turn', () => {
    let top = 0
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(() => top)
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'set').mockImplementation((value) => void (top = value))
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(1000)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.turn === '0') return { top: 0 } as DOMRect
      if (this.dataset.turn === '1') return { top: 420 } as DOMRect
      return { top: 0 } as DOMRect
    })
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ scrollPaddingTop: '24px' } as CSSStyleDeclaration)
    const chat: Chat = {
      id: 'c',
      history: 'loaded',
      at: '2026-12-23T00:00:00Z',
      turns: [
        { id: 0, question: 'Q1', answer: null, reply: null, source: 'assistant', tools: [] },
        { id: 1, question: 'Q2', answer: null, reply: null, source: 'assistant', tools: [] }
      ],
      pending: null,
      decisions: {},
      due: {}
    }
    render(
      <ThreadScroller chat={chat} className="">
        <p data-turn="0" />
        <p data-turn="1" />
      </ThreadScroller>
    )
    expect(top).toBe(396)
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
})
