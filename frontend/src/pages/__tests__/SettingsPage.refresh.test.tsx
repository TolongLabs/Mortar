/** AC-A32: saving Project Settings refreshes the shared snapshot, so the Sales Chart is not stale. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PersonaProvider } from '@/lib/persona'
import { snapshot } from './mockSnapshot'

const mocks = vi.hoisted(() => ({ refresh: vi.fn(async () => {}), saveProjectSettings: vi.fn() }))
const SNAP = snapshot()

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: mocks.refresh }),
  useCases: () => []
}))
vi.mock('@/lib/api', () => ({
  fetchHealth: vi.fn(async () => ({ ok: true, db: true, jev: true, assistant: true, jevAnswers: 87 })),
  addDemoData: vi.fn(),
  deleteDemoData: vi.fn(),
  fetchProjectSettings: vi.fn(async () => {
    const { DEFAULT_PROJECT_SETTINGS } = await import('@mortar/core')
    return { settings: DEFAULT_PROJECT_SETTINGS }
  }),
  saveProjectSettings: mocks.saveProjectSettings,
  fetchLayouts: vi.fn(async () => ({ plans: [], rules: [], siteUnits: 0 })),
  fetchRenovationPackages: vi.fn(async () => [])
}))
vi.mock('@/components/ui/toastConfig', () => ({ notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

import { SettingsPage } from '@/pages/SettingsPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <PersonaProvider>
        <SettingsPage />
      </PersonaProvider>
    </MemoryRouter>
  )
}

describe('SettingsPage project settings save', () => {
  beforeAll(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
  })
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.saveProjectSettings.mockImplementation(async (settings: unknown) => ({ settings }))
    window.localStorage.clear()
    window.localStorage.setItem('mortar.profile', 'manager')
  })

  it('refreshes the snapshot after a successful save', async () => {
    renderPage()
    const blocks = await screen.findByLabelText('Blocks')
    await waitFor(() => expect((blocks as HTMLInputElement).closest('fieldset')?.disabled).toBe(false))
    fireEvent.change(blocks, { target: { value: 'A, B' } })
    expect(mocks.refresh).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Save Settings/ }))
    await waitFor(() => expect(mocks.saveProjectSettings).toHaveBeenCalledOnce())
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce())
  })

  it('does not refresh when the save fails', async () => {
    mocks.saveProjectSettings.mockRejectedValue(new Error('Server said no'))
    renderPage()
    const blocks = await screen.findByLabelText('Blocks')
    await waitFor(() => expect((blocks as HTMLInputElement).closest('fieldset')?.disabled).toBe(false))
    fireEvent.change(blocks, { target: { value: 'A, B' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Settings/ }))
    await waitFor(() => expect(mocks.saveProjectSettings).toHaveBeenCalledOnce())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(mocks.refresh).not.toHaveBeenCalled()
  })
})
