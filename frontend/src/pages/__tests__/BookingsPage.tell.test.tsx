/** #654: the Bookings list says what to do next on every row, filters by it, and opens details in place. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { nextAction, rankQueue, summarizeCases, type ActionKind } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingsPage } from '@/pages/BookingsPage'

Element.prototype.scrollIntoView = vi.fn()

const tell = vi.hoisted(() => ({
  ctx: { offers: {}, bankers: {} } as {
    offers: Record<string, { bank: string; acceptBy: string | null }[]>
    bankers: Record<string, string>
  }
}))

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  return {
    fetchTellContext: vi.fn(async () => tell.ctx),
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

const LABEL: Record<ActionKind, string> = {
  call: 'Call',
  whatsapp: 'WhatsApp',
  documents: 'Documents',
  bank: 'Bank',
  signing: 'Signing',
  decide: 'Decide',
  none: 'Nothing To Do'
}

function Where() {
  return <div data-testid="location">{useLocation().pathname}</div>
}
function renderBookings() {
  return render(
    <MemoryRouter initialEntries={['/bookings']}>
      <PersonaProvider initialPersona="loan-admin">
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

/** What core says each booking should do next, from the same snapshot the page reads. */
async function expectedActions() {
  const { buildSnapshot } = await import('@/components/bookings/__tests__/snapshotFixture')
  const snap = buildSnapshot()
  const today = snap.meta.referenceDate
  const cases = summarizeCases(snap, today)
  return new Map(
    snap.bookings.map(
      (b) =>
        [
          b.id,
          nextAction(
            cases.find((c) => c.bookingId === b.id)!,
            b,
            today
          )
        ] as const
    )
  )
}

