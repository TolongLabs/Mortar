import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import {
  DEFAULT_SEED,
  PLAYBOOKS,
  REFERENCE_DATE,
  ballInCourt,
  currentCaseAssignee,
  generate,
  profileForPersona,
  summarizeCases,
  type CaseEvent,
  type Booking,
  type Snapshot
} from '@mortar/core'
import { PersonaProvider, type Persona } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { deleteBooking, fetchSnapshot, importBookings, postTask } from '@/lib/api'
import type { ClosedExportRow } from '@/components/bookings/closedExport'
import { BookingsPage } from '@/pages/BookingsPage'
import { BALL_HOLDER_LABELS } from '@/components/case/ball'
import { STAGE_LABELS } from '@/components/case/StagePill'
import { formatDays } from '@/components/case/format'

const exportMocks = vi.hoisted(() => ({
  download: vi.fn<(rows: readonly ClosedExportRow[], date: string) => Promise<void>>(async () => {})
}))

// Radix Select scrolls the highlighted item into view on open; jsdom has no layout engine.
Element.prototype.scrollIntoView = vi.fn()

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  return {
    fetchTellContext: vi.fn(async () => ({ offers: {}, bankers: {} })),
    fetchSnapshot: vi.fn(async () => snapshot),
    fetchSignals: vi.fn(async () => fixture.SIGNALS_9001),
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    reviewEvent: vi.fn(async () => ({})),
    extractMessage: vi.fn(async () => ({})),
    postMessage: vi.fn(async () => ({})),
    postTask: vi.fn(async () => ({})),
    deleteBooking: vi.fn(async () => ({})),
    updateTask: vi.fn(async () => ({})),
    importBookings: vi.fn(async () => ({ importId: 'IMP-TEST', bookings: [] }))
  }
})

vi.mock('@/components/bookings/closedExport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/bookings/closedExport')>()
  return { ...actual, downloadClosedExport: exportMocks.download }
})

/**
 * A bigger, story-free snapshot: enough generated bookings that Active alone
 * spans two pages (15 per page), so the view-switch-resets-to-page-one
 * behaviour (issue #23) can be exercised without touching the smaller,
 * shared `buildSnapshot()` fixture other bookings tests rely on.
 */
function buildLargeSnapshot(): Snapshot {
  const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 45 })
  return {
    bookings: generated.bookings,
    applications: generated.applications,
    events: generated.events,
    messages: [],
    playbooks: PLAYBOOKS,
    tasks: [],
    extractions: [],
    signals: [],
    nextActions: [],
    meta: { seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, resetAt: null }
  }
}

/**
 * `buildLargeSnapshot()` plus one booking booked 8 days ago and disbursed
 * immediately after: young enough to be "Live" by age, but disbursed is a
 * Closed-tab stage. A regression fixture for issue L13, where `RESOLVED_STAGES`
 * used to omit `disbursed` and so double-counted a booking like this as both.
 */
function buildFreshDisbursedSnapshot(): Snapshot {
  const base = buildLargeSnapshot()
  const freshBooking: Booking = { ...base.bookings[0], id: 'BK-FRESH', unit: 'Z-99-09', bookingDate: '2026-09-10' }
  const freshEvent = (kind: CaseEvent['kind'], occurredAt: string): CaseEvent => ({
    id: `EV-FRESH-${kind}`,
    bookingId: freshBooking.id,
    applicationId: null,
    track: 'loan',
    kind,
    occurredAt,
    recordedAt: occurredAt,
    reportedBy: 'Staff',
    verifiedBy: null,
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null
  })
  return {
    ...base,
    bookings: [...base.bookings, freshBooking],
    events: [
      ...base.events,
      freshEvent('booked', '2026-09-10T09:00:00+08:00'),
      // A disbursement only counts once the SPA is signed (issue H2).
      freshEvent('spa_signed', '2026-09-11T09:00:00+08:00'),
      freshEvent('disbursed', '2026-09-12T09:00:00+08:00')
    ]
  }
}

