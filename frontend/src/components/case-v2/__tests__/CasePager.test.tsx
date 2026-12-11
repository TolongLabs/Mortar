import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { CasePager } from '../CasePager'

function renderPager(scrollHeight: number) {
  const shell = document.createElement('main')
  shell.style.overflowY = 'auto'
  Object.defineProperties(shell, {
    clientHeight: { value: 720 },
    scrollHeight: { value: scrollHeight }
  })
  document.body.append(shell)

  render(
    <MemoryRouter>
      <div>
        <CasePager id="BK-0002" previous="BK-0001" next="BK-0003" />
      </div>
    </MemoryRouter>,
    { container: shell }
  )
  return shell
}

it('reveals the pill on scroll or focus and hides it at the top when focus leaves', () => {
  const shell = renderPager(1200)
  const pill = shell.querySelector('nav[aria-label="Case Pager"]')!
  expect(pill.hasAttribute('inert')).toBe(true)
  expect(pill.getAttribute('aria-hidden')).toBe('true')

  shell.scrollTop = 100
  fireEvent.scroll(shell)
  expect(pill.hasAttribute('inert')).toBe(false)
  expect(screen.getByRole('navigation', { name: 'Case Pager' })).toBe(pill)

  shell.scrollTop = 0
  fireEvent.scroll(shell)
  expect(pill.hasAttribute('inert')).toBe(true)

  const next = pill.querySelector<HTMLAnchorElement>('a[aria-label="Next Case"]')!
  act(() => next.focus())
  expect(pill.hasAttribute('inert')).toBe(false)
  expect(document.activeElement).toBe(next)

  shell.tabIndex = -1
  act(() => shell.focus())
  expect(pill.hasAttribute('inert')).toBe(true)
})

it('shows the pill at the top when the shell cannot scroll', () => {
  renderPager(720)
  expect(screen.getByRole('navigation', { name: 'Case Pager' }).hasAttribute('inert')).toBe(false)
})
