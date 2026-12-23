/** The Nearby Projects section: its table, its takeaway and the question its Ask button sends. */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_PROJECT_SETTINGS,
  DEFAULT_SEED,
  NEARBY_PROJECTS,
  REFERENCE_DATE,
  generate,
  nearbyTakeaway,
  projectFigures,
  type Snapshot
} from '@mortar/core'
import { ASK_EVENT, type AskRequest } from '@/components/brain/askBus'
import { NearbyForecast } from '../NearbyForecast'
import { datasetFor } from '../forecast'

const dataset = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 20 })

const renderIt = () => render(<NearbyForecast dataset={dataset} />)
describe('Nearby Projects', () => {
  it('shows our project and every nearby project with price a sq ft, sold rate and time to SPA', () => {
    renderIt()
    const section = screen.getByRole('region', { name: 'Nearby Projects' })
    const table = within(section).getByRole('table', { name: 'Nearby Projects' })
    for (const name of ['Project', 'Price A Sq Ft', 'Sold', 'Time To SPA'])
      expect(within(table).getByRole('columnheader', { name })).toBeTruthy()
    const rows = projectFigures(dataset)
    expect(within(table).getAllByRole('row')).toHaveLength(NEARBY_PROJECTS.length + 2)
    for (const { name, perSqftRm, soldPct, daysToSpa } of rows) {
      const row = within(table).getByText(name).closest('tr')!
      expect(within(row).getByRole('cell', { name: `RM ${perSqftRm}` })).toBeTruthy()
      expect(within(row).getByRole('cell', { name: `${soldPct}%` })).toBeTruthy()
      expect(within(row).getByRole('cell', { name: daysToSpa === null ? 'No Data' : `${daysToSpa} days` })).toBeTruthy()
    }
    // Our own project has no distance: no distance line, and never a made-up 0 km.
    expect(within(table).queryByText('0 km away')).toBeNull()
    expect(within(table).getByText('0.4 km away')).toBeTruthy()
    // Ours first, then nearest to farthest, each with its own distance.
    expect(
      within(table)
        .getAllByRole('row')
        .slice(2)
        .map((row) => row.textContent)
    ).toEqual(rows.slice(1).map(({ name, distanceKm }) => expect.stringContaining(`${name}${distanceKm} km away`)))
  })
  it('says what the figures mean, and labels nothing as sample data', () => {
    renderIt()
    const section = screen.getByRole('region', { name: 'Nearby Projects' })
    expect(within(section).getByText(nearbyTakeaway(projectFigures(dataset)))).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/sample|simulated|worked example/i)
  })
  it('offers its two questions to the Ask window, sends neither, and holds no Ask box', () => {
    const asked = vi.fn()
    window.addEventListener(ASK_EVENT, (e) => asked((e as CustomEvent<AskRequest>).detail), { once: true })
    renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'Ask Mortar AI About Nearby Projects' }))
    expect(asked).toHaveBeenCalledWith({
      offer: [
        'Which unit types sell fastest nearby?',
        'How many Bumiputera units have we sold compared with competitors within 5 km?'
      ]
    })
    expect(screen.queryByRole('textbox')).toBeNull()
  })
  it("measures our project by the saved layout, as Mortar AI's analysis does", () => {
    const [model] = DEFAULT_PROJECT_SETTINGS.models
    const projectSettings = {
      ...DEFAULT_PROJECT_SETTINGS,
      projectName: 'Kemuning Test',
      models: [{ ...model!, priceRm: 500_000, builtUpSqft: 1000 }]
    }
    const snapshot = { ...dataset, projectSettings } as Snapshot
    render(<NearbyForecast dataset={datasetFor(snapshot)} />)
    const row = screen.getByText('Kemuning Test (ours)').closest('tr')!
    expect(within(row).getByRole('cell', { name: 'RM 500' })).toBeTruthy()
  })
})