describe('Bookings says what to do next (#654)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
    tell.ctx = { offers: {}, bankers: {} }
  })

  it('AC1: has a What To Do Next column, and every row shows its kind word and the action sentence from core', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    expect(screen.getByRole('columnheader', { name: 'What To Do Next' })).toBeTruthy()
    const expected = await expectedActions()
    const rows = bodyRows()
    expect(rows.length).toBeGreaterThan(3)
    for (const row of rows) {
      const action = expected.get(idOf(row))!
      // A row with nothing to do shows its own sentence once, with no kind word.
      if (action.kind === 'none') expect(row.textContent).toContain(action.sentence || 'Nothing to do')
      else {
        expect(row.textContent).toContain(LABEL[action.kind])
        expect(row.textContent).toContain(action.sentence)
      }
    }
  })

  it('AC1: the old alarm and risk pills are no longer columns, but Stage, Risk and Value are in the details', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    for (const name of ['Stage', 'Age', 'Alarm', 'Risk', 'Value', 'Waiting on', 'Owner'])
      expect(screen.queryByRole('columnheader', { name })).toBeNull()
  })

  it('AC1: the What To Do Next filter narrows the list to one kind, and All brings the rest back', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    const expected = await expectedActions()
    const before = bodyRows().map(idOf)
    const kinds = new Set(before.map((id) => expected.get(id)!.kind).filter((k) => k !== 'none'))
    // A kind that is on this list but not on every row, so the filter has something to remove.
    const kind = [...kinds].find((k) => before.some((id) => expected.get(id)!.kind !== k))!
    expect(kind).toBeTruthy()
    const group = screen.getByRole('group', { name: 'What To Do Next' })
    expect(within(group).getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(within(group).getByRole('button', { name: LABEL[kind] }))
    await waitFor(() => expect(bodyRows().length).toBeLessThan(before.length))
    const after = bodyRows().map(idOf)
    expect(after.length).toBeGreaterThan(0)
    for (const id of after) expect(expected.get(id)!.kind).toBe(kind)
    expect(within(group).getByRole('button', { name: LABEL[kind] }).getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(within(group).getByRole('button', { name: 'All' }))
    await waitFor(() => expect(bodyRows().map(idOf)).toEqual(before))
  })

  it('offers a filter chip for each topic: Call, Documents, Bank, Signing and Decide (not the channel)', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    const group = within(screen.getByRole('group', { name: 'What To Do Next' }))
    for (const name of ['All', 'Call', 'Documents', 'Bank', 'Signing', 'Decide'])
      expect(group.getByRole('button', { name })).toBeTruthy()
    expect(group.queryByRole('button', { name: 'WhatsApp' })).toBeNull()
  })

  it('AC2: a click expands the row in place with the folded details and Open Full Case, and opens no dialog', async () => {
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
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(screen.getByTestId('location').textContent).toBe('/bookings')

    fireEvent.click(row)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toBeNull()
  })

  it('the keyboard can expand a row: the details button toggles it', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    const row = bodyRows().find((r) => idOf(r) === 'BK-9001')!
    const toggle = within(row).getByRole('button', { name: /^Details for / })
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('selecting a row does not expand it, and still offers the bulk actions', async () => {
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

  it('search still narrows the list and keeps a kind and sentence on the rows it leaves', async () => {
    renderBookings()
    await screen.findByText('BK-9001')
    fireEvent.change(screen.getByRole('textbox', { name: 'Search bookings' }), { target: { value: 'A-12-03' } })
    await waitFor(() => expect(screen.queryByText('BK-9007')).toBeNull())
    const rows = bodyRows()
    expect(rows.map(idOf)).toContain('BK-9001')
    const action = (await expectedActions()).get('BK-9001')!
    expect(rows.find((r) => idOf(r) === 'BK-9001')!.textContent).toContain(action.sentence)
  })

  it('ranks a booking whose loan offer ends within 7 days first, with the offer as the why', async () => {
    const { buildSnapshot } = await import('@/components/bookings/__tests__/snapshotFixture')
    const snap = buildSnapshot()
    const today = snap.meta.referenceDate
    const cases = summarizeCases(snap, today)
    const d = new Date(`${today}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + 3)
    const acceptBy = d.toISOString().slice(0, 10)
    // An offer on every booking: those the rule applies to (not yet approved) become "offer ends" actions.
    tell.ctx = {
      offers: Object.fromEntries(snap.bookings.map((b) => [b.id, [{ bank: 'Apex Bank', acceptBy }]])),
      bankers: {}
    }
    const actions = snap.bookings.map((b) =>
      nextAction(
        cases.find((c) => c.bookingId === b.id)!,
        b,
        today,
        { offerAcceptBy: acceptBy, offerBank: 'Apex Bank', bankers: {} }
      )
    )
    const expiring = actions.filter((a) => a.whyKind === 'offer_expiring')
    expect(expiring.length).toBeGreaterThan(0)

    renderBookings()
    await screen.findByText('BK-9001')
    // Before the offers arrive the list reads as it did; once they do, the offer leads.
    await waitFor(() => expect(bodyRows()[0].textContent).toMatch(/offer ends/i))
    const first = bodyRows()[0]
    const expectedFirst = rankQueue(actions.filter((a) => bodyRows().some((r) => idOf(r) === a.bookingId)))[0]
    expect(idOf(first)).toBe(expectedFirst.bookingId)
    expect(expectedFirst.whyKind).toBe('offer_expiring')
    expect(within(first).getByText(/Loan offer ends in 3 days/)).toBeTruthy()
  })

  describe('which offer a row uses (pickOffer)', () => {
    const plusDays = (today: string, n: number) => {
      const d = new Date(`${today}T00:00:00Z`)
      d.setUTCDate(d.getUTCDate() + n)
      return d.toISOString().slice(0, 10)
    }
    async function setup(make: (today: string) => { bank: string; acceptBy: string | null }[]) {
      const { buildSnapshot } = await import('@/components/bookings/__tests__/snapshotFixture')
      const snap = buildSnapshot()
      const today = snap.meta.referenceDate
      const offers = make(today)
      tell.ctx = { offers: Object.fromEntries(snap.bookings.map((b) => [b.id, offers])), bankers: {} }
      return { snap, today, offers }
    }

    it('ignores an offer that ended before today: no offer rule on any row', async () => {
      await setup((today) => [{ bank: 'Apex Bank', acceptBy: plusDays(today, -1) }])
      renderBookings()
      await screen.findByText('BK-9001')
      await waitFor(async () => expect(vi.mocked((await import('@/lib/api')).fetchTellContext)).toHaveBeenCalled())
      for (const row of bodyRows()) expect(row.textContent).not.toMatch(/offer ends/i)
    })

    it('puts an offer with no date after a dated one, and names the bank of the offer whose date is used', async () => {
      const { snap, today } = await setup((t) => [
        { bank: 'Zeta Bank', acceptBy: null },
        { bank: 'Apex Bank', acceptBy: plusDays(t, 3) }
      ])
      const cases = summarizeCases(snap, today)
      const expiring = snap.bookings.filter(
        (b) =>
          nextAction(
            cases.find((c) => c.bookingId === b.id)!,
            b,
            today,
            {
              offerAcceptBy: plusDays(today, 3),
              offerBank: 'Apex Bank',
              bankers: {}
            }
          ).whyKind === 'offer_expiring'
      )
      expect(expiring.length).toBeGreaterThan(0)
      renderBookings()
      await screen.findByText('BK-9001')
      await waitFor(() => expect(bodyRows()[0].textContent).toMatch(/offer ends/i))
      const shown = bodyRows().filter((r) => /offer ends/i.test(r.textContent ?? ''))
      expect(shown.length).toBeGreaterThan(0)
      for (const row of shown) {
        expect(row.textContent).toContain('Apex Bank loan offer ends')
        expect(row.textContent).not.toContain('Zeta Bank')
      }
    })

    it('an offer with no date alone makes no offer rule', async () => {
      await setup(() => [{ bank: 'Zeta Bank', acceptBy: null }])
      renderBookings()
      await screen.findByText('BK-9001')
      for (const row of bodyRows()) expect(row.textContent).not.toMatch(/offer ends/i)
    })
  })

  it('falls back to the rule wording when the offers cannot be read', async () => {
    const api = await import('@/lib/api')
    vi.mocked(api.fetchTellContext).mockRejectedValueOnce(new Error('down'))
    renderBookings()
    await screen.findByText('BK-9001')
    expect(bodyRows().length).toBeGreaterThan(3)
    expect(screen.queryByText(/something went wrong/i)).toBeNull()
    for (const row of bodyRows()) expect(row.textContent).not.toMatch(/offer ends/i)
  })
})
