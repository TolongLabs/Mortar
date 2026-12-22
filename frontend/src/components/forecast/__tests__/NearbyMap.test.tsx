/** #809: the illustrated map in Nearby Projects. Distances are the table's own; nothing is asked of a map service. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE, generate, projectFigures } from '@mortar/core'
import { NearbyForecast } from '../NearbyForecast'

const dataset = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 20 })
const rows = projectFigures(dataset)
const nearby = rows.filter((row) => !row.ours)

afterEach(cleanup)

function open() {
  render(<NearbyForecast dataset={dataset} />)
  const map = screen.getByRole('group', { name: 'Map Of Nearby Projects' })
  const table = screen.getByRole('table', { name: 'Nearby Projects' })
  return {
    map,
    // Our own row says "(ours)", which its label on the map leaves out.
    marker: (name: string) =>
      within(map).getByRole('button', { name: (label) => label.startsWith(name.replace(' (ours)', '')) }),
    row: (name: string) => within(table).getByRole('row', { name: (label) => label.startsWith(name) })
  }
}

/** Where a marker is drawn, in km from the middle, as the page places it. */
const at = (marker: HTMLElement) => ({
  x: Number(marker.style.getPropertyValue('--x')),
  y: Number(marker.style.getPropertyValue('--y'))
})

describe('the map', () => {
  it('draws each project at the distance its table row gives, from Aster Heights in the middle', () => {
    const { map, marker, row } = open()
    expect(within(map).getAllByRole('button')).toHaveLength(rows.length)
    expect(at(marker('Aster Heights'))).toEqual({ x: 0, y: 0 })
    // The layout has a place of its own for three nearby projects. A fourth needs one before it is added.
    expect(nearby).toHaveLength(3)
    for (const { name, distanceKm } of nearby) {
      const { x, y } = at(marker(name))
      expect(Math.hypot(x, y)).toBeCloseTo(distanceKm!, 6)
      expect(within(row(name)).getByText(`${distanceKm} km away`)).toBeTruthy()
    }
  })

  it('draws the rings at 1, 2 and 3 km on the same scale, with every project inside the frame', () => {
    const { map, marker } = open()
    const drawing = map.querySelector('svg')!
    const [left, top, width, height] = drawing.getAttribute('viewBox')!.split(' ').map(Number)
    expect([left, top]).toEqual([-width! / 2, -height! / 2])
    expect([...drawing.querySelectorAll('[data-ring]')].map((ring) => Number(ring.getAttribute('r')))).toEqual([
      1, 2, 3
    ])
    for (const km of [1, 2, 3]) expect(within(map).getByText(`${km} km`)).toBeTruthy()
    // The markers use the drawing's own width in km, so a ring and a marker at 1 km land on the same spot.
    expect(Number(map.style.getPropertyValue('--span'))).toBe(width)
    for (const { name } of rows) {
      const { x, y } = at(marker(name))
      expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(width! / 2)
    }
  })

  it('marks our project in coral and the others in purple', () => {
    const { marker } = open()
    for (const { name, ours } of rows) {
      const dot = marker(name).firstElementChild!
      expect(dot.classList.contains('bg-v2-data-coral')).toBe(!!ours)
      expect(dot.classList.contains('bg-v2-data-purple')).toBe(!ours)
    }
  })

  it('is drawn in the page and claims no direction', () => {
    const { map } = open()
    expect(map.querySelectorAll('img, image, iframe, [href], [src]')).toHaveLength(0)
    expect(screen.getByRole('region', { name: 'Nearby Projects' }).textContent).not.toMatch(
      /\b(?:north|south|east|west)/i
    )
  })
})

describe('a project on the map', () => {
  const facts = ({ perSqftRm, soldPct, daysToSpa }: (typeof rows)[number]) => [
    `RM ${perSqftRm}`,
    `${soldPct}%`,
    `${daysToSpa} days`
  ]
  const isMarked = (row: HTMLElement) => row.getAttribute('data-state') === 'selected'

  it.each([
    ['hover', (marker: HTMLElement) => fireEvent.pointerMove(marker, { pointerType: 'mouse' })],
    ['focus', (marker: HTMLElement) => fireEvent.focus(marker)],
    [
      'tap',
      (marker: HTMLElement) => {
        fireEvent.pointerDown(marker, { pointerType: 'touch' })
        fireEvent.pointerUp(marker, { pointerType: 'touch' })
        fireEvent.click(marker)
      }
    ]
  ])('shows its price, share sold and days to SPA on %s, and marks its row', async (_, show) => {
    const { marker, row } = open()
    for (const project of nearby) {
      show(marker(project.name))
      const tip = await screen.findByRole('tooltip')
      for (const fact of facts(project)) expect(tip.textContent).toContain(fact)
      for (const other of rows) expect(isMarked(row(other.name))).toBe(other === project)
      fireEvent.keyDown(document, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
      expect(isMarked(row(project.name))).toBe(false)
    }
  })

  it('moves the mark to the next project and clears it when focus leaves', async () => {
    const { marker, row } = open()
    const [first, second] = nearby
    fireEvent.focus(marker(first!.name))
    await screen.findByRole('tooltip')
    fireEvent.blur(marker(first!.name))
    fireEvent.focus(marker(second!.name))
    await waitFor(() => expect(isMarked(row(second!.name))).toBe(true))
    expect(isMarked(row(first!.name))).toBe(false)
    fireEvent.blur(marker(second!.name))
    await waitFor(() => expect(isMarked(row(second!.name))).toBe(false))
  })
})
