// @vitest-environment jsdom
/** Content that changes in place (#853): it moves on a change only, and focus and typed text stay. */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let reduced = false
vi.mock('framer-motion', () => ({ useReducedMotion: () => reduced }))
import { Swap } from '../arrive'

const animate = vi.fn()
beforeEach(() => {
  reduced = false
  animate.mockClear()
  Element.prototype.animate = animate
})
afterEach(() => {
  cleanup()
  delete (Element.prototype as Partial<Element>).animate
})

const card = (id: number, words: string) => (
  <Swap id={id}>
    <p>{words}</p>
    <button type="button">Dismiss</button>
  </Swap>
)

it('moves when its id changes, not on first load or when only its words change', () => {
  const { rerender } = render(card(0, 'One'))
  rerender(card(0, 'One, updated'))
  expect(animate).not.toHaveBeenCalled()
  rerender(card(1, 'Two'))
  expect(animate).toHaveBeenCalledTimes(1)
})

it('keeps focus on the button that was pressed', () => {
  const { rerender } = render(card(0, 'One'))
  screen.getByRole('button').focus()
  rerender(card(1, 'Two'))
  expect(document.activeElement).toBe(screen.getByRole('button'))
})

it('changes at once under reduced motion', () => {
  reduced = true
  const { rerender } = render(card(0, 'One'))
  rerender(card(1, 'Two'))
  expect(screen.getByText('Two')).toBeTruthy()
  expect(animate).not.toHaveBeenCalled()
})
