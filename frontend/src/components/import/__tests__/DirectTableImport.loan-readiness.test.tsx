import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DEFAULT_PROJECT_SETTINGS } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { DirectTableImport } from '@/components/import/DirectTableImport'
import { fetchProjectSettings, importBookings } from '@/lib/api'

vi.mock('@/lib/api', () => ({
  fetchProjectSettings: vi.fn(async () => ({ settings: DEFAULT_PROJECT_SETTINGS })),
  saveProjectSettings: vi.fn(),
  importBookings: vi.fn(async ({ bookings }: { bookings: object[] }) => ({
    importId: 'IMP-DIRECT-LR',
    bookings: bookings.map((booking, index) => ({ ...booking, id: `BK-${index + 1}` }))
  }))
}))

function renderImport() {
  return render(
    <MemoryRouter>
      <PersonaProvider initialPersona="sales-admin">
        <DirectTableImport held={new Map()} />
      </PersonaProvider>
    </MemoryRouter>
  )
}

async function fillRequiredFields() {
  const unit = await screen.findByLabelText('Unit Number')
  await waitFor(() =>
    expect((screen.getByRole('button', { name: 'Add Another Booking' }) as HTMLButtonElement).disabled).toBe(false)
  )
  fireEvent.change(unit, { target: { value: 'A-20-08' } })
  fireEvent.change(screen.getByLabelText('Buyer Name'), { target: { value: 'SAMPLE BUYER A' } })
}

describe('DirectTableImport Loan Readiness At Booking', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
    vi.mocked(fetchProjectSettings).mockResolvedValue({ settings: DEFAULT_PROJECT_SETTINGS })
  })

  it('renders optional Loan Readiness At Booking controls and saves when all are left blank', async () => {
    renderImport()
    await fillRequiredFields()

    expect(screen.getByText('Loan Readiness At Booking')).toBeTruthy()
    const financingGroup = screen.getByRole('group', { name: 'Financing' })
    expect(within(financingGroup).getByRole('button', { name: 'Cash' })).toBeTruthy()
    expect(within(financingGroup).getByRole('button', { name: 'Bank Loan' })).toBeTruthy()
    expect(within(financingGroup).getByRole('button', { name: 'Not Sure' })).toBeTruthy()

    expect(screen.getByLabelText(/Bank Applied/)).toBeTruthy()

    const preApprovalGroup = screen.getByRole('group', { name: /Pre-Approval/ })
    expect(within(preApprovalGroup).getByRole('button', { name: 'Yes' })).toBeTruthy()
    expect(within(preApprovalGroup).getByRole('button', { name: 'No' })).toBeTruthy()
    expect(within(preApprovalGroup).getByRole('button', { name: 'Not Yet' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Add 1 Booking' }))
    await waitFor(() => expect(importBookings).toHaveBeenCalledOnce())
    const payload = vi.mocked(importBookings).mock.calls[0][0]
    expect(payload.bookings[0].financing ?? null).toBeNull()
    expect(payload.bookings[0].bankApplied ?? null).toBeNull()
    expect(payload.bookings[0].preApproval ?? null).toBeNull()
  })

  it('saves valid financing, bankApplied up to 80 characters, and preApproval', async () => {
    renderImport()
    await fillRequiredFields()

    const bank80 = 'P'.repeat(80)
    fireEvent.click(within(screen.getByRole('group', { name: 'Financing' })).getByRole('button', { name: 'Bank Loan' }))
    fireEvent.change(screen.getByLabelText(/Bank Applied/), { target: { value: bank80 } })
    fireEvent.click(
      within(screen.getByRole('group', { name: /Pre-Approval/ })).getByRole('button', { name: 'Not Yet' })
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add 1 Booking' }))
    await waitFor(() => expect(importBookings).toHaveBeenCalledOnce())
    const payload = vi.mocked(importBookings).mock.calls[0][0]
    expect(payload.bookings[0]).toMatchObject({
      financing: 'bank_loan',
      bankApplied: bank80,
      preApproval: 'not_yet'
    })
  })

  it('keeps Cash buyers saveable with bankApplied and preApproval optional', async () => {
    renderImport()
    await fillRequiredFields()

    fireEvent.click(within(screen.getByRole('group', { name: 'Financing' })).getByRole('button', { name: 'Cash' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 Booking' }))
    await waitFor(() => expect(importBookings).toHaveBeenCalledOnce())
    const payload = vi.mocked(importBookings).mock.calls[0][0]
    expect(payload.bookings[0].financing).toBe('cash')
  })

  it('blocks submit when Bank Applied exceeds 80 characters', async () => {
    renderImport()
    await fillRequiredFields()

    fireEvent.change(screen.getByLabelText(/Bank Applied/), { target: { value: 'B'.repeat(81) } })
    const submit = screen.getByRole('button', { name: 'Add 1 Booking' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    expect(importBookings).not.toHaveBeenCalled()
  })
})
