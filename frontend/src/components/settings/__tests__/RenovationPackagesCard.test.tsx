import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PersonaProvider } from '@/lib/persona'
import { RenovationPackagesCard } from '@/components/settings/RenovationPackagesCard'
import { fetchRenovationPackages, saveRenovationPackages } from '@/lib/api'

vi.mock('@/lib/api', () => ({
  fetchRenovationPackages: vi.fn(),
  saveRenovationPackages: vi.fn(async (packages) => packages)
}))

const stored = [
  { id: 'RP-1', name: 'Scandi Light', priceRm: 38000, packId: 'scandi-light', finishId: 'scandi-light' },
  { id: 'RP-2', name: 'Modern Warm', priceRm: 45000, packId: 'modern-warm', finishId: 'modern-warm' }
]

function renderCard() {
  return render(
    <PersonaProvider initialPersona="manager">
      <RenovationPackagesCard />
    </PersonaProvider>
  )
}

describe('RenovationPackagesCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('cannot add or save while the packages are still loading', () => {
    vi.mocked(fetchRenovationPackages).mockReturnValue(new Promise(() => undefined))
    renderCard()
    expect(screen.getByRole('button', { name: /Add Package/ }).matches(':disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Save Packages' }).matches(':disabled')).toBe(true)
  })

  it('stays locked, with a message, when the packages could not be loaded', async () => {
    vi.mocked(fetchRenovationPackages).mockRejectedValue(new Error('Could Not Reach The Server. Try Again.'))
    renderCard()
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Add Package/ }).matches(':disabled')).toBe(true)
    expect(saveRenovationPackages).not.toHaveBeenCalled()
  })

  it('never hands out the ID of a package deleted before saving', async () => {
    vi.mocked(fetchRenovationPackages).mockResolvedValue(stored)
    renderCard()
    await screen.findByDisplayValue('Modern Warm')
    fireEvent.click(screen.getByRole('button', { name: 'Remove package 2' }))
    fireEvent.click(screen.getByRole('button', { name: /Add Package/ }))
    fireEvent.change(screen.getByLabelText('Name, package 2'), { target: { value: 'Fresh' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Packages' }))
    await waitFor(() => expect(saveRenovationPackages).toHaveBeenCalled())
    const sent = vi.mocked(saveRenovationPackages).mock.calls[0]![0]
    expect(sent.map((p) => p.id)).toEqual(['RP-1', 'RP-3'])
  })
})
