import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DEFAULT_PROJECT_SETTINGS } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { DirectTableImport } from '@/components/import/DirectTableImport'
import { fetchProjectSettings, importBookings } from '@/lib/api'

vi.mock('@/lib/api', () => ({
  fetchProjectSettings: vi.fn(async () => ({ settings: DEFAULT_PROJECT_SETTINGS })),
  saveProjectSettings: vi.fn(),
  importBookings: vi.fn(async ({ bookings }: { bookings: object[] }) => ({
    importId: 'IMP-DIRECT-VAL',
    bookings: bookings.map((booking, index) => ({ ...booking, id: `BK-${index + 1}` }))
  }))
}))

async function renderReadyImport() {
  render(
    <MemoryRouter>
      <PersonaProvider initialPersona="sales-admin">
        <DirectTableImport held={new Map()} />
      </PersonaProvider>
    </MemoryRouter>
  )
  const unitInput = await screen.findByLabelText('Unit Number')
  await waitFor(() =>
    expect((screen.getByRole('button', { name: 'Add Another Booking' }) as HTMLButtonElement).disabled).toBe(false)
  )
  fireEvent.change(unitInput, { target: { value: 'A-20-08' } })
  fireEvent.change(screen.getByLabelText('Buyer Name'), { target: { value: 'Sample Buyer' } })
  return screen.getByLabelText('SPA Price') as HTMLInputElement
}

function priceFieldError(priceInput: HTMLInputElement) {
  const describedBy = priceInput.getAttribute('aria-describedby')
  return describedBy ? document.getElementById(describedBy) : null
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

describe('DirectTableImport numeric validation and outlier confirmation', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
    vi.mocked(fetchProjectSettings).mockResolvedValue({ settings: DEFAULT_PROJECT_SETTINGS })
  })

  it('never multiplies decimal SPA price by 100 when typing 480000.55', async () => {
    const priceInput = await renderReadyImport()
    fireEvent.change(priceInput, { target: { value: '480000.55' } })

    expect(priceInput.value).not.toBe('48000055')
    const submit = screen.getByRole('button', { name: /Add 1 Booking/i }) as HTMLButtonElement
    if (!submit.disabled) {
      fireEvent.click(submit)
    }
    for (const call of vi.mocked(importBookings).mock.calls) {
      expect((call[0].bookings[0] as { priceRm: number }).priceRm).not.toBe(48_000_055)
    }
  })

  it('refuses minus signs and non-numeric text in SPA Price with a plain message', async () => {
    const priceInput = await renderReadyImport()

    fireEvent.change(priceInput, { target: { value: '-5000' } })
    expect(priceInput.value).not.toBe('5000')
    expect((screen.getByRole('button', { name: /Add 1 Booking/i }) as HTMLButtonElement).disabled).toBe(true)
    const minusError = priceFieldError(priceInput)
    expect(minusError?.getAttribute('role')).toBe('alert')
    expect(minusError?.textContent ?? '').toMatch(/No Minus Sign, Use 0 Or Higher/)
    expect(importBookings).not.toHaveBeenCalled()

    fireEvent.change(priceInput, { target: { value: 'abc' } })
    expect(priceInput.value).not.toBe('0')
    expect((screen.getByRole('button', { name: /Add 1 Booking/i }) as HTMLButtonElement).disabled).toBe(true)
    const lettersError = priceFieldError(priceInput)
    expect(lettersError?.getAttribute('role')).toBe('alert')
    expect(lettersError?.textContent ?? '').toMatch(/Numbers Only, No Letters Or Symbols/)
    expect(importBookings).not.toHaveBeenCalled()
  })

  it('warns on an outlier SPA price and requires confirmation before importing', async () => {
    const priceInput = await renderReadyImport()
    fireEvent.change(priceInput, { target: { value: '1500000000' } })

    expect(document.body.textContent ?? '').toMatch(/outlier|unusual|confirm|high|range|times|warning/i)

    const submit = screen.getByRole('button', { name: /Add 1 Booking/i }) as HTMLButtonElement
    if (!submit.disabled) {
      fireEvent.click(submit)
    }
    expect(importBookings).not.toHaveBeenCalled()

    confirmOutlierPrompt()
    if (!vi.mocked(importBookings).mock.calls.length) {
      fireEvent.click(screen.getByRole('button', { name: /Add 1 Booking|Confirm/i }))
    }
    await waitFor(() => expect(importBookings).toHaveBeenCalledOnce())
    const sent = vi.mocked(importBookings).mock.calls[0]![0].bookings[0] as { priceRm: number }
    expect(sent.priceRm).toBe(1_500_000_000)
  })
})
