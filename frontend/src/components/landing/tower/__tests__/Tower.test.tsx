import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Tower } from '../Tower'
import { towerCounts } from '../towerCells'

describe('Tower', () => {
  it('renders a decorative grid with the bank focus unit', () => {
    const { container } = render(<Tower size="stage" />)
    const tower = container.querySelector('[data-tower]')
    expect(tower?.getAttribute('aria-hidden')).toBe('true')
    expect(tower?.querySelectorAll('span[data-cell]')).toHaveLength(84)
    const focus = tower?.querySelector('[data-unit="A-12-03"]')
    expect(focus?.hasAttribute('data-cell-focus')).toBe(true)
    expect(focus?.getAttribute('data-state')).toBe('bank')
  })

  it('counts each state in the floor map', () => {
    expect(towerCounts()).toEqual({ total: 84, signed: 46, bank: 16, booked: 15, watch: 5, risk: 2 })
  })

  it('marks the cells selected by the lit predicate', () => {
    const { container } = render(<Tower size="pane" lit={(cell) => cell.state === 'bank'} />)
    const cells = Array.from(container.querySelectorAll('[data-cell]'))
    expect(cells.filter((cell) => cell.getAttribute('data-lit') === 'true')).toEqual(
      cells.filter((cell) => cell.getAttribute('data-state') === 'bank')
    )
    expect(container.querySelectorAll('[data-lit="false"]')).toHaveLength(84 - towerCounts().bank)
  })
})
