import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PersonaProvider } from '@/lib/persona'
import { RenovationPackagesCard } from '@/components/settings/RenovationPackagesCard'
import { fetchRenovationPackages, saveRenovationPackages } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'

vi.mock('@/lib/api', () => ({
  fetchRenovationPackages: vi.fn(),
  saveRenovationPackages: vi.fn(async (packages) => packages)
}))

const stored = [{ id: 'RP-1', name: 'Scandi Light', priceRm: 38000, packId: 'scandi-light', finishId: 'scandi-light' }]

function hasPlainMessage(errorSpy: ReturnType<typeof vi.spyOn>) {
  const alerts = screen.queryAllByRole('alert')
  if (alerts.some((el) => (el.textContent ?? '').trim().length > 0)) return true
  if (errorSpy.mock.calls.length > 0) return true
  return /number|numeric|minus|negative|decimal|valid|enter/i.test(document.body.textContent ?? '')
}

describe('RenovationPackagesCard numeric validation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchRenovationPackages).mockResolvedValue(stored)
  })

  it('never multiplies decimals by 100 and refuses minus signs and text with a plain message', async () => {
    const errorSpy = vi.spyOn(notify, 'error')
    render(
      <PersonaProvider initialPersona="manager">
        <RenovationPackagesCard />
      </PersonaProvider>
    )

    const priceInput = (await screen.findByLabelText('Price in RM, package 1')) as HTMLInputElement
    const saveButton = screen.getByRole('button', { name: 'Save Packages' }) as HTMLButtonElement

    fireEvent.change(priceInput, { target: { value: '480000.55' } })
    expect(priceInput.value).not.toBe('48000055')

    fireEvent.change(priceInput, { target: { value: '-5000' } })
    expect(priceInput.value).not.toBe('5000')
    if (!saveButton.disabled) fireEvent.click(saveButton)
    expect(saveRenovationPackages).not.toHaveBeenCalled()
    expect(hasPlainMessage(errorSpy)).toBe(true)

    fireEvent.change(priceInput, { target: { value: 'abc' } })
    expect(priceInput.value).not.toBe('0')
    if (!saveButton.disabled) fireEvent.click(saveButton)
    expect(saveRenovationPackages).not.toHaveBeenCalled()
    expect(hasPlainMessage(errorSpy)).toBe(true)
  })
})
