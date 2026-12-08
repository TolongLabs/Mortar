import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import type { ChartUnit } from '@mortar/core'
import { tooltipPosition, UnitTooltip } from '../UnitTooltip'

const size = { width: 160, height: 48 }
const panel = { width: 500, height: 400 }

const makeUnit = (patch: Partial<ChartUnit> = {}): ChartUnit => ({
  code: 'A-03-01',
  block: 'A',
  floor: 3,
  floorLabel: '03',
  unit: 1,
  unitLabel: '01',
  state: 'available',
  bookingId: null,
  heldBy: null,
  ...patch
})

describe('tooltipPosition', () => {
  test('places the tooltip above the anchor and centred on x by default', () => {
    expect(tooltipPosition({ x: 250, top: 180, bottom: 198 }, size, panel)).toEqual({
      left: 170,
      top: 124
    })
  })

  test('flips below the anchor when above would cross the 8px top margin', () => {
    expect(tooltipPosition({ x: 250, top: 40, bottom: 58 }, size, panel)).toEqual({
      left: 170,
      top: 66
    })
  })

  test('clamps left to stay 8px inside the left edge', () => {
    expect(tooltipPosition({ x: 20, top: 180, bottom: 198 }, size, panel)).toEqual({
      left: 8,
      top: 124
    })
  })

  test('clamps left to stay 8px inside the right edge', () => {
    expect(tooltipPosition({ x: 490, top: 180, bottom: 198 }, size, panel)).toEqual({
      left: 332,
      top: 124
    })
  })
})

describe('UnitTooltip', () => {
  test('renders available units with No Booking Holds This Unit', () => {
    render(<UnitTooltip unit={makeUnit()} anchor={{ x: 250, top: 180, bottom: 198 }} panel={panel} />)
    const tip = screen.getByRole('tooltip')
    expect(tip.textContent).toContain('A-03-01')
    expect(tip.textContent).toContain('Available')
    expect(tip.textContent).toContain('No Booking Holds This Unit')
  })

  test('renders held units with the desk owner name', () => {
    render(
      <UnitTooltip
        unit={makeUnit({ state: 'needs_action', bookingId: 'BK-1', heldBy: 'Nurul Aina' })}
        anchor={{ x: 250, top: 180, bottom: 198 }}
        panel={panel}
      />
    )
    const tip = screen.getByRole('tooltip')
    expect(tip.textContent).toContain('Needs Action')
    expect(tip.textContent).toContain('Nurul Aina’s Desk')
  })
})
