import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { fetchProjectSettings, importBookings, undoImport } from '@/lib/api'
import { ImportPage } from '@/pages/ImportPage'

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  const core = await import('@mortar/core')
  const held = [{ project: core.DEFAULT_PROJECT_SETTINGS.projectName, unit: 'D-05-01' }]
  return {
    fetchSnapshot: vi.fn(async () => snapshot),
    fetchProjectSettings: vi.fn(async () => ({ settings: core.DEFAULT_PROJECT_SETTINGS })),
    fetchInventory: vi.fn(async () => ({ held })),
    importBookings: vi.fn(async ({ bookings }: { bookings: object[] }) => ({
      importId: 'IMP-1',
      bookings: bookings.map((b, i) => ({ ...b, id: `BK-${String(141 + i).padStart(4, '0')}` }))
    })),
    undoImport: vi.fn(async () => ({ removed: ['BK-0141'] }))
  }
})

// jsdom's Blob has no `text()`; every browser the desks run does.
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

const SHEET = [
  'Unit No,Purchaser Name,IC Number,Phone,SPA Price (RM),Booking Date,Gross Monthly Income (RM),Project',
  'D-05-01,Siti Hajar Binti Omar,920311-00-0001,+60 00-000 0101,"548,000",1/9/2026,"7,200",',
  'A-12-03,Lee Wen Jie,880726-00-0002,+60 00-000 0102,"612,800",8/9/2026,"9,800",Aster Heights',
  'D-14-02,Arjun Pillai,950102-00-0003,+60 00-000 0103,"575,500",15/9/2026,,'
].join('\n')

function renderImport(path = '/import') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PersonaProvider>
        <SnapshotProvider>
          <ImportPage />
        </SnapshotProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

function drop(content: string, name = 'september.csv') {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [new File([content], name, { type: 'text/csv' })] } })
}

function openUploadTab() {
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Upload A Sheet' }), { button: 0 })
  fireEvent.click(screen.getByRole('tab', { name: 'Upload A Sheet' }))
}

