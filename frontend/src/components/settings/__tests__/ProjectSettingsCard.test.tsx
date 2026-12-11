import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_PROJECT_SETTINGS } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { ProjectSettingsCard } from '@/components/settings/ProjectSettingsCard'
import { useProjectSettings } from '@/lib/projectSettings'
import { fetchProjectSettings, saveProjectSettings } from '@/lib/api'

vi.mock('@/lib/api', () => ({
  fetchProjectSettings: vi.fn(async () => ({ settings: DEFAULT_PROJECT_SETTINGS })),
  saveProjectSettings: vi.fn(async (settings) => ({ settings }))
}))

Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

function ProjectSettings({ onSaved }: { onSaved?: () => void }) {
  return <ProjectSettingsCard projectSettings={useProjectSettings()} onSaved={onSaved} />
}

function renderCard(persona: 'manager' | 'sales-admin' = 'manager') {
  return render(
    <PersonaProvider initialPersona={persona}>
      <ProjectSettings />
    </PersonaProvider>
  )
}

describe('ProjectSettingsCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads shared settings and displays block range and law firm', async () => {
    renderCard()
    expect(await screen.findByDisplayValue('Aster Heights')).toBeTruthy()
    expect(screen.getByDisplayValue('A, B, C')).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Floor And Unit Numbering' })).toBeTruthy()
    expect(screen.getByDisplayValue('3')).toBeTruthy()
    expect(screen.getByDisplayValue('28')).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Default Panel Law Firm' })).toBeTruthy()
    expect(fetchProjectSettings).toHaveBeenCalledOnce()
  })

  it('updates the live multi-block inventory preview', async () => {
    renderCard()
    await waitFor(() => expect(screen.queryByText('Loading Project Settings…')).toBeNull())
    const blocks = await screen.findByLabelText('Blocks')
    fireEvent.change(blocks, { target: { value: 'B, C' } })
    expect(screen.getByText(/B-03-01 to C-28-12 \(624 units\)/)).toBeTruthy()
  })

  it('saves the complete block list to the server', async () => {
    renderCard()
    await waitFor(() => expect(screen.queryByText('Loading Project Settings…')).toBeNull())
    const blocks = await screen.findByLabelText('Blocks')
    fireEvent.change(blocks, { target: { value: 'A, B' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Settings/ }))
    await waitFor(() => expect(saveProjectSettings).toHaveBeenCalledOnce())
    expect(vi.mocked(saveProjectSettings).mock.calls[0][0].blocks).toEqual(['A', 'B'])
  })

  it('saves the chosen floor and unit numbering', async () => {
    renderCard()
    await waitFor(() => expect(screen.queryByText('Loading Project Settings…')).toBeNull())
    const numbering = screen.getByRole('combobox', { name: 'Floor And Unit Numbering' })
    expect(numbering.textContent).toContain('Skip Four (3A, 13A, 23A)')
    fireEvent.click(numbering)
    fireEvent.click(await screen.findByRole('option', { name: 'Plain (04, 14, 24)' }))
    fireEvent.click(screen.getByRole('button', { name: /Save Settings/ }))
    await waitFor(() => expect(saveProjectSettings).toHaveBeenCalledOnce())
    expect(vi.mocked(saveProjectSettings).mock.calls[0][0]).toMatchObject({ numbering: 'plain' })
  })

  it('prevents a configured inventory from exceeding 10,000 units', async () => {
    renderCard()
    await waitFor(() => expect(screen.queryByText('Loading Project Settings…')).toBeNull())
    fireEvent.change(screen.getByLabelText('Last Floor'), { target: { value: '200' } })
    fireEvent.change(screen.getByLabelText('Units Per Floor'), { target: { value: '51' } })
    expect(screen.getByRole('alert').textContent).toContain('10,000 Units')
    expect((screen.getByRole('button', { name: /Save Settings/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('disables settings for non-managers', async () => {
    renderCard('sales-admin')
    const field = await screen.findByLabelText('Blocks')
    expect((field as HTMLInputElement).closest('fieldset')?.disabled).toBe(true)
    expect(screen.getByRole('combobox', { name: 'Floor And Unit Numbering' }).matches(':disabled')).toBe(true)
    expect(screen.queryByRole('button', { name: 'Save Settings' })).toBeNull()
  })
})
