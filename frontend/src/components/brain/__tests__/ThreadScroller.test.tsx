import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ThreadScroller } from '../ThreadScroller'
import type { Chat } from '../chatSessions'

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
})
