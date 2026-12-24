/** The projection and the drawings the model composes: what is read, what is drawn and what a screen reader hears. */
import { render, screen, within, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { FiguresBlock as Figures, ProjectionBlock as Projection } from '@/lib/api'
import { blockKey } from '../blockKey'
import { FiguresBlock, heardFigures } from '../FiguresBlock'
import { ProjectionBlock } from '../ProjectionBlock'

const DRAWN = '2026-12-24T04:00:00.000Z'
const projection: Projection = {
  kind: 'projection',
  measure: 'spa_signings',
  past: [
    { month: '2026-11', value: 17, soFar: false },
    { month: '2026-12', value: 14, soFar: true }
  ],
  months: [
    { month: '2027-01', expected: 20, low: 15, high: 25 },
    { month: '2027-02', expected: 18, low: 13, high: 24 }
  ],
  total: { expected: 38, low: 28, high: 49 },
  takeaway: 'If the past pace holds, about 38 SPA signings from Jan 2027 to Feb 2027, between 28 and 49.',
  basis: 'From 58 SPA signings.',
  drawnAt: DRAWN
}
const figures = (form: Figures['form'], rows: [string, string, number][]): Figures => ({
  kind: 'figures',
  form,
  title: 'Who It Waits On',
  columns: [],
  rows: rows.map(([label, text, value]) => ({ label, values: [{ text, value }] })),
  drawnAt: DRAWN
})
const show = (block: Projection | Figures) => {
  render(
    <MemoryRouter>
      {block.kind === 'projection' ? <ProjectionBlock block={block} /> : <FiguresBlock block={block} />}
    </MemoryRouter>
  )
  return screen.getByRole('region')
}

describe('Projection', () => {
  it('names recorded and projected months apart, each projected one with its range', () => {
    const region = show(projection)
    expect(within(region).getByText(projection.takeaway)).toBeTruthy()
    expect(within(region).getByText(projection.basis)).toBeTruthy()
    expect(within(region).getByRole('img').getAttribute('aria-label')).toBe(
      'SPA Signings A Month. Recorded: Nov 2026 17, Dec 2026 14 So Far. ' +
        'Projected: Jan 2027 About 20, 15 To 25; Feb 2027 About 18, 13 To 24.'
    )
    expect(region.textContent).not.toMatch(/forecast/i)
  })

  it('gives every month as a table row a keyboard can open', () => {
    const region = show(projection)
    const fold = within(region).getByRole('button', { name: 'Month By Month', expanded: false })
    fireEvent.click(fold)
    expect(fold.getAttribute('aria-expanded')).toBe('true')
    const rows = [...region.querySelectorAll('tbody tr')].map((row) => [...row.children].map((c) => c.textContent))
    expect(rows).toEqual([
      ['Nov 2026', '17', 'Recorded'],
      ['Dec 2026', '14', 'So Far'],
      ['Jan 2027', '20', '15 \u2013 25'],
      ['Feb 2027', '18', '13 \u2013 24']
    ])
  })
})

describe('Figures', () => {
  it('draws bars to the longest, with every figure as text', () => {
    const region = show(
      figures('bars', [
        ['Bank', '22', 22],
        ['Buyer', '11', 11]
      ])
    )
    const rows = within(region).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual(['Bank22', 'Buyer11'])
    expect(rows.map((row) => row.querySelector<HTMLElement>('[style]')!.style.width)).toEqual(['100%', '50%'])
  })

  it('draws nothing but empty tracks when every figure is zero', () => {
    const region = show(
      figures('bars', [
        ['Bank', '0', 0],
        ['Buyer', '0', 0]
      ])
    )
    for (const row of within(region).getAllByRole('listitem'))
      expect(row.querySelector<HTMLElement>('[style]')!.style.width).toBe('0%')
  })

  it('gives a line its figures in words', () => {
    const line = figures('line', [
      ['Oct 2026', '23', 23],
      ['Nov 2026', '17', 17],
      ['Dec 2026', '14', 14]
    ])
    expect(within(show(line)).getByRole('img').getAttribute('aria-label')).toBe(heardFigures(line))
    expect(heardFigures(line)).toBe('Who It Waits On. Oct 2026: 23. Nov 2026: 17. Dec 2026: 14.')
  })

  it('links a booking in a table and reads each value with its heading', () => {
    const table: Figures = {
      ...figures('table', []),
      columns: ['Waiting', 'With'],
      rows: [
        {
          label: 'BK-0042',
          values: [
            { text: '6 days', value: 6 },
            { text: 'Bank', value: null }
          ]
        }
      ]
    }
    const region = show(table)
    expect(within(region).getByRole('link', { name: 'BK-0042' }).getAttribute('href')).toBe('/bookings/BK-0042')
    expect(
      within(region)
        .getAllByRole('columnheader')
        .map((h) => h.textContent)
    ).toEqual(['Name', 'Waiting', 'With'])
    expect(heardFigures(table)).toBe('Who It Waits On. BK-0042: Waiting 6 days, With Bank.')
  })
})

it('two drawings of one kind are two blocks', () => {
  expect(blockKey(projection)).not.toBe(blockKey({ ...projection, measure: 'new_bookings' }))
  expect(blockKey(figures('bars', []))).not.toBe(blockKey({ ...figures('bars', []), title: 'By Bank' }))
})
