/** PR B: the Bookings row shows the deposit once a booking has an option record. */
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingsPage } from '@/pages/BookingsPage'

const h = vi.hoisted(() => ({
  options: {} as Record<string, { paidSen: number | null; limitSen: number }>,
  fail: false
}))

Element.prototype.scrollIntoView = vi.fn()
vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  return {
    fetchTellContext: vi.fn(async () => ({ offers: {}, bankers: {} })),
    fetchSnapshot: vi.fn(async () => snapshot),
    fetchSignals: vi.fn(async () => fixture.SIGNALS_9001),
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    fetchFlowOptions: vi.fn(async () => {
      if (h.fail) throw new Error('Something Went Wrong. Try Again.')
      return { options: h.options }
    }),
    reviewEvent: vi.fn(async () => ({})),
    extractMessage: vi.fn(async () => ({})),
    postMessage: vi.fn(async () => ({})),
    postTask: vi.fn(async () => ({})),
    deleteBooking: vi.fn(async () => ({})),
    updateTask: vi.fn(async () => ({})),
    importBookings: vi.fn(async () => ({ importId: 'IMP-TEST', bookings: [] }))
  }
})

function show() {
  return render(
    <MemoryRouter initialEntries={['/bookings']}>
      <PersonaProvider initialPersona="manager">
        <SnapshotProvider>
          <Routes>
            <Route path="/bookings" element={<BookingsPage />} />
          </Routes>
        </SnapshotProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}
const rowOf = (id: string) => screen.getByText(id).closest('tr') as HTMLElement

describe('the Bookings row deposit line', () => {
  it('shows the deposit against the limit on the booking that has one, "Deposit Amount Needed" when the amount is unknown, and nothing on the others', async () => {
    h.fail = false
    h.options = {
      'BK-9001': { paidSen: 1_200_000, limitSen: 2_500_000 },
      'BK-9002': { paidSen: null, limitSen: 2_500_000 }
    }
    show()
    await screen.findByText('BK-9001')
    await waitFor(() => expect(rowOf('BK-9001').textContent).toContain('Deposit RM 12,000 of RM 25,000'))
    expect(rowOf('BK-9002').textContent).toContain('Deposit Amount Needed')
    const others = [...document.querySelectorAll('tbody tr')].filter(
      (tr) => !/BK-9001|BK-9002/.test(tr.textContent ?? '')
    )
    expect(others.length).toBeGreaterThan(0)
    for (const tr of others) expect(tr.textContent).not.toMatch(/Deposit/)
  })

  it('shows the sen when the amount is not whole ringgit', async () => {
    h.fail = false
    h.options = { 'BK-9001': { paidSen: 2_500_001, limitSen: 2_500_000 } }
    show()
    await screen.findByText('BK-9001')
    await waitFor(() => expect(within(rowOf('BK-9001')).getByText(/RM 25,000\.01/)).toBeTruthy())
  })

  it('a failed read leaves the rows exactly as they were', async () => {
    h.fail = true
    h.options = {}
    show()
    await screen.findByText('BK-9001')
    expect(document.body.textContent).not.toMatch(/Deposit/)
  })

  it('with no deposit anywhere the page has no deposit text at all', async () => {
    h.fail = false
    h.options = {}
    show()
    await screen.findByText('BK-9001')
    expect(document.body.textContent).not.toMatch(/Deposit/)
  })
})
