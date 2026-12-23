/** #838: a list on the Overview shows whole rows only. jsdom measures nothing, so the heights are given here. */
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useFitItems } from '../useFitRows'

let room = 0
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => room)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return Number(this.dataset.height ?? 0)
  })
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    let top = 0
    for (let row = this.previousElementSibling; row; row = row.previousElementSibling)
      top += Number((row as HTMLElement).dataset.height)
    return top
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document, 'fonts')
})

function List({ heights }: { heights: number[] }) {
  const { list, shown } = useFitItems<HTMLUListElement>(heights.length)
  return (
    <div>
      <ul {...list}>
        {heights.map((height, i) => (
          <li key={i} hidden={i >= shown} data-height={height}>
            Row {i + 1}
          </li>
        ))}
      </ul>
    </div>
  )
}
const rows = () => screen.queryAllByRole('listitem').map((row) => row.textContent)

it('drops the first row that would be cut and every row after it, even a short one', () => {
  room = 100
  render(<List heights={[40, 40, 60, 10]} />)
  expect(rows()).toEqual(['Row 1', 'Row 2'])
})

it('shows every row when they fit, and where nothing can be measured', () => {
  room = 150
  const { unmount } = render(<List heights={[40, 40, 60, 10]} />)
  expect(rows()).toHaveLength(4)
  unmount()
  room = 0
  render(<List heights={[40, 40, 60, 10]} />)
  expect(rows()).toHaveLength(4)
})

it('measures again when the same rows get shorter text', () => {
  room = 100
  const { rerender } = render(<List heights={[40, 40, 60]} />)
  expect(rows()).toHaveLength(2)
  rerender(<List heights={[40, 40, 20]} />)
  expect(rows()).toHaveLength(3)
})

it('measures again when the font arrives, since the box around the list keeps its size', () => {
  const fonts = new EventTarget()
  Object.defineProperty(document, 'fonts', { value: fonts, configurable: true })
  room = 100
  render(<List heights={[40, 40, 60]} />)
  expect(rows()).toHaveLength(2)
  document.querySelectorAll('li')[2]!.dataset.height = '20'
  act(() => void fonts.dispatchEvent(new Event('loadingdone')))
  expect(rows()).toHaveLength(3)
})
