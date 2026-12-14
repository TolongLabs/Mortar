import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_PROJECT_SETTINGS } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { ProjectSettingsCard } from '@/components/settings/ProjectSettingsCard'
import { useProjectSettings } from '@/lib/projectSettings'
import { fetchProjectSettings, saveProjectSettings } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'

vi.mock('@/lib/api', () => ({
  fetchProjectSettings: vi.fn(async () => ({ settings: DEFAULT_PROJECT_SETTINGS })),
  saveProjectSettings: vi.fn(async (settings) => ({ settings }))
}))

Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

function ProjectSettings() {
  return <ProjectSettingsCard projectSettings={useProjectSettings()} />
}

async function renderSettingsCard() {
  render(
    <PersonaProvider initialPersona="manager">
      <ProjectSettings />
    </PersonaProvider>
  )
  await waitFor(() => expect(screen.queryByText(/Loading Project Settings/)).toBeNull())
}

function getNumericFields() {
  return [
    { name: 'First Floor', get: () => screen.getByLabelText('First Floor') as HTMLInputElement },
    { name: 'Last Floor', get: () => screen.getByLabelText('Last Floor') as HTMLInputElement },
    { name: 'Units Per Floor', get: () => screen.getByLabelText('Units Per Floor') as HTMLInputElement },
    { name: 'Default SPA Price', get: () => screen.getByLabelText('Default SPA Price') as HTMLInputElement },
    { name: 'Layout Price (RM)', get: () => screen.getAllByLabelText('Price (RM)')[0] as HTMLInputElement }
  ]
}

function hasPlainMessage(errorSpy: ReturnType<typeof vi.spyOn>) {
  const alerts = screen.queryAllByRole('alert')
  if (alerts.some((el) => (el.textContent ?? '').trim().length > 0)) return true
  if (errorSpy.mock.calls.length > 0) return true
  return /number|numeric|minus|negative|decimal|valid|blank|required|enter/i.test(document.body.textContent ?? '')
}

describe('ProjectSettingsCard numeric validation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchProjectSettings).mockResolvedValue({ settings: DEFAULT_PROJECT_SETTINGS })
  })

  it.each([0, 1, 2, 3, 4])(
    'refuses decimal multiplication, minus signs, and text on numeric field %i',
    async (fieldIndex) => {
      const errorSpy = vi.spyOn(notify, 'error')
      await renderSettingsCard()
      const field = getNumericFields()[fieldIndex]!
      const input = field.get()
      const saveButton = screen.getByRole('button', { name: /Save Settings/ }) as HTMLButtonElement

      fireEvent.change(input, { target: { value: '480000.55' } })
      expect(input.value).not.toBe('48000055')

      fireEvent.change(input, { target: { value: '-5000' } })
      expect(input.value).not.toBe('5000')
      if (!saveButton.disabled) fireEvent.click(saveButton)
      expect(saveProjectSettings).not.toHaveBeenCalled()
      expect(hasPlainMessage(errorSpy)).toBe(true)

      fireEvent.change(input, { target: { value: 'abc' } })
      expect(input.value).not.toBe('0')
      if (!saveButton.disabled) fireEvent.click(saveButton)
      expect(saveProjectSettings).not.toHaveBeenCalled()
      expect(hasPlainMessage(errorSpy)).toBe(true)
    }
  )

  it('refuses blank First Floor on Save and never saves 0', async () => {
    const errorSpy = vi.spyOn(notify, 'error')
    await renderSettingsCard()
    const firstFloor = screen.getByLabelText('First Floor') as HTMLInputElement
    const saveButton = screen.getByRole('button', { name: /Save Settings/ }) as HTMLButtonElement

    fireEvent.change(firstFloor, { target: { value: '' } })
    expect(firstFloor.value).not.toBe('0')
    if (!saveButton.disabled) fireEvent.click(saveButton)

    expect(saveProjectSettings).not.toHaveBeenCalled()
    expect(hasPlainMessage(errorSpy)).toBe(true)
  })

  it('refuses -1 in First Floor on Save and never saves 1', async () => {
    const errorSpy = vi.spyOn(notify, 'error')
    await renderSettingsCard()
    const firstFloor = screen.getByLabelText('First Floor') as HTMLInputElement
    const saveButton = screen.getByRole('button', { name: /Save Settings/ }) as HTMLButtonElement

    fireEvent.change(firstFloor, { target: { value: '-1' } })
    expect(firstFloor.value).not.toBe('1')
    if (!saveButton.disabled) fireEvent.click(saveButton)

    expect(saveProjectSettings).not.toHaveBeenCalled()
    expect(hasPlainMessage(errorSpy)).toBe(true)
  })
})