describe('ImportPage', () => {
  // Reading a dropped sheet is async; under a full parallel run it can outlast
  // the default 1 s wait, which made this file flaky.
  beforeAll(() => {
    configure({ asyncUtilTimeout: 5000 })
  })

  beforeEach(() => {
    window.localStorage.clear()
    window.localStorage.setItem('mortar.profile', 'manager')
    vi.mocked(importBookings).mockClear()
    vi.mocked(undoImport).mockClear()
  })

  it('reviews every row: ready, held by an open booking, or missing a value', async () => {
    renderImport()
    await screen.findByRole('heading', { name: 'Add Bookings' })
    openUploadTab()
    expect(document.querySelector('[data-tour="import-header"]')).toBeTruthy()
    expect(screen.queryByText('Upload A Spreadsheet, Or Demo Entry One By One.')).toBeNull()
    const hero = within(screen.getByRole('region', { name: 'Add Bookings' }))
    expect(hero.getByText('Bring existing bookings in from a sheet, or type them in.')).toBeTruthy()
    expect(hero.queryByRole('button')).toBeNull()
    const zone = screen.getByRole('region', { name: 'Drop The Booking Sheet' })
    const dataTransfer = { files: [new File([SHEET], 'september.csv', { type: 'text/csv' })] }
    fireEvent.dragOver(zone, { dataTransfer })
    expect(screen.getByRole('heading', { name: 'Release To Add The File' })).toBeTruthy()
    fireEvent.drop(zone, { dataTransfer })

    expect(await screen.findByText('3 Rows Read')).toBeTruthy()
    expect(screen.getByText('2 To Review')).toBeTruthy()
    expect(screen.getByText('1 Ready')).toBeTruthy()
    expect(screen.getByText('Unit Already Held By another booking')).toBeTruthy()
    expect(screen.queryByText(/BK-9001/)).toBeNull()
    expect(screen.getByText('Gross Monthly Income Missing')).toBeTruthy()
    expect(screen.getByText('D-05-01')).toBeTruthy()
    expect(screen.getByText('A-12-03')).toBeTruthy()
  })

  it('imports only the ready rows and confirms what landed', async () => {
    renderImport()
    await screen.findByRole('heading', { name: 'Add Bookings' })
    openUploadTab()
    drop(SHEET)

    fireEvent.click(await screen.findByRole('button', { name: 'Import 1 Booking' }))

    await waitFor(() => expect(importBookings).toHaveBeenCalledTimes(1))
    const input = vi.mocked(importBookings).mock.calls[0][0]
    expect(input.source).toBe('september.csv')
    expect(input.bookings).toHaveLength(1)
    expect(input.bookings[0]).toMatchObject({ unit: 'A-12-03', priceRm: 612800, bookingDate: '2026-09-08' })
    expect(await screen.findByText('1 Booking Imported')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'BK-0141' }).getAttribute('href')).toBe('/bookings/BK-0141')
  })

  it('undoes the import from its confirmation, after asking', async () => {
    renderImport()
    await screen.findByRole('heading', { name: 'Add Bookings' })
    openUploadTab()
    drop(SHEET)
    fireEvent.click(await screen.findByRole('button', { name: 'Import 1 Booking' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo This Import' }))

    expect(screen.getByText('Undo This Import?')).toBeTruthy()
    expect(undoImport).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Remove 1 Booking' }))

    await waitFor(() => expect(undoImport).toHaveBeenCalledWith('IMP-1', expect.any(String)))
    await waitFor(() => expect(screen.queryByText('1 Booking Imported')).toBeNull())
  })

  it('shows concise sheet requirements without the public demo warning', async () => {
    renderImport()
    openUploadTab()
    expect(await screen.findByRole('heading', { name: 'What The Sheet Needs' })).toBeTruthy()
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Unit',
      'Buyer Name',
      'IC Number',
      'Phone',
      'Price',
      'Booking Date',
      'Gross Monthly Income'
    ])
    const optionalColumns = screen.getByText(/Optional:/)
    expect(optionalColumns.textContent).toContain('Financing')
    expect(optionalColumns.textContent).toContain('Bank Applied')
    expect(optionalColumns.textContent).toContain('Pre-Approval')
    expect(screen.getByText('You review every row before anything is added.')).toBeTruthy()
    for (const [name, href] of [
      ['Download The Excel Template', '/booking-sheet-template.xlsx'],
      ['Or The CSV Version', '/booking-sheet-template.csv']
    ]) {
      const link = screen.getByRole('link', { name })
      expect(link.getAttribute('href')).toBe(href)
      expect(link.hasAttribute('download')).toBe(true)
    }
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
    const picker = vi.spyOn(input, 'click')
    fireEvent.click(screen.getByRole('button', { name: 'Choose A File' }))
    expect(picker).toHaveBeenCalledOnce()
    picker.mockRestore()
    expect(screen.queryByText(/This Demo Is Public/)).toBeNull()
    expect(screen.queryByText(/Import Made-Up Buyers Only/)).toBeNull()
  })

  it('opens on the sheet upload with a Demo Entry tab', async () => {
    renderImport()
    await screen.findByRole('heading', { name: 'Add Bookings' })
    expect(screen.getByRole('tab', { name: 'Upload A Sheet' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: 'Demo Entry' }).getAttribute('aria-selected')).toBe('false')
    expect(screen.queryByRole('tab', { name: 'Type Them In' })).toBeNull()
    expect(await screen.findByRole('heading', { name: 'What The Sheet Needs' })).toBeTruthy()
  })

  it('shows the type form and booking settings after the inventory loads', async () => {
    renderImport()
    await screen.findByRole('heading', { name: 'Add Bookings' })
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Demo Entry' }), { button: 0 })
    fireEvent.click(screen.getByRole('tab', { name: 'Demo Entry' }))
    expect(await screen.findByText(/Enter Buyer Names And Choose Available Units/)).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Booking Settings' })).toBeTruthy()
  }, 10_000)

  it('opens New Booking on the typing tab and can switch back to upload', async () => {
    renderImport('/import?tab=type')
    expect(screen.getByRole('tab', { name: 'Demo Entry' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('button', { name: 'Choose A File' })).toBeNull()
    expect(await screen.findByText(/Enter Buyer Names And Choose Available Units/)).toBeTruthy()
    openUploadTab()
    expect(screen.getByRole('tab', { name: 'Upload A Sheet' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('button', { name: 'Choose A File' })).toBeTruthy()
  })

  it('shows the saved project and law firm with an Edit link for the Manager', async () => {
    const { DEFAULT_PROJECT_SETTINGS } = await import('@mortar/core')
    vi.mocked(fetchProjectSettings).mockResolvedValueOnce({
      settings: { ...DEFAULT_PROJECT_SETTINGS, projectName: 'Test Heights', defaultLawFirm: 'Example Law Firm' }
    })
    renderImport()
    expect(await screen.findByText('Test Heights')).toBeTruthy()
    expect(screen.getByText('Example Law Firm')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe('/settings')
  })

  it('names the required columns a sheet is missing', async () => {
    renderImport()
    await screen.findByRole('heading', { name: 'Add Bookings' })
    openUploadTab()
    drop('Unit,Buyer,Price\nD-1,X,600000')

    expect(await screen.findByText('Columns Not Found')).toBeTruthy()
    expect(screen.getByText(/The Sheet Needs IC Number, Phone, Booking Date, Gross Monthly Income/)).toBeTruthy()
  })

  it('refuses a file that is not XLSX or CSV', async () => {
    renderImport()
    await screen.findByRole('heading', { name: 'Add Bookings' })
    openUploadTab()
    drop('x', 'bookings.pdf')

    expect(await screen.findByText(/Only XLSX Or CSV Files Can Be Read/)).toBeTruthy()
  })
})
