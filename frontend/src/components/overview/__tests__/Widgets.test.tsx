import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { CohortResult, TeamRow, TeamSummary } from '@mortar/core'
import { SpaRate, TeamLoad } from '../Widgets'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const row = (profileId: string, name: string, stalled: number): TeamRow => ({
  profileId,
  name,
  persona: 'sales-admin',
  waiting: stalled,
  stalled,
  overdue: 0,
  longestWait: null,
  valueAtRisk: 0,
  openTasks: 0,
  owned: null
})

const team: TeamSummary = {
  rows: [
    row('sales-nurul-aina', 'Nurul Aina', 4),
    row('loan-tan-mei-ling', 'Tan Mei Ling', 22),
    row('legal-admin', 'Arvind Raj', 3),
    row('sales-farah-izzati', 'Farah Izzati', 2)
  ],
  openBookings: 31,
  unassigned: 0,
  overdue: 0,
  valueAtRisk: 0
}

const showTeam = () =>
  render(
    <MemoryRouter>
      <TeamLoad team={team} />
    </MemoryRouter>
  )

describe('Overview widgets on a page that never scrolls', () => {
  it('shows every stalled desk when the card has room', () => {
    showTeam()
    const card = screen.getByRole('heading', { name: 'Team Load' }).closest('section')!
    expect(
      within(card).getAllByRole('link', { name: /^(Tan Mei Ling|Nurul Aina|Arvind Raj|Farah Izzati)$/ })
    ).toHaveLength(4)
    expect(within(card).getByRole('link', { name: 'Open Team' })).toBeTruthy()
  })

  it('shows only the rows that fit a short card, busiest first, and links to the full list', () => {
    // One 24 px row and its 6 px gap fit a 40 px box; a second row would not.
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(40)
    showTeam()
    const card = screen.getByRole('heading', { name: 'Team Load' }).closest('section')!
    expect(
      within(card).getAllByRole('link', { name: /^(Tan Mei Ling|Nurul Aina|Arvind Raj|Farah Izzati)$/ })
    ).toHaveLength(1)
    expect(within(card).getByRole('link', { name: 'Tan Mei Ling' })).toBeTruthy()
    expect(within(card).getByRole('link', { name: 'View All 4' }).getAttribute('href')).toBe('/team')
  })

  it('puts Signed Later, Exited and Still Unsigned each in its own status-coloured card', () => {
    const result: CohortResult = {
      from: '2026-07-23',
      to: '2026-08-19',
      asOf: '2026-10-01',
      enrolled: 25,
      signedByDay30: 11,
      signedLater: 2,
      exited: 6,
      unsigned: 6,
      maturing: 0,
      rate: 0.44
    }
    render(
      <MemoryRouter>
        <SpaRate result={result} />
      </MemoryRouter>
    )
    const card = screen.getByRole('heading', { name: '30-Day SPA Rate' }).closest('section')!
    const tones = [
      ['Signed Later', '2', 'bg-v2-positive-bg'],
      ['Exited', '6', 'bg-v2-danger-bg'],
      ['Still Unsigned', '6', 'bg-v2-warning-bg']
    ]
    const cards = tones.map(([label, value, tone]) => {
      const outcome = within(card).getByText(label).parentElement!
      expect(outcome.querySelector('dd')?.textContent).toBe(value)
      expect(outcome.classList.contains(tone)).toBe(true)
      return outcome
    })
    expect(new Set(cards).size).toBe(3)
    expect(within(card).getByText('44%')).toBeTruthy()
  })
})
