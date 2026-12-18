/** #654: the Bookings list shows the case on every row (stage, waiting on, bank, days since it moved), filters by stage, and opens details in place. What To Do lives only on Today. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ballInCourt, summarizeCases } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingsPage } from '@/pages/BookingsPage'
import { fetchTellContext } from '@/lib/api'
import { BALL_HOLDER_LABELS } from '@/components/case/ball'
import { STAGE_LABELS } from '@/components/case/StagePill'
import { formatDays } from '@/components/case/format'
import { alarmLevel } from '@/components/bookings/StuckAlarm'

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

function Where() {
  return <div data-testid="location">{useLocation().pathname}</div>
}
function renderBookings(persona: 'loan-admin' | 'manager' = 'loan-admin') {
  return render(
    <MemoryRouter initialEntries={['/bookings']}>
      <PersonaProvider initialPersona={persona}>
        <SnapshotProvider>
          <Where />
          <Routes>
            <Route path="/bookings" element={<BookingsPage />} />
            <Route path="/bookings/:id" element={<p>case page</p>} />
          </Routes>
        </SnapshotProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

/** The body rows of the Bookings table: the ones with a Select checkbox. */
const bodyRows = () =>
  screen.getAllByRole('row').filter((row) => within(row).queryByRole('checkbox', { name: /^Select BK-/ }))
const idOf = (row: HTMLElement) =>
  /^Select (BK-\d+)/.exec(
    within(row)
      .getByRole('checkbox', { name: /^Select BK-/ })
      .getAttribute('aria-label')!
  )![1]

/** What core says about each case on the page's snapshot. */
async function cases() {
  const { buildSnapshot } = await import('@/components/bookings/__tests__/snapshotFixture')
  const snap = buildSnapshot()
  const summaries = summarizeCases(snap, snap.meta.referenceDate)
  return { snap, summaries, of: (id: string) => summaries.find((c) => c.bookingId === id)! }
}
const banksOf = (summary: { applications: { bank: string }[] }) =>
  [...new Set(summary.applications.map((a) => a.bank))].join(', ') || 'None'

function phone(on: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: on && query.includes('639px'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false
  })) as typeof window.matchMedia
}

