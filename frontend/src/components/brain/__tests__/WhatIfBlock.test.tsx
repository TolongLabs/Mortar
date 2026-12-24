/** The what-if card: the figures that follow the slider, the words for the change, and the way back. */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { changePace } from '@mortar/core'
import type { WhatIfBlock as WhatIf } from '@/lib/api'
import { heardWhatIf, WhatIfBlock } from '../WhatIfBlock'

const block: WhatIf = {
  kind: 'what_if',
  change: -33,
  measure: 'spa_signings',
  past: [{ month: '2026-12', value: 14, soFar: true }],
  months: [
    { month: '2027-01', expected: 20, low: 15, high: 25 },
    { month: '2027-02', expected: 18, low: 13, high: 24 }
  ],
  total: { expected: 38, low: 28, high: 49 },
  takeaway: 'If the past pace holds, about 38 SPA signings.',
  basis: 'From 58 SPA signings.',
  drawnAt: '2026-12-24T04:00:00.000Z'
}
const show = (data: WhatIf = block) => {
  render(
    <MemoryRouter>
      <WhatIfBlock block={data} />
    </MemoryRouter>
  )
  const region = screen.getByRole('region')
  const slider = within(region).getByRole('slider', { name: 'Change In Pace' })
  return {
    region,
    slider,
    press: (key: string) => fireEvent.keyDown(slider, { key }),
    rows: () => [...region.querySelectorAll('ul')[0]!.children].map((li) => li.textContent),
    headline: () => region.querySelector('p')!.textContent
  }
}
const chartRows = (percent: number) =>
  changePace(block, percent).months.map(
    (m, i) => `${['Jan', 'Feb'][i]} 2027Past pace ${block.months[i]!.expected}, changed pace ${m.expected}`
  )

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})

describe('What If', () => {
  it('shows the change asked exactly, with its words and the quiet line', () => {
    const { region, slider, rows, headline } = show()
    expect(slider.getAttribute('aria-valuenow')).toBe('-33')
    expect(slider.getAttribute('aria-valuetext')).toBe('33 percent slower')
    expect(slider.getAttribute('aria-valuemin')).toBe('-90')
    expect(slider.getAttribute('aria-valuemax')).toBe('200')
    expect(within(region).getByText('33% Slower')).toBeTruthy()
    expect(headline()).toBe(
      'If signings slow down by 33%, about 25 SPA signings from Jan 2027 to Feb 2027, 13 fewer than at the past pace.'
    )
    expect(headline()).toBe(heardWhatIf(block))
    expect(rows()).toEqual(chartRows(-33))
    expect(region.textContent).toContain(`An Assumption, Not The Forecast. ${block.basis}`)
    expect(within(region).queryByRole('button', { name: 'Reset' })).toBeNull()
  })

  it('moves in steps of five from the keyboard, the figures with it, and goes back on Reset', () => {
    const { region, slider, press, rows, headline } = show()
    press('ArrowRight')
    expect(slider.getAttribute('aria-valuenow')).toBe('-30')
    expect(rows()).toEqual(chartRows(-30))
    fireEvent.click(within(region).getByRole('button', { name: 'Month By Month' }))
    const cells = [...region.querySelectorAll('tbody tr')].map((row) => [...row.children].map((c) => c.textContent))
    expect(cells[0]).toEqual(['Jan 2027', '20', '1411 \u2013 18'])

    fireEvent.click(within(region).getByRole('button', { name: 'Reset' }))
    expect(slider.getAttribute('aria-valuenow')).toBe('-33')
    expect(rows()).toEqual(chartRows(-33))
    expect(headline()).toBe(heardWhatIf(block))
    expect(document.activeElement).toBe(slider)

    press('ArrowLeft')
    expect(slider.getAttribute('aria-valuenow')).toBe('-35')
  })

  it('says slower, past pace and faster', () => {
    const { region, slider, press, headline } = show({ ...block, change: -5 })
    press('ArrowRight')
    expect(slider.getAttribute('aria-valuetext')).toBe('Past pace')
    expect(headline()).toBe('At the past pace, about 38 SPA signings from Jan 2027 to Feb 2027.')
    press('ArrowRight')
    expect(slider.getAttribute('aria-valuetext')).toBe('5 percent faster')
    expect(within(region).getByText('5% Faster')).toBeTruthy()
    expect(headline()).toContain('If signings speed up by 5%')
    expect(headline()).toContain('2 more than at the past pace.')
    press('End')
    expect(slider.getAttribute('aria-valuenow')).toBe('200')
    press('Home')
    expect(slider.getAttribute('aria-valuenow')).toBe('-90')
  })

  it('writes one in the singular, and money as money', () => {
    const one = { month: '2027-01', expected: 2, low: 1, high: 3 }
    expect(heardWhatIf({ ...block, months: [one], total: one, change: -50 })).toBe(
      'If signings slow down by 50%, about 1 SPA signing in Jan 2027, 1 fewer than at the past pace.'
    )
    const value = { month: '2027-01', expected: 10_000_000, low: 8_000_000, high: 12_000_000 }
    expect(heardWhatIf({ ...block, measure: 'booking_value', months: [value], total: value, change: -20 })).toBe(
      'If booking value falls by 20%, about RM 8.0m of new bookings in Jan 2027, RM 2.0m less than at the past pace.'
    )
    expect(heardWhatIf({ ...block, months: [one], total: one, change: 1 })).toContain('the same as at the past pace.')
  })
})
