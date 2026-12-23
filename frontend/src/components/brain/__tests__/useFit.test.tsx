/** What a new chat's first view gives up when it runs out of height, and in which order. */
import { useRef } from 'react'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFit } from '../useFit'

/** The height each part takes. The rest of the page, heading and question box, is `BASE`. */
const PARTS = { threads: 40, 'row-3': 36, 'row-2': 36, rows: 36, pictures: 80, questions: 40, cards: 50, title: 60 }
const BASE = 200
const FIELD = 110
let room = 0
let resized = () => {}

const gone = (el: HTMLElement) => (el.dataset.gone ?? '').split(' ').filter(Boolean)
const height = (el: HTMLElement) =>
  BASE +
  (parseFloat(el.style.getPropertyValue('--field')) || FIELD) +
  Object.entries(PARTS).reduce((sum, [part, px]) => sum + (gone(el).includes(part) ? 0 : px), 0)
const WHOLE = BASE + FIELD + Object.values(PARTS).reduce((a, b) => a + b, 0)

function Pane({ on = true }: { on?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useFit(ref, on)
  return (
    <div ref={ref} data-testid="pane">
      <textarea data-fit="" />
    </div>
  )
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback
      }
      observe() {}
      disconnect() {}
    }
  )
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return Math.max(room, height(this))
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.tagName === 'TEXTAREA' ? FIELD : room
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const fitted = (px: number) => {
  room = px
  const view = render(<Pane />)
  const pane = view.getByTestId('pane')
  const out = { gone: gone(pane), field: pane.style.getPropertyValue('--field'), over: height(pane) - room }
  view.unmount()
  return out
}

describe('useFit', () => {
  it('takes nothing away while everything fits', () => {
    expect(fitted(WHOLE)).toMatchObject({ gone: [], field: '' })
  })

  it('gives up rows first, then the pictures, the questions, the cards, and only as many as it needs', () => {
    expect(fitted(WHOLE - 1).gone).toEqual(['threads'])
    expect(fitted(WHOLE - 41).gone).toEqual(['threads', 'row-3'])
    expect(fitted(WHOLE - 149).gone).toEqual(['threads', 'row-3', 'row-2', 'rows', 'pictures'])
    expect(fitted(WHOLE - 269).gone).toEqual(['threads', 'row-3', 'row-2', 'rows', 'pictures', 'questions', 'cards'])
    expect(fitted(BASE + FIELD).gone).toEqual(Object.keys(PARTS))
  })

  it('lets the question field scroll sooner when nothing else is left to give', () => {
    expect(fitted(BASE + 70)).toMatchObject({ gone: Object.keys(PARTS), field: '70px', over: 0 })
  })

  it('brings everything back when the window grows, and leaves no mark once the chat has started', () => {
    room = BASE + 70
    const view = render(<Pane />)
    const pane = view.getByTestId('pane')
    expect(gone(pane)).toHaveLength(Object.keys(PARTS).length)
    room = WHOLE
    act(() => resized())
    expect(gone(pane)).toEqual([])
    expect(pane.style.getPropertyValue('--field')).toBe('')
    room = BASE
    view.rerender(<Pane on={false} />)
    expect(pane.dataset.gone).toBeUndefined()
    expect(pane.style.getPropertyValue('--field')).toBe('')
  })
})
