import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { LandingPage } from '@/pages/LandingPage'
import { buildPhone } from '../phoneMotion'
import { buildReveals } from '../revealsMotion'

it('fades blocks in without hiding them from the Tab key or a screen reader', () => {
  // No scroll trigger is registered, because jsdom lays nothing out. The state each reveal waits in is what counts.
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  // Time stands still, or on a slow machine a reveal has begun before it is looked at.
  vi.spyOn(Date, 'now').mockReturnValue(Date.now())
  const { container } = render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>
  )
  const root = container.querySelector<HTMLElement>('[data-landing]')!
  const whole = { words: (element: Element) => [element as HTMLElement], revert: () => {} }
  buildReveals(root, whole)
  buildPhone(root, whole)
  const waiting = Array.from(root.querySelectorAll<HTMLElement>('[style*="opacity: 0"]'))
  for (const name of ['data-words', 'data-pane', 'data-card', 'data-steps', 'data-desk', 'data-footer-card'])
    expect(waiting.some((node) => node.hasAttribute(name))).toBe(true)
  expect(waiting.filter((node) => getComputedStyle(node).visibility === 'hidden')).toEqual([])
})
