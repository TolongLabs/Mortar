// @vitest-environment jsdom
/** Panels that close with motion (#853) keep their words until they are gone, and take no press while they go. */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Booking } from '@mortar/core'
import { ConfirmDialog } from '@/components/settings/parts'
import { CaseActionSheet } from '../CaseActionSheet'

// jsdom runs no CSS animations: name one per state, so Radix waits for the exit as it does in a browser.
beforeEach(() => {
  const real = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    const style = real(element, pseudo)
    // Radix keeps the live style object and reads the name again when the state changes.
    Object.defineProperty(style, 'animationName', { get: () => element.getAttribute('data-state') ?? 'none' })
    return style
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const booking = { id: 'BK-9001', unit: 'A-12-03', buyer: { name: 'SAMPLE BUYER' } } as Booking

it('the action sheet keeps its title and form while it closes', () => {
  const sheet = (action: 'record' | null) => (
    <CaseActionSheet action={action} booking={booking} onClose={() => {}}>
      {action === 'record' ? <button type="button">Save Update</button> : null}
    </CaseActionSheet>
  )
  const { rerender } = render(sheet('record'))
  rerender(sheet(null))
  const panel = document.querySelector('[role="dialog"]')!
  expect(panel.textContent).toContain('Record An Update')
  expect(panel.textContent).toContain('Save Update')
  expect(panel.hasAttribute('inert')).toBe(true)
})

it('a settings question keeps its title, words and button while it closes', () => {
  const ask = (action: string | null) => (
    <ConfirmDialog action={action} onClose={() => {}} onConfirm={() => {}}>
      {action === 'Replace Key' ? 'The old key stops working at once.' : 'The agent will lose access.'}
    </ConfirmDialog>
  )
  const { rerender } = render(ask('Replace Key'))
  rerender(ask(null))
  const panel = document.querySelector('[role="dialog"]')!
  expect(screen.getAllByText('Replace Key')).toHaveLength(2)
  expect(panel.textContent).toContain('The old key stops working at once.')
  expect(panel.hasAttribute('inert')).toBe(true)
})
