import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { summarizeCases, type Stage } from '@mortar/core'
import { PersonaProvider, type Persona } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingsPage } from '@/pages/BookingsPage'

// A27 (#75 suggestion 27): Manager's Bookings opens with no holder filter, and
// `/bookings?stalled=1` (Team's Stalled Booking Value link) starts Stalled Only on.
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

function renderAt(url: string, persona: Persona) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <PersonaProvider initialPersona={persona}>
        <SnapshotProvider>
          <Routes>
            <Route path="/bookings" element={<BookingsPage />} />
          </Routes>
        </SnapshotProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

/** The booking ids on the table's current page, in order. */
const shownIds = () =>
  [...document.querySelectorAll('tbody tr')]
    .map((tr) => /BK-\d{4}/.exec(tr.textContent ?? '')?.[0])
    .filter((id): id is string => Boolean(id))

const CLOSED_STAGES = new Set<Stage>(['disbursed', 'cancelled', 'lapsed'])

async function expectedStalledActiveIds(): Promise<string[]> {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  const cases = summarizeCases(snapshot, snapshot.meta.referenceDate)
  return cases.filter((c) => c.stallReasons.length > 0 && !CLOSED_STAGES.has(c.stage)).map((c) => c.bookingId)
}

async function allPageIds(): Promise<string[]> {
  const ids = [...shownIds()]
  while (true) {
    const next = screen.queryByRole('button', { name: 'Next Page' }) as HTMLButtonElement | null
    if (!next || next.disabled) break
    const prevFirst = shownIds()[0]
    fireEvent.click(next)
    await waitFor(() => expect(shownIds()[0]).not.toBe(prevFirst))
    ids.push(...shownIds())
  }
  return ids
}

describe('BookingsPage for a Manager (A27)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  it('opens on every holder, so a unit held by the buyer, solicitor or developer is found', async () => {
    renderAt('/bookings', 'manager')
    await screen.findByText('BK-9001')
    // The fixture has 20 active bookings paged at 15; the Bank default used to leave 12 of them.
    const page1 = shownIds()
    expect(page1.length).toBe(15)
    expect(screen.getByText('Showing 1 To 15 Of 20')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next Page' }))
    await waitFor(() => expect(shownIds().length).toBe(5))
    expect(screen.getByText('Showing 16 To 20 Of 20')).toBeTruthy()
    expect(new Set([...page1, ...shownIds()]).size).toBe(20)
  })

  it('?stalled=1 shows every stalled active booking across all holders', async () => {
    const expected = await expectedStalledActiveIds()

    renderAt('/bookings?stalled=1', 'manager')
    await waitFor(() => expect(shownIds().length).toBeGreaterThan(0))
    const actual = await allPageIds()
    expect(expected.length).toBeGreaterThan(0)
    expect(expected.length).toBeLessThan(20)
    expect(actual.sort()).toEqual(expected.sort())
  })

  it('Stalled Only from the link is the same switch as the Waiting On menu', async () => {
    renderAt('/bookings?stalled=1', 'manager')
    await waitFor(() => expect(shownIds().length).toBeGreaterThan(0))
    fireEvent.click(screen.getByRole('button', { name: 'Waiting On: Stalled Only', pressed: true }))
    const box = await screen.findByRole('checkbox', { name: 'Stalled Only' })
    expect(box.getAttribute('aria-checked') ?? (box as HTMLInputElement).checked.toString()).toMatch(/true/)
    fireEvent.click(box)
    await waitFor(() => expect(shownIds().length).toBe(15))
    expect(screen.getByText('Showing 1 To 15 Of 20')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next Page' }))
    await waitFor(() => expect(shownIds().length).toBe(5))
    expect(screen.getByText('Showing 16 To 20 Of 20')).toBeTruthy()
  })
})
