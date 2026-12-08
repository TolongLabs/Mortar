import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { booking, REFERENCE_DATE, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { useRowSelection } from '@/components/ui/RowSelection'
import type { LegalRow } from '../legal'
import type { LegalUpdateKind } from '../RecordLegalUpdateDialog'
import { LegalQueueTable } from '../LegalQueueTable'

vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

for (const observer of ['ResizeObserver', 'IntersectionObserver'] as const) {
  vi.stubGlobal(
    observer,
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
}
Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

function LocationEcho() {
  return <div data-testid="location">{useLocation().pathname}</div>
}

const makeRows = (count: number, appointmentNote: string | null = null): LegalRow[] =>
  Array.from({ length: count }, (_, i) => {
    const num = String(i + 1).padStart(2, '0')
    const id = `BK-10${num}`
    return {
      booking: booking(id, { unit: `A-01-${num}` }),
      summary: stalledCase(id, { stage: 'lo_issued', daysSinceLoIssued: 30 - i, stallReasons: [] }),
      appointmentNote
    }
  })

function StatefulTable({ rows, kind = 'spa_appointment_set' }: { rows: LegalRow[]; kind?: LegalUpdateKind }) {
  const { selectedIds, toggle, toggleAll } = useRowSelection()
  return (
    <MemoryRouter initialEntries={['/legal']}>
      <Routes>
        <Route
          path="/legal"
          element={
            <>
              <span data-testid="selected-count">{selectedIds.length}</span>
              <span data-testid="selected-ids">{selectedIds.join(',')}</span>
              <LegalQueueTable
                rows={rows}
                kind={kind}
                referenceDate={REFERENCE_DATE}
                reportedBy="Arvind Raj"
                onRecorded={async () => {}}
                selectedIds={selectedIds}
                onToggleSelected={toggle}
                onToggleAll={toggleAll}
              />
              <LocationEcho />
            </>
          }
        />
        <Route path="/bookings/:id" element={<LocationEcho />} />
      </Routes>
    </MemoryRouter>
  )
}

describe('LegalQueueTable', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('ticks a row checkbox without navigating to the case page and highlights the selected row', () => {
    render(<StatefulTable rows={makeRows(2)} />)

    const row1 = screen.getByRole('row', { name: /Open Booking BK-1001/ })
    const row2 = screen.getByRole('row', { name: /Open Booking BK-1002/ })
    expect(row1.getAttribute('data-state')).toBeNull()
    expect(row2.getAttribute('data-state')).toBeNull()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-1001' }))

    expect(screen.getByTestId('selected-ids').textContent).toBe('BK-1001')
    expect(row1.getAttribute('data-state')).toBe('selected')
    expect(row2.getAttribute('data-state')).toBeNull()
    expect(screen.getByTestId('location').textContent).toBe('/legal')
  })

  it('does not navigate when Enter is pressed on the leading action button', () => {
    render(<StatefulTable rows={makeRows(2)} />)

    const row1 = screen.getByRole('row', { name: /Open Booking BK-1001/ })
    const button = within(row1).getByRole('button', { name: 'Record Appointment' })
    fireEvent.keyDown(button, { key: 'Enter' })

    expect(screen.getByTestId('location').textContent).toBe('/legal')
  })

  it('selects and unselects only the current page when Select all is toggled', () => {
    render(<StatefulTable rows={makeRows(16)} />)

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all bookings' }))
    expect(screen.getByTestId('selected-count').textContent).toBe('15')
    expect(screen.getByTestId('selected-ids').textContent).not.toContain('BK-1016')

    fireEvent.click(screen.getByRole('button', { name: 'Next Page' }))
    expect(screen.getByRole('checkbox', { name: 'Select all bookings' }).getAttribute('aria-checked')).toBe('false')

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all bookings' }))
    expect(screen.getByTestId('selected-count').textContent).toBe('16')

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all bookings' }))
    expect(screen.getByTestId('selected-count').textContent).toBe('15')
    expect(screen.getByTestId('selected-ids').textContent).not.toContain('BK-1016')
  })

  it('shows one button on the row and puts the second action in More Actions', async () => {
    const rows = [
      {
        booking: booking('BK-1001', { unit: 'A-01-01' }),
        summary: stalledCase('BK-1001', { stage: 'lo_issued', daysSinceLoIssued: 40, stallReasons: [] }),
        appointmentNote: 'Appointment On 2026-09-10'
      },
      {
        booking: booking('BK-1002', { unit: 'A-01-02' }),
        summary: stalledCase('BK-1002', { stage: 'lo_issued', daysSinceLoIssued: 20, stallReasons: [] }),
        appointmentNote: 'Appointment On 2026-10-05'
      }
    ]
    render(<StatefulTable rows={rows} kind="spa_signed" />)

    const missedRow = screen.getByRole('row', { name: /Open Booking BK-1001/ })
    expect(within(missedRow).getByRole('button', { name: 'Reschedule' })).toBeTruthy()
    expect(within(missedRow).queryByRole('button', { name: 'Record Signing' })).toBeNull()

    const upcomingRow = screen.getByRole('row', { name: /Open Booking BK-1002/ })
    expect(within(upcomingRow).getByRole('button', { name: 'Record Signing' })).toBeTruthy()
    expect(within(upcomingRow).queryByRole('button', { name: 'Reschedule' })).toBeNull()

    fireEvent.keyDown(within(missedRow).getByRole('button', { name: 'More Actions For BK-1001' }), { key: 'ArrowDown' })
    const menu = await screen.findByRole('menu')
    const menuItem = within(menu).getByRole('menuitem', { name: 'Record Signing' })
    fireEvent.click(menuItem)

    expect(await screen.findByRole('dialog')).toBeTruthy()
    expect(screen.getByText('Record The SPA Signing')).toBeTruthy()
    expect(screen.getByTestId('location').textContent).toBe('/legal')
  })

  it('uses the Secondary variant on leading action buttons and renders no Primary button anywhere inside the table', () => {
    const { rerender } = render(<StatefulTable rows={makeRows(2)} kind="spa_appointment_set" />)

    const firstQueueButtons = screen.getAllByRole('button', { name: 'Record Appointment' })
    expect(firstQueueButtons).toHaveLength(2)
    for (const button of firstQueueButtons) {
      expect(button.className).toContain('border-input')
      expect(button.className).not.toContain('bg-primary')
    }

    rerender(<StatefulTable rows={makeRows(2, 'Appointment On 2026-10-05')} kind="spa_signed" />)

    const secondQueueButtons = screen.getAllByRole('button', { name: 'Record Signing' })
    expect(secondQueueButtons).toHaveLength(2)
    for (const button of secondQueueButtons) {
      expect(button.className).toContain('border-input')
      expect(button.className).not.toContain('bg-primary')
    }

    const table = screen.getByRole('table')
    for (const button of within(table).getAllByRole('button')) {
      expect(button.className).not.toContain('bg-primary')
    }
  })

  it('pages 16 rows at 15 per page, returns to page one on sort, and hides the bar for 15 rows', () => {
    function DynamicTable() {
      const [count, setCount] = useState(16)
      return (
        <>
          <button type="button" onClick={() => setCount(15)}>
            Shrink To 15
          </button>
          <StatefulTable rows={makeRows(count)} />
        </>
      )
    }

    render(<DynamicTable />)
    const bodyRows = () => within(screen.getByRole('table').querySelector('tbody')!).getAllByRole('row')
    const bodyIds = () => bodyRows().map((row) => within(row).getAllByRole('cell')[1].textContent)
    const expectedFirst15 = Array.from({ length: 15 }, (_, i) => `BK-10${String(i + 1).padStart(2, '0')}`)

    expect(screen.getByText('Showing 1 To 15 Of 16')).toBeTruthy()
    expect(bodyRows()).toHaveLength(15)
    expect(bodyIds()).toEqual(expectedFirst15)

    fireEvent.click(screen.getByRole('button', { name: 'Next Page' }))
    expect(screen.getByText('Showing 16 To 16 Of 16')).toBeTruthy()
    expect(bodyRows()).toHaveLength(1)
    expect(bodyIds()).toEqual(['BK-1016'])

    fireEvent.click(screen.getByRole('button', { name: 'Booking' }))
    expect(screen.getByText('Showing 1 To 15 Of 16')).toBeTruthy()
    expect(bodyRows()).toHaveLength(15)
    expect(bodyIds()).toEqual(expectedFirst15)

    fireEvent.click(screen.getByRole('button', { name: 'Shrink To 15' }))
    expect(screen.queryByText(/Showing /)).toBeNull()
    expect(screen.getByRole('row', { name: /Open Booking BK-1015/ })).toBeTruthy()
  })
})
