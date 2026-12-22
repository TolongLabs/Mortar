/** #655: the Nearby Projects section and Ask Mortar AI. The page shows the answer's takeaway, table and chart. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SEED, NEARBY_PROJECTS, REFERENCE_DATE, generate, nearbyTakeaway, projectFigures } from '@mortar/core'
import { NearbyForecast } from '../NearbyForecast'

const api = vi.hoisted(() => ({ analyseQuestion: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const dataset = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 20 })

const ANSWER = {
  takeaway: 'We have sold 12 Bumiputera units; the nearest competitor sold 118.',
  table: {
    columns: ['Project', 'Distance', 'Bumiputera units sold', 'All units sold', 'Bumiputera share'],
    rows: [
      ['Aster Heights', '0 km', 12, 40, '30%'],
      ['Meranti Row', '0.4 km', 118, 260, '45%'],
      ['Kelisa Walk', '1.8 km', 103, 220, '47%']
    ]
  },
  chart: [
    { label: 'Aster Heights', value: 30 },
    { label: 'Meranti Row', value: 45 },
    { label: 'Kelisa Walk', value: 47 }
  ],
  dataUsed: 'Our bookings and the nearby projects sample data (within 5 km). Sample data, not real figures.',
  sample: true,
  source: 'ai' as const
}

const renderIt = () => render(<NearbyForecast dataset={dataset} />)
beforeEach(() => {
  vi.clearAllMocks()
  api.analyseQuestion.mockResolvedValue(ANSWER)
})

describe('Nearby Projects (AC2)', () => {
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
  it('offers Analyse With Mortar AI as a secondary button, and the Ask box beneath it', () => {
    renderIt()
    const analyse = screen.getByRole('button', { name: 'Analyse With Mortar AI' })
    expect(analyse).toBeTruthy()
    expect(analyse.classList.contains('bg-v2-accent')).toBe(false)
    expect(analyse.classList.contains('bg-v2-surface')).toBe(true)
    expect(screen.getByRole('region', { name: 'Ask Mortar AI' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Your question' })).toBeTruthy()
  })
})

describe('Ask Mortar AI (AC3)', () => {
  const ask = async (q: string) => {
    renderIt()
    fireEvent.change(screen.getByRole('textbox', { name: 'Your question' }), { target: { value: q } })
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
  }

  it('sends the typed question and renders the takeaway, the table, the chart and the data used', async () => {
    const q = 'How many Bumiputera units have we sold compared with competitors within 5 km?'
    await ask(q)
    expect(await screen.findByText(ANSWER.takeaway)).toBeTruthy()
    expect(api.analyseQuestion).toHaveBeenCalledTimes(1)
    expect(api.analyseQuestion).toHaveBeenCalledWith(q)
    const panel = screen.getByRole('region', { name: 'Ask Mortar AI' })
    const table = within(panel).getByRole('table')
    for (const c of ANSWER.table.columns) expect(within(table).getByRole('columnheader', { name: c })).toBeTruthy()
    for (const row of ANSWER.table.rows) {
      const tr = within(table).getByText(String(row[0])).closest('tr')!
      for (const cell of row) expect(within(tr).getByText(String(cell))).toBeTruthy()
    }
    const chart = within(panel).getByRole('list', { name: 'Chart' })
    expect(within(chart).getAllByRole('listitem')).toHaveLength(ANSWER.chart.length)
    for (const c of ANSWER.chart) {
      const li = within(chart).getByText(c.label).closest('li')!
      expect(within(li).getByText(String(c.value))).toBeTruthy()
    }
    expect(within(panel).getByText(`Data used: ${ANSWER.dataUsed}`)).toBeTruthy()
    expect(within(panel).queryByText('Sample data, not real figures')).toBeNull()
    expect(within(panel).queryByText('Worked example, sample data')).toBeNull()
    expect(within(panel).getByText('Mortar AI worked this out')).toBeTruthy()
  })

  it("the table and chart show the answer's numbers, not any other", async () => {
    api.analyseQuestion.mockResolvedValue({
      ...ANSWER,
      takeaway: 'Short.',
      table: { ...ANSWER.table, rows: [['Aster Heights', '0 km', 7, 9, '78%']] },
      chart: [{ label: 'Aster Heights', value: 78 }]
    })
    await ask('Anything')
    const panel = screen.getByRole('region', { name: 'Ask Mortar AI' })
    const table = await within(panel).findByRole('table')
    expect(within(table).getByText('7')).toBeTruthy()
    expect(within(table).queryByText('118')).toBeNull()
  })

  it('a Try question asks that exact question', async () => {
    renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'Which unit types sell fastest nearby?' }))
    await waitFor(() => expect(api.analyseQuestion).toHaveBeenCalledWith('Which unit types sell fastest nearby?'))
    expect(await screen.findByText(ANSWER.takeaway)).toBeTruthy()
  })

  it('Analyse With Mortar AI asks how our price, sold rate and time to SPA compare, and shows the answer', async () => {
    renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'Analyse With Mortar AI' }))
    await waitFor(() => expect(api.analyseQuestion).toHaveBeenCalledTimes(1))
    expect(String(api.analyseQuestion.mock.calls[0]![0])).toMatch(/price.*sold rate.*time to SPA.*nearby/i)
    expect(await screen.findByText(ANSWER.takeaway)).toBeTruthy()
  })

  it('an empty question cannot be asked', () => {
    renderIt()
    expect((screen.getByRole('button', { name: 'Ask' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByRole('textbox', { name: 'Your question' }), { target: { value: '   ' } })
    expect((screen.getByRole('button', { name: 'Ask' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('a failed answer shows a plain message and no table, takeaway or chart', async () => {
    api.analyseQuestion.mockRejectedValue(
      new Error('Mortar AI could not turn that into a sales count. Try asking it another way.')
    )
    await ask('Gibberish?')
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('Try asking it another way')
    expect(within(screen.getByRole('region', { name: 'Ask Mortar AI' })).queryByRole('table')).toBeNull()
    expect(screen.queryByRole('list', { name: 'Chart' })).toBeNull()
  })

  it('a second question replaces the first answer', async () => {
    await ask('First?')
    await screen.findByText(ANSWER.takeaway)
    api.analyseQuestion.mockResolvedValue({ ...ANSWER, takeaway: 'Second takeaway.' })
    fireEvent.change(screen.getByRole('textbox', { name: 'Your question' }), { target: { value: 'Second?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    expect(await screen.findByText('Second takeaway.')).toBeTruthy()
    expect(screen.queryByText(ANSWER.takeaway)).toBeNull()
  })

  it.each([true, false])('puts no badge on an answer the server marks sample: %s', async (sample) => {
    api.analyseQuestion.mockResolvedValue({ ...ANSWER, sample, dataUsed: 'Our bookings only.' })
    await ask('Ours and nearby')
    await screen.findByText(ANSWER.takeaway)
    const panel = screen.getByRole('region', { name: 'Ask Mortar AI' })
    expect(within(panel).getByText('Data used: Our bookings only.')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/sample/i)
  })
})
