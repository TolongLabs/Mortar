/** AC-A35: Upload A Sheet shows the new warnings and To Fix rows before anything is imported. */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { ImportPage } from '@/pages/ImportPage'

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  const core = await import('@mortar/core')
  return {
    fetchSnapshot: vi.fn(async () => snapshot),
    fetchProjectSettings: vi.fn(async () => ({ settings: core.DEFAULT_PROJECT_SETTINGS })),
    fetchInventory: vi.fn(async () => ({ held: [] })),
    importBookings: vi.fn(),
    undoImport: vi.fn()
  }
})

if (!('text' in Blob.prototype)) {
  Object.defineProperty(Blob.prototype, 'text', {
    value(this: Blob) {
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = () => reject(reader.error)
        reader.readAsText(this)
      })
    }
  })
}

const HEADER =
  'Unit No,Purchaser Name,IC Number,Phone,SPA Price (RM),Booking Date,Gross Monthly Income (RM),Sales Agent'
const SHEET = [
  HEADER,
  'D-05-01,Siti Hajar Binti Omar,920311-00-0001,+60 00-000 0101,"548,000",1/9/2026,"7,200",Farah Izzati',
  'D-09-04,Lim Jia Hui,880726-00-0002,+60 00-000 0102,"612,800",8/9/2026,"9,800",Jason Lee Agency'
].join('\n')

function renderImport() {
  return render(
    <MemoryRouter initialEntries={['/import']}>
      <PersonaProvider>
        <SnapshotProvider>
          <ImportPage />
        </SnapshotProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}
function drop(content: string) {
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Upload A Sheet' }), { button: 0 })
  fireEvent.click(screen.getByRole('tab', { name: 'Upload A Sheet' }))
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [new File([content], 'september.csv', { type: 'text/csv' })] } })
}

vi.setConfig({ testTimeout: 40_000 })

describe('ImportPage sheet warnings', () => {
  beforeAll(() => {
    configure({ asyncUtilTimeout: 8000 })
  })
  beforeEach(() => window.localStorage.clear())

  it('tells Sales Admin Nurul Aina a row is assigned to her, and that a unit is off the layout', async () => {
    window.localStorage.setItem('mortar.profile', 'sales-nurul-aina')
    renderImport()
    await screen.findByRole('heading', { name: 'Add Bookings' })
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull()
    drop(SHEET.split('\n').slice(0, 2).join('\n'))
    expect(await screen.findByText(/Rows? Read/)).toBeTruthy()
    expect(await screen.findByText(/Assigned To Nurul Aina On Import/)).toBeTruthy()
    expect(screen.getByText(/Outside Project Layout, Will Not Show On Sales Chart/)).toBeTruthy()
  })

  it('marks a Manager row To Fix when the sales agent is not on the team, before submission', async () => {
    window.localStorage.setItem('mortar.profile', 'manager')
    renderImport()
    await screen.findByRole('heading', { name: 'Add Bookings' })
    drop(SHEET)
    // The unrecognised row is not Ready, so it cannot make the server refuse the batch.
    expect(await screen.findByText('1 To Review')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Import 1 Booking' })).toBeTruthy()
    // It names who the agent could have been.
    expect(screen.getAllByText(/Farah Izzati/).length).toBeGreaterThan(0)
  })
})