function LocationEcho() {
  return <div data-testid="location">{useLocation().pathname}</div>
}

function renderBookings(initialPersona: Persona = 'loan-admin') {
  return render(
    <MemoryRouter initialEntries={['/bookings']}>
      <PersonaProvider initialPersona={initialPersona}>
        <SnapshotProvider>
          <Routes>
            <Route path="/bookings" element={<BookingsPage />} />
            <Route path="/bookings/:id" element={<LocationEcho />} />
          </Routes>
        </SnapshotProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

function ensureFiltersOpen(name: string | RegExp = /^Stage(?::|$)/) {
  const trigger = screen.getByRole('button', { name })
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger)
}

describe('BookingsPage', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  it('renders the hero, filter chips, collapsed holder strip and booking rows', async () => {
    renderBookings()

    expect(await screen.findByRole('heading', { name: 'Bookings' })).toBeTruthy()
    expect(document.querySelector('[data-tour="booking-holder"]')).toBeTruthy()
    expect(document.querySelector('[data-tour="booking-filters"]')).toBeTruthy()
    expect(screen.queryByText('Live Bookings')).toBeNull()
    expect(screen.getByText('stalled')).toBeTruthy()
    expect(screen.getAllByText('no update 10+ days')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'All Bookings' })).toBeTruthy()
    const chips = document.querySelector<HTMLElement>('[data-tour="booking-filters"]')!
    expect(
      within(chips)
        .getAllByRole('button')
        .map((chip) => chip.textContent)
    ).toEqual(['Stage', 'Risk', 'Waiting On: Bank'])
    expect(within(chips).getByRole('button', { name: 'Waiting On: Bank', pressed: true })).toBeTruthy()
    // Collapsed strip keeps counts visible and exposes its caption only as tooltip.
    expect(screen.getByText('Who Holds Each Booking')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Who Holds Each Booking/i }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByLabelText('Signed: 1')).toBeTruthy()

    expect(screen.getByText('BK-9001')).toBeTruthy()
    expect(screen.getByText('A-12-03')).toBeTruthy()
    expect(screen.getByText('Raymond Tan Wei Hong')).toBeTruthy()

    // 28 bookings in fixture: 20 Active / 8 Closed
    ensureFiltersOpen()
    expect(screen.getByRole('checkbox', { name: 'Active (20)' })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'Closed (8)' })).toBeTruthy()
    ensureFiltersOpen()

    // Under Loan Admin preset (Bank), 11 of 20 bookings match
    expect(screen.getByText('11 Of 20 Bookings')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'New Booking' })).toBeNull()
  })

  it('narrows Active to the bookings waiting on the person a Team row names, then clears', async () => {
    const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
    const snapshot = fixture.buildSnapshot()
    const cases = summarizeCases(snapshot, snapshot.meta.referenceDate)
    const held = snapshot.bookings.filter((b) => {
      const summary = cases.find((c) => c.bookingId === b.id)
      return summary && currentCaseAssignee(b, summary)?.id === 'loan-tan-mei-ling'
    })
    render(
      <MemoryRouter initialEntries={['/bookings?waitingOn=loan-tan-mei-ling']}>
        <PersonaProvider initialPersona="manager">
          <SnapshotProvider>
            <Routes>
              <Route path="/bookings" element={<BookingsPage />} />
            </Routes>
          </SnapshotProvider>
        </PersonaProvider>
      </MemoryRouter>
    )

    const clear = await screen.findByRole('button', { name: 'Clear' })
    expect(screen.getAllByText('Tan Mei Ling').length).toBeGreaterThan(0)
    expect(held.length).toBeGreaterThan(0)
    expect(screen.getByText(`${held.length} Of 20 Bookings`)).toBeTruthy()

    fireEvent.click(clear)
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
  })

  it('searches by unit, buyer, booking ID and bank', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    expect(screen.queryByRole('link', { name: 'New Booking' })).toBeNull()
    const search = screen.getByRole('textbox', { name: 'Search bookings' })
    expect(search.getAttribute('placeholder')).toBe('Search')
    for (const query of ['A-12-03', 'Raymond Tan', 'BK-9001']) {
      fireEvent.change(search, { target: { value: query } })
      expect(screen.getByText('BK-9001')).toBeTruthy()
      expect(screen.queryByText('BK-9007')).toBeNull()
    }
    const { buildSnapshot } = await import('@/components/bookings/__tests__/snapshotFixture')
    const bank = buildSnapshot().applications.find((application) => application.bookingId === 'BK-9001')!.bank
    fireEvent.change(search, { target: { value: bank.toLowerCase() } })
    expect(screen.getByText('BK-9001')).toBeTruthy()
    fireEvent.change(search, { target: { value: 'does not match' } })
    await waitFor(() => expect(screen.queryByText('BK-9001')).toBeNull())
  })

  it('selects a row without opening its quick view and offers bulk actions', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9001' }))
    expect(screen.getByRole('region', { name: 'Selected bookings actions' }).textContent).toContain('1 Selected')
    expect(screen.getByRole('button', { name: 'Create Tasks' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Export To Excel' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('deletes only after confirmation, leaves selection on cancel, then clears it after delete', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9001' }))
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Selected bookings actions' })).getByRole('button', { name: 'Delete' })
    )
    const dialog = await screen.findByRole('dialog', { name: 'Delete Selected Bookings?' })
    expect(deleteBooking).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(deleteBooking).not.toHaveBeenCalled()
    expect(screen.getByRole('region', { name: 'Selected bookings actions' }).textContent).toContain('1 Selected')

    fireEvent.click(
      within(screen.getByRole('region', { name: 'Selected bookings actions' })).getByRole('button', { name: 'Delete' })
    )
    const confirmation = await screen.findByRole('dialog', { name: 'Delete Selected Bookings?' })
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Delete Bookings' }))
    await waitFor(() => expect(deleteBooking).toHaveBeenCalledWith('BK-9001', profileForPersona('loan-admin').name))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected bookings actions' })).toBeNull())
  })

  it('creates tasks for selected rows only and clears the selection', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9002' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create Tasks' }))

    await waitFor(() => expect(postTask).toHaveBeenCalled())
    expect(vi.mocked(postTask).mock.calls.every(([task]) => task.bookingId === 'BK-9002')).toBe(true)
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected bookings actions' })).toBeNull())
  })

  it('exports only selected bookings', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9002' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9003' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export To Excel' }))

    await waitFor(() => expect(exportMocks.download).toHaveBeenCalledTimes(1))
    const rows = exportMocks.download.mock.calls[0][0]
    expect(rows.map((row) => row.booking)).toEqual(['BK-9002', 'BK-9003'])
  })

  it('defaults to Stalled Bookings First and keeps the other sorts as choices', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    expect(screen.getByRole('button', { name: 'Sort: Stalled Bookings First' })).toBeTruthy()
    const idsNow = () =>
      [...document.querySelectorAll('tbody tr')]
        .map((row) =>
          row.querySelector('[aria-label^="Select BK-"]')?.getAttribute('aria-label')?.replace('Select ', '')
        )
        .filter((id): id is string => !!id)
    const { buildSnapshot } = await import('@/components/bookings/__tests__/snapshotFixture')
    const snap = buildSnapshot()
    const cases = summarizeCases(snap, snap.meta.referenceDate)
    const shown = idsNow()
    expect(shown.length).toBeGreaterThan(3)
    // Stalled first, then the days since the case last moved (most first), then the booking id.
    expect(shown[0]).toBe('BK-9007')
    const stalled = (id: string) => cases.find((c) => c.bookingId === id)!.stallReasons.length > 0
    const firstLive = shown.findIndex((id) => !stalled(id))
    expect(shown.slice(0, firstLive === -1 ? shown.length : firstLive).every(stalled)).toBe(true)
    expect(shown.slice(firstLive === -1 ? shown.length : firstLive).some(stalled)).toBe(false)

    const choose = (name: string) => {
      fireEvent.keyDown(screen.getByRole('button', { name: /^Sort: / }), { key: 'Enter' })
      fireEvent.click(screen.getByRole('menuitemradio', { name }))
    }
    // The menu has no importance order and no extra "stalled" key.
    fireEvent.keyDown(screen.getByRole('button', { name: /^Sort: / }), { key: 'Enter' })
    expect(screen.queryByRole('menuitemradio', { name: 'Most Important First' })).toBeNull()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    choose('Stalled Bookings First')
    expect(screen.getByRole('button', { name: 'Sort: Stalled Bookings First' })).toBeTruthy()
    expect(document.querySelector('tbody tr')!.textContent).toContain('BK-9007')
    choose('Recent Bookings First')
    expect(screen.getByRole('button', { name: 'Sort: Recent Bookings First' })).toBeTruthy()
    const ages = idsNow().map((id) => cases.find((c) => c.bookingId === id)!.bookingAgeDays)
    expect(ages).toEqual([...ages].sort((x, y) => x - y))
    choose('Stalled Bookings First')
    expect(idsNow()).toEqual(shown)
  })

  it('keeps only unknown cases when the renamed filter is on (issue #22)', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    ensureFiltersOpen('Waiting On: Bank')
    fireEvent.click(screen.getByRole('checkbox', { name: 'No Update 10+ Days' }))

    await waitFor(() => expect(screen.queryByText('BK-9001')).toBeNull())
    expect(screen.getByText('BK-9007')).toBeTruthy()
  })

  it('shows the case on each row: unit with its id, buyer, stage, waiting on, bank and days since it moved', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    // Booking ID is shown neatly under the unit name
    expect(screen.getByText('BK-9001')).toBeTruthy()
    expect(screen.queryByText('Buyer Response')).toBeNull()
    expect(screen.queryByRole('columnheader', { name: 'What To Do Next' })).toBeNull()
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      '',
      'Unit',
      'Buyer',
      'Stage',
      'Waiting On',
      'Bank',
      'Last Moved',
      'Details'
    ])
    const { buildSnapshot } = await import('@/components/bookings/__tests__/snapshotFixture')
    const snap = buildSnapshot()
    const summary = summarizeCases(snap, snap.meta.referenceDate).find((c) => c.bookingId === 'BK-9001')!
    const booking = snap.bookings.find((b) => b.id === 'BK-9001')!
    const row = screen.getByRole('checkbox', { name: 'Select BK-9001' }).closest('tr')!
    const cells = [...row.children].map((cell) => cell.textContent)
    const holder = ballInCourt(summary).holder
    const banks = [...new Set(summary.applications.map((a) => a.bank))].join(', ') || 'None'
    expect(cells[1]).toContain(booking.unit)
    expect(cells[1]).toContain('BK-9001')
    expect(cells[2]).toBe(booking.buyer.name)
    expect(cells[3]).toBe(STAGE_LABELS[summary.stage])
    expect(cells[4]).toBe(holder ? BALL_HOLDER_LABELS[holder] : 'None')
    expect(cells[5]).toBe(banks)
    expect(cells[6]).toBe(formatDays(summary.daysSinceEvidence))
    // The old what-to-do wording is not on a Bookings row.
    expect(row.textContent).not.toMatch(/offer ends|Nothing To Do/i)
  })

  it('keeps a closed booking off the Active list until Closed is selected (issue #23)', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    // BK-0002 is cancelled in the fixture, so it is Closed from the start.
    expect(screen.queryByText('BK-0002')).toBeNull()

    ensureFiltersOpen()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Closed (8)' }))
    expect(await screen.findByText('BK-0002')).toBeTruthy()
    expect(screen.queryByText('BK-9001')).toBeNull()
  })

  it('paginates Active and Closed separately, and switching views returns to page one (issue #23)', async () => {
    vi.mocked(fetchSnapshot).mockResolvedValueOnce(buildLargeSnapshot())
    renderBookings()

    await screen.findByRole('button', { name: 'Stage' })
    ensureFiltersOpen()
    expect(await screen.findByRole('checkbox', { name: 'Active (27)' })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'Closed (18)' })).toBeTruthy()
    ensureFiltersOpen()

    // Clear the Loan Admin's preset Bank holder to show all Active bookings.
    fireEvent.click(screen.getByRole('button', { name: /Who Holds Each Booking/i }))
    fireEvent.click(screen.getByRole('button', { name: /Filter by Bank/i }))
    expect(screen.getByText('Showing 1 To 15 Of 27')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Next Page' }))
    expect(screen.getByText('Showing 16 To 27 Of 27')).toBeTruthy()

    ensureFiltersOpen()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Closed (18)' }))
    expect(screen.getByText('Showing 1 To 15 Of 18')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Export To Excel' })).toBeTruthy()

    ensureFiltersOpen()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Active (27)' }))
    expect(screen.getByText('Showing 1 To 15 Of 27')).toBeTruthy()
  })

  it('offers only the current tab’s stages, and resets Stage to All when switching tabs (issue M10)', async () => {
    vi.mocked(fetchSnapshot).mockResolvedValueOnce(buildLargeSnapshot())
    renderBookings()
    await screen.findByRole('button', { name: 'Stage' })

    // Clear the Bank holder preset to see all active stages.
    fireEvent.click(screen.getByRole('button', { name: /Who Holds Each Booking/i }))
    fireEvent.click(screen.getByRole('button', { name: /Filter by Bank/i }))
    ensureFiltersOpen()
    expect(await screen.findByText('27 Bookings')).toBeTruthy()

    // Active: Booked is a real Active-tab stage: filtering by it narrows, not empties.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Booked' }))
    expect(await screen.findByText('1 Of 27 Bookings')).toBeTruthy()

    // Switching to Closed must not carry Booked over: it would show "0 Of 18",
    // same shape as the reported bug, since no closed booking is ever Booked.
    ensureFiltersOpen()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Closed (18)' }))
    expect(await screen.findByText('18 Bookings')).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'All Stages' })).toBeTruthy()

    // And Closed's own Stage options never include an Active-only stage.
    expect(screen.queryByRole('checkbox', { name: 'Booked' })).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Disbursed' })).toBeTruthy()
  })

  it('does not count a booking disbursed within 30 days on the Active tab (issue L13)', async () => {
    const augmented = buildFreshDisbursedSnapshot()

    vi.mocked(fetchSnapshot).mockResolvedValueOnce(augmented)
    renderBookings()
    await screen.findByRole('button', { name: 'Stage' })

    ensureFiltersOpen()
    expect(screen.getByRole('checkbox', { name: 'Active (27)' })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'Closed (19)' })).toBeTruthy()
  })

  it('keeps Add Bookings on the dedicated import route', async () => {
    const { unmount: unmountLoanDesk } = renderBookings()
    await screen.findByText('BK-9001')
    expect(screen.queryByRole('link', { name: 'New Booking' })).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Add Booking' })).toBeNull()
    expect(importBookings).not.toHaveBeenCalled()
    unmountLoanDesk()
    for (const persona of ['sales-admin', 'manager'] as const) {
      const { unmount } = renderBookings(persona)
      expect(screen.getByRole('link', { name: 'New Booking' }).getAttribute('href')).toBe('/import?tab=type')
      unmount()
    }
  })

  it('expands the row in place when it is clicked, with no pop-up (Change 7)', async () => {
    renderBookings()
    fireEvent.click(await screen.findByText('BK-9001'))

    const toggle = screen.getByRole('button', { name: 'Details for Raymond Tan Wei Hong' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(screen.queryByTestId('location')).toBeNull()
  })

  it('opens the details from the toggle button, stays on the table, and links on to the full case', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    fireEvent.click(screen.getByRole('button', { name: 'Details for Raymond Tan Wei Hong' }))

    const toggle = screen.getByRole('button', { name: 'Details for Raymond Tan Wei Hong' })
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(screen.queryByTestId('location')).toBeNull()
    expect(within(panel).getByText('Waiting on')).toBeTruthy()
    expect(within(panel).getByText('Stage')).toBeTruthy()
    expect(within(panel).getByText('Owner')).toBeTruthy()
    expect(
      within(panel)
        .getByRole('link', { name: /Open Full Case/ })
        .getAttribute('href')
    ).toBe('/bookings/BK-9001')
  })

  it('puts the next move on the task list from the selection island', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9001' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create Tasks' }))
    })

    expect(postTask).toHaveBeenCalledTimes(1)
    expect(vi.mocked(postTask).mock.calls[0][0]).toMatchObject({ bookingId: 'BK-9001', origin: 'staff' })
  })

  it('keeps the table scrollable with compact cells so the last column cannot clip', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    const container = document.querySelector('[data-slot="table-container"]')!
    expect(container.className).toContain('overflow-x-auto')
    expect(container.parentElement!.className).toContain('min-w-0')
    const table = document.querySelector('[data-slot="table"]')!
    expect(table.className).toContain('[&_td]:px-2')
  })

  it('fixes the column widths, so a filter never slides the headers (issue #12)', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    const table = document.querySelector('[data-slot="table"]')!
    expect(table.className).toContain('table-fixed')
    expect(table.className).toContain('w-full')
    const cols = [...table.querySelectorAll('colgroup col')] as HTMLElement[]
    expect(cols).toHaveLength(document.querySelectorAll('thead th').length)
    // What To Do Next takes the leftover width; every other column is set.
    expect(cols.filter((col) => !col.style.width)).toHaveLength(1)
  })

  it('shows no Add Task row button and adds tasks from the island without leaving the table', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    const tbody = document.querySelector('tbody')!
    const bodyButtons = within(tbody).queryAllByRole('button')
    expect(
      bodyButtons.every(
        (button) =>
          /^Details for /.test(button.getAttribute('aria-label') ?? '') ||
          /^(Medium|High|Low) Risk$/.test(button.textContent?.trim() ?? '')
      )
    ).toBe(true)
    expect(screen.queryByLabelText(/^Task Open:/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Add Task/ })).toBeNull()

    vi.mocked(postTask).mockClear()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9001' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create Tasks' }))
    })

    expect(postTask).toHaveBeenCalledTimes(1)
    expect(vi.mocked(postTask).mock.calls[0][0]).toMatchObject({ bookingId: 'BK-9001', origin: 'staff' })
    expect(screen.queryByTestId('location')).toBeNull()
  })

  it('renders the holder strip between the toolbar and table', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    const strip = screen.getByTestId('booking-pipeline-flow')
    expect(strip).toBeTruthy()
    expect(strip.compareDocumentPosition(screen.getByRole('table')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(
      screen.getByRole('textbox', { name: 'Search bookings' }).compareDocumentPosition(strip) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(screen.getByText('Who Holds Each Booking')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Who Holds Each Booking/i }))
    expect(screen.getByRole('button', { name: /Filter by Buyer/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Filter by Bank/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Filter by Solicitor/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Filter by Signed/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Filter by Us/i })).toBeTruthy()
  })

  it('clicking a step filters by that holder, and a second click clears it (Change 3)', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    // Starts preset on Bank for Loan Admin (11 bookings; BK-0001's buyer raised a concern, so it waits on the buyer)
    expect(screen.getByText('11 Of 20 Bookings')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Who Holds Each Booking/i }))

    // Second click on Bank clears the filter back to all 20 active bookings
    const bankStep = screen.getByRole('button', { name: /Filter by Bank/i })
    fireEvent.click(bankStep)
    expect(await screen.findByText('20 Bookings')).toBeTruthy()

    // Clicking Buyer filters to Buyer cases (1 booking)
    const buyerStep = screen.getByRole('button', { name: /Filter by Buyer/i })
    fireEvent.click(buyerStep)
    expect(await screen.findByText('1 Of 20 Bookings')).toBeTruthy()
    expect(screen.getByText('BK-0001')).toBeTruthy()
    expect(screen.queryByText('BK-9001')).toBeNull()
  })

  // Issue #75: Sales Admin's ledger opens on every holder, so a search finds a unit wherever it waits.
  it('opens Sales Admin on every holder and presets Solicitor for Legal Admin (Change 6)', async () => {
    const { unmount } = renderBookings('sales-admin')
    expect(await screen.findByText('20 Bookings')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Who Holds Each Booking/i }))
    for (const holder of [/Filter by Buyer/i, /Filter by Bank/i, /Filter by Solicitor/i])
      expect(screen.getByRole('button', { name: holder }).getAttribute('aria-pressed')).toBe('false')
    unmount()

    renderBookings('legal-admin')
    expect(await screen.findByText('1 Of 20 Bookings')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Who Holds Each Booking/i }))
    expect(screen.getByRole('button', { name: /Filter by Solicitor/i }).getAttribute('aria-pressed')).toBe('true')
  })

  it('finds a unit waiting on the solicitor from Sales Admin’s first search', async () => {
    const { buildSnapshot } = await import('@/components/bookings/__tests__/snapshotFixture')
    const snapshot = buildSnapshot()
    const withSolicitor = summarizeCases(snapshot, snapshot.meta.referenceDate).find(
      (summary) => ballInCourt(summary).holder === 'solicitor'
    )!
    const booking = snapshot.bookings.find((b) => b.id === withSolicitor.bookingId)!
    renderBookings('sales-admin')
    fireEvent.change(await screen.findByRole('textbox', { name: 'Search bookings' }), {
      target: { value: booking.unit }
    })
    await waitFor(() => expect(screen.getByText(booking.id)).toBeTruthy())
  })

  it('sums the 5 pipeline step counts to equal the Active tab count (Change 4)', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    // The collapsed strip displays the five holder counts: Buyer (1), Bank (11), Solicitor (1), Signed (1), Us (6)
    // 1 + 11 + 1 + 1 + 6 = 20, exactly matching Active (20)
    expect(screen.getByLabelText('Buyer: 1')).toBeTruthy()
    expect(screen.getByLabelText('Bank: 11')).toBeTruthy()
    expect(screen.getByLabelText('Solicitor: 1')).toBeTruthy()
    expect(screen.getByLabelText('Signed: 1')).toBeTruthy()
    expect(screen.getByLabelText('Us: 6')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Who Holds Each Booking/i }))
    expect(screen.getByRole('button', { name: /Filter by Buyer: 1/i })).toBeTruthy()
  })

  it('shows the risk level in the details of an opened row', async () => {
    renderBookings()
    await screen.findByText('BK-9001')

    fireEvent.click(screen.getByRole('button', { name: 'Details for Raymond Tan Wei Hong' }))
    const toggle = screen.getByRole('button', { name: 'Details for Raymond Tan Wei Hong' })
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!
    const risk = within(panel).getByText('Risk')
    expect(risk.tagName).toBe('DT')
    expect(risk.nextElementSibling?.textContent).toMatch(/^(Low|Medium|High) Risk$/)
    expect(screen.queryByRole('columnheader', { name: 'Risk' })).toBeNull()
  })
})
