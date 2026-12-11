/** AC-A32: the Blocks field edits like plain text, and a save tells the page (`onSaved`). */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_PROJECT_SETTINGS } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { ProjectSettingsCard } from '@/components/settings/ProjectSettingsCard'
import { useProjectSettings } from '@/lib/projectSettings'
import { saveProjectSettings } from '@/lib/api'

vi.mock('@/lib/api', () => ({
  fetchProjectSettings: vi.fn(async () => ({ settings: DEFAULT_PROJECT_SETTINGS })),
  saveProjectSettings: vi.fn(async (settings) => ({ settings }))
}))
vi.mock('@/components/ui/toastConfig', () => ({ notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

function ProjectSettings({ onSaved }: { onSaved?: () => void }) {
  return <ProjectSettingsCard projectSettings={useProjectSettings()} onSaved={onSaved} />
}

async function renderCard(onSaved?: () => void) {
  render(
    <PersonaProvider initialPersona="manager">
      <ProjectSettings onSaved={onSaved} />
    </PersonaProvider>
  )
  await waitFor(() => expect(screen.queryByText('Loading Project Settings…')).toBeNull())
  return screen.getByLabelText('Blocks') as HTMLInputElement
}
const typeBlocks = (field: HTMLInputElement, value: string) => fireEvent.change(field, { target: { value } })
const save = () => fireEvent.click(screen.getByRole('button', { name: /Save Settings/ }))

describe('ProjectSettingsCard Blocks field', () => {
  beforeEach(() => vi.clearAllMocks())

  it('keeps what was typed, so Backspace on a trailing comma and space works', async () => {
    const field = await renderCard()
    typeBlocks(field, 'A, B, ')
    expect(field.value).toBe('A, B, ')
    // Backspace removes the space: the old field rebuilt it from ['A', 'B', ''] and trapped the cursor.
    typeBlocks(field, 'A, B,')
    expect(field.value).toBe('A, B,')
    typeBlocks(field, 'A, B')
    expect(field.value).toBe('A, B')
    typeBlocks(field, 'A,')
    expect(field.value).toBe('A,')
  })

  it('still updates the inventory preview while typing', async () => {
    const field = await renderCard()
    typeBlocks(field, 'B, C,')
    expect(screen.getByText(/B-03-01 to C-28-12 \(624 units\)/)).toBeTruthy()
  })

  it('tidies the list on blur: trims, drops empties and repeats', async () => {
    const field = await renderCard()
    typeBlocks(field, 'A,  B, A,')
    fireEvent.blur(field)
    expect(field.value).toBe('A, B')
  })

  it('saves a clean, de-duplicated block list even without leaving the field', async () => {
    const field = await renderCard()
    typeBlocks(field, 'A, A, B, ')
    save()
    await waitFor(() => expect(saveProjectSettings).toHaveBeenCalledOnce())
    const sent = vi.mocked(saveProjectSettings).mock.calls[0]![0]
    expect(sent.blocks).toEqual(['A', 'B'])
    expect(sent.blockPrefix).toBe('A')
  })

  it('calls onSaved once after a successful save, and not before', async () => {
    const onSaved = vi.fn()
    const field = await renderCard(onSaved)
    typeBlocks(field, 'A, B')
    expect(onSaved).not.toHaveBeenCalled()
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  })

  it('does not call onSaved when the save fails', async () => {
    vi.mocked(saveProjectSettings).mockRejectedValueOnce(new Error('Server said no'))
    const onSaved = vi.fn()
    const field = await renderCard(onSaved)
    typeBlocks(field, 'A, B')
    save()
    await waitFor(() => expect(saveProjectSettings).toHaveBeenCalledOnce())
    await waitFor(() =>
      expect((screen.getByRole('button', { name: /Save Settings/ }) as HTMLButtonElement).disabled).toBe(false)
    )
    expect(onSaved).not.toHaveBeenCalled()
  })
})
