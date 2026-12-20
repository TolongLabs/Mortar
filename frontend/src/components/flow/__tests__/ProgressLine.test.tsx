import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { FlowStep } from '@mortar/core'
import { FLOW_STEPS, ProgressLine } from '../ProgressLine'

const IDS: FlowStep[] = ['papers', 'banks', 'offer', 'client_yes', 'spa_draft', 'buyer_ready', 'signing', 'signed']

describe('ProgressLine (AC9)', () => {
  it('has the eight steps of the eSPA flow, in order, and none of the old signing-date step', () => {
    expect(FLOW_STEPS.map((s) => s.id)).toEqual(IDS)
    expect(FLOW_STEPS.map((s) => s.label)).toEqual([
      'Papers',
      'Banks',
      'Offer',
      'Buyer Says Yes',
      'eSPA Check',
      'Buyer Ready',
      'Signing',
      'Signed'
    ])
  })

  it.each(IDS)('step %s is the only current one, earlier steps are done and later steps are later', (step) => {
    const { unmount } = render(<ProgressLine step={step} />)
    const items = within(screen.getByRole('list', { name: 'Progress' })).getAllByRole('listitem')
    expect(items).toHaveLength(8)
    const at = IDS.indexOf(step)
    items.forEach((li, i) => {
      expect(li.getAttribute('aria-current')).toBe(i === at ? 'step' : null)
      const text = li.textContent ?? ''
      expect(text.startsWith(i < at ? 'Done: ' : i === at ? 'Now: ' : 'Later: ')).toBe(true)
    })
    // the narrow-screen line counts the same eight
    expect(document.body.textContent).toContain(`Step ${at + 1} of 8`)
    unmount()
  })

  it('does not use a seven-column grid any more', () => {
    render(<ProgressLine step="papers" />)
    expect(screen.getByRole('list', { name: 'Progress' }).className).not.toMatch(/grid-cols-7\b/)
  })
})
