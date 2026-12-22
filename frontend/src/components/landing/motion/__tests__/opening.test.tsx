import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { LandingPage } from '@/pages/LandingPage'
import { buildOpening } from '../openingMotion'

afterEach(() => {
  Reflect.deleteProperty(document, 'fonts')
})

it('brings in the claim, the lead line and Sign In when the wait is over, though the photo never arrives', async () => {
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => Promise.resolve([]) } })
  const { container } = render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>
  )
  const root = container.querySelector<HTMLElement>('[data-landing]')!
  root.querySelector<HTMLImageElement>('[data-hero-photo]')!.decode = () => new Promise(() => {})
  root.style.setProperty('--l-open', '0.15')
  root.dataset.opening = String(performance.now() + 100)
  const leave = buildOpening(root, { words: (element) => [element as HTMLElement], revert: () => {} })
  const shown = () =>
    ['[data-open="claim"]', '[data-open="lead"]', '.l-bar .l-action'].map(
      (part) => root.querySelector<HTMLElement>(part)!.style.opacity !== '0'
    )
  expect(shown()).toEqual([false, false, false])
  // The gate gives the wait 2.5 s, so the text has 1.5 s left to show within 4 s.
  await vi.waitFor(() => expect(shown()).toEqual([true, true, true]), { timeout: 1500 })
  leave?.()
})
