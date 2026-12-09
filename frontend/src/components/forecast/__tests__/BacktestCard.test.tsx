import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { forecastInsights, type Dataset } from '@mortar/core'
import { ForecastReports } from '../ForecastReports'

vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

describe('Signing Outlook accuracy check', () => {
  it('does not present an empty evaluation as perfect accuracy', () => {
    const dataset: Dataset = { bookings: [], applications: [], events: [] }
    render(
      <MemoryRouter>
        <ForecastReports insights={forecastInsights(dataset, '2026-10-01')} dataset={dataset} />
      </MemoryRouter>
    )
    fireEvent.click(screen.getByRole('button', { name: 'How This Is Counted' }))
    const method = within(screen.getByRole('dialog'))
    expect(method.getByText(/not enough history before 1 Sep 2026 to run the method then/i)).toBeTruthy()
    expect(method.queryByText(/matched actual signings exactly/i)).toBeNull()
  })
})
