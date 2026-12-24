import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { snapshot } from './mockSnapshot'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  fetchHealth: vi.fn(),
  addDemoData: vi.fn(),
  deleteDemoData: vi.fn(),
  uploadLayoutPlan: vi.fn()
}))

const SNAP: Snapshot = snapshot()

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: mocks.refresh }),
  useCases: () => []
}))

vi.mock('@/lib/api', () => ({
  fetchHealth: mocks.fetchHealth,
  addDemoData: mocks.addDemoData,
  deleteDemoData: mocks.deleteDemoData,
  fetchProjectSettings: vi.fn(async () => {
    const { DEFAULT_PROJECT_SETTINGS } = await import('@mortar/core')
    return { settings: DEFAULT_PROJECT_SETTINGS }
  }),
  saveProjectSettings: vi.fn(async (settings: unknown) => ({ settings })),
  fetchLayouts: vi.fn(async () => ({
    plans: [{ name: '2 Bed', filename: '2-bed.dxf', uploadedAt: '2026-09-18', rooms: 5 }],
    rules: [{ block: 'A', from: '01', to: '02', layout: '3 Bed' }],
    siteUnits: 0
  })),
  fetchRenovationPackages: vi.fn(async () => []),
  saveRenovationPackages: vi.fn(),
  saveLayoutRules: vi.fn(),
  uploadLayoutPlan: mocks.uploadLayoutPlan,
  uploadSitePlan: vi.fn()
}))

vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}))

import { SettingsPage } from '@/pages/SettingsPage'

function renderPage(reactStrictMode = false) {
  return render(
    <MemoryRouter>
      <PersonaProvider>
        <SettingsPage />
      </PersonaProvider>
    </MemoryRouter>,
    { reactStrictMode }
  )
}

