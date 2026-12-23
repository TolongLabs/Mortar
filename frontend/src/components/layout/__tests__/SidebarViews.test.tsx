import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { SidebarViews } from '../SidebarViews'

type Play = {
  piece: Element
  frames: Keyframe[]
  options: KeyframeAnimationOptions
  currentTime: number
  cancel: ReturnType<typeof vi.fn>
  onfinish?: () => void
}
let plays: Play[]
/** The plays that still run. */
const running = () => plays.filter((p) => p.cancel.mock.calls.length === 0)
const finish = () => act(() => running()[0]!.onfinish!())

beforeEach(() => {
  plays = []
  // jsdom plays nothing, so each one is held here.
  Element.prototype.animate = function (frames, options) {
    const play = { piece: this, frames, options, currentTime: 0, cancel: vi.fn() } as unknown as Play
    plays.push(play)
    return play as unknown as Animation
  }
})
afterEach(() => {
  delete (Element.prototype as Partial<Element>).animate
})

const views = (ai: boolean, still = false) => (
  <SidebarViews
    ai={ai}
    still={still}
    threads={
      <div>
        <a href="/ai">Today</a>
        <ul />
      </div>
    }
    pages={
      <>
        <button>Add</button>
        <nav>
          <div data-group="work">
            <span>Work</span>
            <a href="/chase">Overview</a>
          </div>
        </nav>
      </>
    }
  />
)
/** What is on the page, and whether it is out of reach. */
const part = (text: string) => {
  const piece = screen.queryByText(text)
  return piece && (piece.closest('[inert]') ? 'leaving' : 'in')
}
const parts = () => [part('Today'), part('Add'), part('Overview')]

describe('SidebarViews', () => {
  it('draws one part and plays nothing when it opens', () => {
    render(views(true))
    expect(parts()).toEqual(['in', null, null])
    expect(plays).toEqual([])
  })

  it.each([
    [false, 'normal', ['leaving', 'in', 'in'], [null, 'in', 'in']],
    [true, 'reverse', ['in', 'leaving', 'leaving'], ['in', null, null]]
  ])('plays one timeline both ways, the part that leaves out of reach at once (to Mortar AI: %s)', (...row) => {
    const [ai, direction, during, after] = row
    const { rerender } = render(views(!ai))
    rerender(views(ai))
    expect(parts()).toEqual(during)
    // Today and its list, Add and Ask, then the label and the link.
    expect(plays).toHaveLength(5)
    for (const { options, frames } of plays) {
      expect(options).toMatchObject({ duration: 300, direction })
      // Never layout, which a page being drawn would hold up.
      for (const frame of frames) {
        const moved = Object.keys(frame).filter((key) => key !== 'offset' && key !== 'easing')
        expect(moved.filter((key) => key !== 'transform' && key !== 'opacity')).toEqual([])
      }
    }
    finish()
    expect(parts()).toEqual(after)
    expect(running()).toEqual([])
  })

  it('turns round from where it is', () => {
    const { rerender } = render(views(true))
    rerender(views(false))
    const out = running()
    for (const play of out) play.currentTime = 120
    rerender(views(true))
    expect(out.every((play) => play.cancel.mock.calls.length === 1)).toBe(true)
    // 120 ms out leaves 120 of the 300 ms to go back over.
    expect(running().map((play) => [play.options.direction, play.currentTime])).toEqual(out.map(() => ['reverse', 180]))
    expect(running().map((play) => play.piece)).toEqual(out.map((play) => play.piece))
    expect(parts()).toEqual(['in', 'leaving', 'leaving'])
    finish()
    expect(parts()).toEqual(['in', null, null])
  })

  it('swaps at once when still, and stops where a collapse finds it', () => {
    const { rerender } = render(views(true, true))
    rerender(views(false, true))
    expect(parts()).toEqual([null, 'in', 'in'])
    expect(plays).toEqual([])
    rerender(views(false))
    rerender(views(true))
    expect(running()).toHaveLength(5)
    rerender(views(true, true))
    expect(running()).toEqual([])
    expect(parts()).toEqual(['in', null, null])
  })
})
