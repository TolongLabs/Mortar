import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE, STORIES, forecastInsights, generate, type ForecastInsights } from '@mortar/core'
import { ForecastReports, type HistoryReach } from '../ForecastReports'

vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
const INSIGHTS = forecastInsights(
  {
    bookings: [...generated.bookings, ...STORIES.map((story) => story.booking)],
    applications: [...generated.applications, ...STORIES.flatMap((story) => story.applications)],
    events: [...generated.events, ...STORIES.flatMap((story) => story.events)]
  },
  REFERENCE_DATE
)

function renderLost(insights: ForecastInsights = INSIGHTS, reach?: HistoryReach) {
  render(
    <MemoryRouter initialEntries={['/forecast?report=lost']}>
      <ForecastReports insights={insights} reach={reach} />
    </MemoryRouter>
  )
  return within(screen.getByRole('region', { name: 'Lost Bookings' }))
}

function openMethod(pane: ReturnType<typeof within>) {
  fireEvent.click(pane.getByRole('button', { name: 'How This Is Counted' }))
  return within(screen.getByRole('dialog'))
}

describe('Lost Bookings exits', () => {
  it('lists confirmed causes with their recorded counts and booked values', () => {
    const pane = renderLost()
    expect(
      pane.getByRole('img', {
        name: 'Confirmed Cause: Loan Rejected 17 · RM 9.0m, Buyer Went Hesitant 4 · RM 2.6m, Buyer Withdrew 4 · RM 2.0m'
      })
    ).toBeTruthy()
  })

  it('states the time those bookings held their units off the market', () => {
    const pane = renderLost()
    expect(pane.getByRole('img', { name: 'Held Off The Market: Unit-Days 706' })).toBeTruthy()
    expect(pane.getByText('Median Days To Exit').parentElement?.querySelector('dd')?.textContent).toBe('21 d')
  })

  it('explains that a rejection takes priority over a buyer withdrawal', () => {
    const method = openMethod(renderLost())
    expect(method.getByText(/counted under the first that applies: Loan Rejected, Buyer Withdrew/)).toBeTruthy()
  })

  it('prints each confirmed cause total once in the chart (issue L9)', () => {
    const chart = within(renderLost().getByRole('img', { name: /^Confirmed Cause:/ }))
    expect(chart.getAllByText('17 · RM 9.0m')).toHaveLength(1)
  })
})

describe('Lost Bookings financing outcomes', () => {
  it('shows observed outcomes without a recovery estimate or range', () => {
    const pane = renderLost()
    expect(
      pane.getByRole('img', { name: 'Second Bank Tried, 11: Signed 4, Cancelled Or Lapsed 3, Still Open 4' })
    ).toBeTruthy()
    const method = openMethod(pane)
    expect(method.getByText(/no recoverable money or units are forecast/i)).toBeTruthy()
    for (const scope of [pane, method]) {
      expect(scope.queryAllByText(/^(?!no\b).*\b(?:recovery|recoverable)\b/i)).toHaveLength(0)
      const ranges = scope.queryAllByText(
        /^(?!showing\b).*(?:\brange\b|\d[\d.,]*[km%]?\s*(?:\s-\s|–|\bto\b)\s*(?:RM\s*)?\d)/i
      )
      expect(ranges.map((element) => element.textContent)).toEqual([])
    }
  })

  it('gives no signed count to a desk that loses a booking as it signs', () => {
    const pane = renderLost(INSIGHTS, 'assigned')
    expect(
      pane.getByRole('img', { name: 'Unsigned After A Second Bank, 7: Cancelled Or Lapsed 3, Still Open 4' })
    ).toBeTruthy()
    const method = openMethod(pane)
    expect(method.getByText(/How many signed is not shown here/)).toBeTruthy()
    expect(method.queryByText(/\d+ signed|bookings? signed\./)).toBeNull()
  })

  it('shows the completed sample and warns that it may be too few', () => {
    const method = openMethod(renderLost())
    expect(method.getByText(/4 of 7 completed bookings signed/)).toBeTruthy()
    expect(method.getByText(/may be too few to judge by/i)).toBeTruthy()
  })

  it('shows the observed count for each second-bank outcome', () => {
    const chart = within(renderLost().getByRole('img', { name: /^Second Bank Tried, 11/ }))
    expect(chart.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'Signed4',
      'Cancelled Or Lapsed3',
      'Still Open4'
    ])
  })

  it('links live financing reviews straight to their case files', () => {
    const pane = renderLost()
    fireEvent.mouseDown(pane.getByRole('tab', { name: 'Financing Reviews 3' }))
    expect(pane.getByRole('link', { name: 'C-12-06' }).getAttribute('href')).toBe('/bookings/BK-0016')
    expect(pane.getByRole('link', { name: 'B-21-09' }).getAttribute('href')).toBe('/bookings/BK-0044')
    expect(pane.getByRole('link', { name: 'B-10-10' }).getAttribute('href')).toBe('/bookings/BK-0066')
  })

  it('uses an empty state when no second-bank attempts are recorded', () => {
    const pane = renderLost({
      ...INSIGHTS,
      secondBank: {
        ...INSIGHTS.secondBank,
        attemptedCount: 0,
        signedCount: 0,
        resolvedCount: 0,
        pendingCount: 0,
        rows: []
      }
    })
    fireEvent.mouseDown(pane.getByRole('tab', { name: 'Second Bank 0' }))
    expect(pane.getByText('No bookings are recorded as going to another bank after a rejection.')).toBeTruthy()
    expect(pane.queryByRole('link')).toBeNull()
  })

  it('shows when no open booking qualifies for financing review', () => {
    const pane = renderLost({ ...INSIGHTS, secondBank: { ...INSIGHTS.secondBank, followUp: [] } })
    fireEvent.mouseDown(pane.getByRole('tab', { name: 'Financing Reviews 0' }))
    expect(pane.getByText('No open rejected bookings are waiting for a financing review.')).toBeTruthy()
  })
})