describe('SettingsPage', () => {
  beforeAll(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.addDemoData.mockResolvedValue({})
    mocks.deleteDemoData.mockResolvedValue({})
    window.localStorage.clear()
    window.localStorage.setItem('mortar.profile', 'manager')
    mocks.fetchHealth.mockResolvedValue({ ok: true, db: true, jev: true, assistant: true, jevAnswers: 87 })
    mocks.addDemoData.mockResolvedValue(undefined)
    mocks.deleteDemoData.mockResolvedValue(undefined)
    SNAP.meta.seed = 20260918
  })

  it('shows the demo-data identity, record counts and Jev status', async () => {
    renderPage(true)
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy()
    const hero = screen.getByRole('region', { name: 'Settings' })
    expect(within(hero).getByText('Aster Heights')).toBeTruthy()
    expect(within(hero).getByText('18 Sep 2026')).toBeTruthy()
    const demo = screen.getByRole('region', { name: 'Demo Data' })
    expect(within(demo).getByRole('heading', { level: 2, name: 'Demo Data' })).toBeTruthy()
    expect(within(demo).getByText('20260918')).toBeTruthy()
    expect(within(demo).getByText('18 Sep 2026')).toBeTruthy()
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Project Layout',
      'Connections',
      'Demo Data',
      'Renovation Packages',
      'System Status'
    ])
    expect(screen.getByText('Bookings')).toBeTruthy()
    expect(screen.getByText('Mortar AI Answers')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Add Demo Data' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Delete Demo Data' }) as HTMLButtonElement).disabled).toBe(false)
    expect(within(demo).queryByText('Only a manager can add or delete it.')).toBeNull()
    await waitFor(() => expect(mocks.fetchHealth).toHaveBeenCalledOnce())
  })

  it('keeps shared demo-data controls manager-only', () => {
    window.localStorage.setItem('mortar.profile', 'sales-nurul-aina')
    renderPage()
    expect(screen.queryByRole('button', { name: 'Add Demo Data' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete Demo Data' })).toBeNull()
    expect(screen.getByText('Only a manager can add or delete it.')).toBeTruthy()
  })

  it('labels the demo version and reference date in the demo data card', () => {
    renderPage()
    expect(screen.queryByText('Simulated Data')).toBeNull()
    expect(screen.getByText('Demo Version')).toBeTruthy()
    expect(screen.queryByText(/seed/i)).toBeNull()
    expect(screen.getByText('Reference Date')).toBeTruthy()
  })

  it('reports the stored jev_answers count from health, not the snapshot views', async () => {
    renderPage()
    // The snapshot carries zero extractions/signals/nextActions; the stored
    // count of 87 must come from /api/health, and the row is unavailable until then.
    const row = (await screen.findByText('Mortar AI Answers')).closest('div')!
    await waitFor(() => expect(within(row).getByText('87')).toBeTruthy())
  })

  it('words the Jev line as a configured key, not a live connection', async () => {
    renderPage()
    const note = await screen.findByText('Whether message readings are configured.')
    const row = note.closest('div')!.parentElement!
    expect(within(row).getByText('Configured')).toBeTruthy()
    expect(within(row).queryByText('Connected')).toBeNull()
  })

  it('says whether Ask MortarAI has a Gemini key, in the Jev row’s own words', async () => {
    renderPage()
    const note = await screen.findByText('Whether assistant answers are configured.')
    const row = note.closest('div')!.parentElement!
    expect(within(row).getByText('Ask Mortar AI')).toBeTruthy()
    // The panel falls back to its own answers without a key, so the row says
    // so rather than reporting a failure.
    expect(within(row).getByText('Configured')).toBeTruthy()
    expect(within(row).queryByText('Connected')).toBeNull()
  })

  it('reports a missing Gemini key as Missing, beside a working Jev', async () => {
    mocks.fetchHealth.mockResolvedValue({ ok: true, db: true, jev: true, assistant: false, jevAnswers: 87 })
    renderPage()

    const jevRow = (await screen.findByText('Whether message readings are configured.')).closest('div')!.parentElement!
    const askRow = (await screen.findByText('Whether assistant answers are configured.')).closest('div')!.parentElement!
    expect(within(jevRow).getByText('Configured')).toBeTruthy()
    expect(within(askRow).getByText('Missing')).toBeTruthy()
  })

  it('names the AI provider and model on the Ask Mortar AI row', async () => {
    mocks.fetchHealth.mockResolvedValue({
      ok: true,
      db: true,
      jev: true,
      assistant: true,
      aiProvider: { name: 'openai-compatible', model: 'qwen-local' },
      jevAnswers: 87
    })
    renderPage()

    const askRow = screen.getByText('Ask Mortar AI').closest('li')!
    expect(within(askRow).getByText('Ask Mortar AI')).toBeTruthy()
    expect(await within(askRow).findByText('Configured')).toBeTruthy()
    expect(await within(askRow).findByText('OpenAI-compatible endpoint, model qwen-local.')).toBeTruthy()
  })

  it('shows the project and DXF details together for a non-manager', async () => {
    window.localStorage.setItem('mortar.profile', 'sales-nurul-aina')
    renderPage()
    const layout = within(screen.getByRole('region', { name: 'Project Layout' }))
    expect(layout.getByText('Saved By The Manager')).toBeTruthy()
    expect(layout.getByText('Only a manager can change these settings. You can read them here.')).toBeTruthy()
    expect(layout.getByLabelText('Project Name').matches(':disabled')).toBe(true)
    expect(layout.getByText('A-03-01 to C-28-12 (936 units)')).toBeTruthy()
    const ready = (await layout.findByText('Layout 2 Bed')).closest('li')!
    expect(within(ready).getByText('5 rooms')).toBeTruthy()
    expect(within(ready).getByText('DXF Ready')).toBeTruthy()
    const missing = layout.getByText('Layout 3 Bed').closest('li')!
    expect(within(missing).getByText('No Plan')).toBeTruthy()
    expect(layout.queryByRole('button', { name: /upload|replace|save settings/i })).toBeNull()
  })

  it('uploads a DXF for the layout selected by a manager', async () => {
    renderPage()
    const layout = within(screen.getByRole('region', { name: 'Project Layout' }))
    const upload = await layout.findByRole('button', { name: 'Upload DXF for layout 3 Bed' })
    const input = layout.getByLabelText('Choose a DXF file')
    const chooseFile = vi.spyOn(input, 'click')
    fireEvent.click(upload)
    expect(chooseFile).toHaveBeenCalledOnce()
    const file = new File(['example plan'], '3-bed.dxf')
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(mocks.uploadLayoutPlan).toHaveBeenCalledWith('3 Bed', file))
    await waitFor(() => expect(upload.matches(':disabled')).toBe(false))
  })

  it('starts without demo data and adds it once', async () => {
    SNAP.meta.seed = 0
    mocks.fetchHealth.mockImplementation(async () => ({
      ok: true,
      db: true,
      jev: true,
      assistant: true,
      jevAnswers: 87
    }))
    mocks.addDemoData.mockImplementation(async () => {
      SNAP.meta.seed = 20260918
      return {}
    })
    renderPage()
    const add = screen.getByRole('button', { name: 'Add Demo Data' })
    expect((add as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByRole('button', { name: 'Delete Demo Data' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(add)
    await waitFor(() => expect(mocks.addDemoData).toHaveBeenCalledTimes(1))
    await waitFor(() => expect((add as HTMLButtonElement).disabled).toBe(true))
    expect((screen.getByRole('button', { name: 'Delete Demo Data' }) as HTMLButtonElement).disabled).toBe(false)
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('deletes demo data behind confirmation, then refreshes', async () => {
    mocks.fetchHealth.mockImplementation(async () => ({
      ok: true,
      db: true,
      jev: true,
      assistant: true,
      jevAnswers: 87
    }))
    mocks.deleteDemoData.mockImplementation(async () => {
      SNAP.meta.seed = 0
      return {}
    })
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Demo Data' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).toContain('Delete Demo Data?')
    expect(dialog.textContent).toContain('Bookings you created yourself are kept')
    expect(dialog.textContent).toContain('every saved Mortar AI thread')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Demo Data' }))
    await waitFor(() => expect(mocks.deleteDemoData).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Add Demo Data' }) as HTMLButtonElement).disabled).toBe(false)
    )
    expect((screen.getByRole('button', { name: 'Delete Demo Data' }) as HTMLButtonElement).disabled).toBe(true)
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
  })

  it('removes the bookings people added only when the box is ticked, and starts unticked each time', async () => {
    SNAP.meta.seed = 20260918
    mocks.deleteDemoData.mockRejectedValue(new Error('Stopped.'))
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Demo Data' }))
    let dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Demo Data' }))
    await waitFor(() => expect(mocks.deleteDemoData).toHaveBeenLastCalledWith(false))

    const box = () => within(dialog).getByRole('checkbox', { name: 'Also Remove Bookings People Added' })
    await waitFor(() => expect((box() as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(box())
    expect(dialog.textContent).toContain('This cannot be undone')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Demo Data' }))
    await waitFor(() => expect(mocks.deleteDemoData).toHaveBeenLastCalledWith(true))

    await waitFor(() => expect((box() as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Delete Demo Data' }))
    dialog = await screen.findByRole('dialog')
    expect(box().getAttribute('aria-checked')).toBe('false')
  })

  it('reports the API client’s message when a demo action fails', async () => {
    const { notify } = await import('@/components/ui/toastConfig')
    mocks.deleteDemoData.mockRejectedValue(new Error('Demo Reset Is Switched Off.'))
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Demo Data' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Demo Data' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('Demo Reset Is Switched Off.'))
  })
})