describe('Bookings shows the case on every row (#654)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
    phone(false)
  })

  it('AC1: the columns are Unit, Buyer, Stage, Waiting On, Bank and Last Moved, with no What To Do Next', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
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
    expect(screen.queryByRole('columnheader', { name: 'What To Do Next' })).toBeNull()
  })

  it('AC1: every row shows its unit with the booking id, buyer, stage word, who holds it, bank and days since it moved', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    const { snap, of } = await cases()
    const rows = bodyRows()
    expect(rows.length).toBeGreaterThan(3)
    for (const row of rows) {
      const id = idOf(row)
      const summary = of(id)
      const booking = snap.bookings.find((b) => b.id === id)!
      const holder = ballInCourt(summary).holder
      const cells = [...row.children].map((cell) => cell.textContent)
      expect(cells[1]).toContain(booking.unit)
      expect(cells[1]).toContain(id)
      expect(cells[2]).toBe(booking.buyer.name)
      expect(cells[3]).toBe(STAGE_LABELS[summary.stage])
      expect(cells[4]).toBe(holder ? BALL_HOLDER_LABELS[holder] : 'None')
      expect(cells[5]).toBe(banksOf(summary))
      expect(cells[6]).toBe(formatDays(summary.daysSinceEvidence))
    }
  })

  it('AC1: the stage is a pill and a case with no holder or no application reads None', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    const { of } = await cases()
    const first = bodyRows()[0]
    expect(within(first).getByText(STAGE_LABELS[of(idOf(first)).stage])).toBeTruthy()
    const noHolder = bodyRows().filter((row) => !ballInCourt(of(idOf(row))).holder)
    for (const row of noHolder) expect(row.children[4].textContent).toBe('None')
    expect(banksOf({ applications: [] })).toBe('None')
  })

  it('AC1: the What To Do Next filter, the kind chips and the what-to-do wording are gone from Bookings', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    expect(screen.queryByRole('group', { name: 'What To Do Next' })).toBeNull()
    for (const name of ['Call', 'WhatsApp', 'Documents', 'Signing', 'Decide'])
      expect(screen.queryByRole('button', { name })).toBeNull()
    for (const row of bodyRows())
      expect(row.textContent).not.toMatch(/offer ends|Nothing To Do|Waiting for .* to decide/i)
    expect(screen.queryByText(/Why first/)).toBeNull()
  })

  it('AC1: the page no longer asks the server for tell context', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(fetchTellContext).not.toHaveBeenCalled()
  })

  it('AC2: it opens on Stalled Bookings First, with the stalled cases ahead of the live ones', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    expect(screen.getByRole('button', { name: 'Sort: Stalled Bookings First' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Sort: Most Important First' })).toBeNull()
    const { of } = await cases()
    const stalled = bodyRows().map((row) => of(idOf(row)).stallReasons.length > 0)
    const firstLive = stalled.indexOf(false)
    expect(stalled[0]).toBe(true)
    expect(stalled.slice(firstLive).some(Boolean)).toBe(false)
  })

  it('AC2: the sort menu has the old choices and no importance order', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    fireEvent.keyDown(screen.getByRole('button', { name: /^Sort: / }), { key: 'Enter' })
    const names = screen.getAllByRole('menuitemradio').map((item) => item.textContent)
    expect(names).toContain('Stalled Bookings First')
    expect(names).toContain('Recent Bookings First')
    expect(names).toContain('Highest Value First')
    expect(names).not.toContain('Most Important First')
  })

  it('AC3: the Stage filter narrows the list to one stage, and All Stages brings the rest back', async () => {
    renderBookings('manager')
    await screen.findByText('BK-9001')
    const { of } = await cases()
    const before = bodyRows().map(idOf)
    const stages = new Set(before.map((id) => of(id).stage))
    const stage = [...stages].find((s) => before.some((id) => of(id).stage !== s))!
    expect(stage).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Stage(?::|$)/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: STAGE_LABELS[stage] }))
    await waitFor(() => expect(bodyRows().every((row) => of(idOf(row)).stage === stage)).toBe(true))
    const after = bodyRows().map(idOf)
    expect(after.length).toBeGreaterThan(0)
    for (const id of after) expect(of(id).stage).toBe(stage)
    expect(screen.getByRole('button', { name: new RegExp(`^Stage: ${STAGE_LABELS[stage]}`) })).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'All Stages' }))
    await waitFor(() => expect(bodyRows().map(idOf)).toEqual(before))
  })

  it('on a phone a stuck row still says Stuck in its unit cell, not only by its tint', async () => {
    phone(true)
    renderBookings()
    await screen.findByText('BK-9001')
    const { summaries } = await cases()
    const rows = bodyRows()
    const stuck = rows.filter((r) => alarmLevel(summaries.find((s) => s.bookingId === idOf(r))!) === 'stuck')
    expect(stuck.length).toBeGreaterThan(0)
    for (const r of stuck) expect(r.children[1].textContent).toContain('Stuck')
    const calm = rows.filter((r) => alarmLevel(summaries.find((s) => s.bookingId === idOf(r))!) === null)
    for (const r of calm) expect(r.children[1].textContent).not.toContain('Stuck')
  })

  it('AC4: on a phone only Unit (with the buyer under it), Stage and Waiting On show, plus the checkbox and the details button', async () => {
    phone(true)
    renderBookings()
    await screen.findByText('BK-9001')
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      '',
      'Unit',
      'Stage',
      'Waiting On',
      'Details'
    ])
    const { snap } = await cases()
    const row = bodyRows().find((r) => idOf(r) === 'BK-9001')!
    expect(row.children[1].textContent).toContain(snap.bookings.find((b) => b.id === 'BK-9001')!.buyer.name)
    expect(within(row).getByRole('checkbox', { name: 'Select BK-9001' })).toBeTruthy()
    expect(within(row).getByRole('button', { name: /^Details for / })).toBeTruthy()
    expect(screen.queryByRole('columnheader', { name: 'Bank' })).toBeNull()
    expect(screen.queryByRole('columnheader', { name: 'Last Moved' })).toBeNull()
  })

  it('AC5: a click expands the row in place with the folded details and Open Full Case, and opens no dialog', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    const row = bodyRows().find((r) => idOf(r) === 'BK-9001')!
    const toggle = within(row).getByRole('button', { name: /^Details for / })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(row)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!
    for (const label of ['Stage', 'Age', 'Alarm', 'Risk', 'Value', 'Waiting on', 'Owner'])
      expect(within(panel).getByText(label)).toBeTruthy()
    expect(
      within(panel)
        .getByRole('link', { name: /Open Full Case/ })
        .getAttribute('href')
    ).toBe('/bookings/BK-9001')
    expect(panel.textContent).not.toMatch(/Why first|offer ends/i)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(screen.getByTestId('location').textContent).toBe('/bookings')

    fireEvent.click(row)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toBeNull()
  })

  it('AC5: each row has one details button, named for the buyer, and the keyboard can toggle it', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    const { snap } = await cases()
    const row = bodyRows().find((r) => idOf(r) === 'BK-9001')!
    const name = snap.bookings.find((b) => b.id === 'BK-9001')!.buyer.name
    expect(within(row).getAllByRole('button', { name: `Details for ${name}` })).toHaveLength(1)
    const toggle = within(row).getByRole('button', { name: /^Details for / })
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('AC5: selecting a row does not expand it, and still offers the bulk actions', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    const row = bodyRows().find((r) => idOf(r) === 'BK-9001')!
    fireEvent.click(within(row).getByRole('checkbox', { name: 'Select BK-9001' }))
    expect(
      within(row)
        .getByRole('button', { name: /^Details for / })
        .getAttribute('aria-expanded')
    ).toBe('false')
    expect(screen.getByRole('region', { name: 'Selected bookings actions' }).textContent).toContain('1 Selected')
    expect(screen.getByRole('button', { name: 'Create Tasks' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Export To Excel' })).toBeTruthy()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('AC6: search still narrows the list and keeps the case columns on the rows it leaves', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    fireEvent.change(screen.getByRole('textbox', { name: 'Search bookings' }), { target: { value: 'A-12-03' } })
    await waitFor(() => expect(screen.queryByText('BK-9007')).toBeNull())
    const rows = bodyRows()
    expect(rows.map(idOf)).toContain('BK-9001')
    const { of } = await cases()
    const row = rows.find((r) => idOf(r) === 'BK-9001')!
    expect(row.children[3].textContent).toBe(STAGE_LABELS[of('BK-9001').stage])
    expect(row.children[6].textContent).toBe(formatDays(of('BK-9001').daysSinceEvidence))
  })
})
