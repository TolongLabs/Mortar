import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { DEFAULT_PROJECT_SETTINGS, REFERENCE_DATE, parseCsv, readBookingSheet } from '@mortar/core'
import { SheetReview } from '@/components/import/SheetReview'

const HEADER = 'Unit No,Purchaser Name,IC Number,Phone,Age,SPA Price (RM),Booking Date,Gross Monthly Income (RM)'

function buildReading(rowCsv: string) {
  return readBookingSheet(parseCsv([HEADER, rowCsv].join('\n')), {
    referenceDate: REFERENCE_DATE,
    defaults: {
      project: DEFAULT_PROJECT_SETTINGS.projectName,
      salesOwner: 'Nurul Aina',
      loanOwner: 'Tan Mei Ling',
      legalFirm: 'Unassigned'
    },
    settings: DEFAULT_PROJECT_SETTINGS
  })
}

function confirmOutlierPrompt() {
  const checkbox = screen.queryByRole('checkbox')
  if (checkbox) {
    fireEvent.click(checkbox)
    return
  }
  const confirmButton = screen.queryByRole('button', { name: /confirm/i })
  if (confirmButton) {
    fireEvent.click(confirmButton)
  }
}

describe('SheetReview plausibility and rounding notices', () => {
  it('shows a visible rounding notice in the import preview when decimals were rounded', () => {
    const sheet = buildReading('A-03-03A,Sample Buyer,000000-00-0001,+60 00-000 0001,34,480000.50,1/9/2026,1.5')
    render(<SheetReview sheet={sheet} importing={false} onImport={vi.fn()} />)

    const text = document.body.textContent ?? ''
    expect(text).toMatch(/round/i)
    expect(text).toMatch(/480,?001/)
  })

  it('imports only the plausible row before ticking, then both rows after ticking', () => {
    const sheet = buildReading(
      [
        'A-03-03,Plausible Buyer,000000-00-0002,+60 00-000 0002,34,"548,000",1/9/2026,"7,200"',
        'A-03-01,Outlier Buyer,000000-00-0010,+60 00-000 0010,34,"1,500,000,000",1/9/2026,"7,200"'
      ].join('\n')
    )
    const onImport = vi.fn()
    render(<SheetReview sheet={sheet} importing={false} onImport={onImport} />)
    const [plausibleRow, unlikelyRow] = sheet.rows
    expect(plausibleRow!.draft).not.toBeNull()
    expect(unlikelyRow!.needsConfirm).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /Import 1 Booking/i }))
    expect(onImport).toHaveBeenCalledOnce()
    expect(onImport.mock.calls[0]![0]).toEqual([plausibleRow!.draft])

    confirmOutlierPrompt()
    fireEvent.click(screen.getByRole('button', { name: /Import 2 Bookings/i }))
    expect(onImport).toHaveBeenCalledTimes(2)
    expect(onImport.mock.calls[1]![0]).toEqual([plausibleRow!.draft, unlikelyRow!.draft])
  })

  it('requires human confirmation before importing a sheet with an extreme income, then allows import', () => {
    const sheet = buildReading('A-03-02,Sample Buyer,000000-00-0003,+60 00-000 0003,34,"480,000",1/9/2026,99999999999')
    const onImport = vi.fn()
    render(<SheetReview sheet={sheet} importing={false} onImport={onImport} />)

    const importButton = screen.getByRole('button', { name: /Import 1 Booking/i }) as HTMLButtonElement
    if (!importButton.disabled) {
      fireEvent.click(importButton)
    }
    expect(onImport).not.toHaveBeenCalled()

    confirmOutlierPrompt()
    if (!onImport.mock.calls.length) {
      fireEvent.click(screen.getByRole('button', { name: /Import 1 Booking|Confirm/i }))
    }
    expect(onImport).toHaveBeenCalledOnce()
  })
})
