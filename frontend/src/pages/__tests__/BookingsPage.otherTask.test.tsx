import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { summarizeCases, type Task } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { fetchSnapshot, postTask } from '@/lib/api'
import { waitingOnTask } from '@/components/bookings/WaitingOn'
import { BookingsPage } from '@/pages/BookingsPage'
import { buildSnapshot } from '@/components/bookings/__tests__/snapshotFixture'

// A29 (#75 suggestion 29): in the table, an open task for a different step does not
// mark the current step as Task Open; selecting the row lets Create Tasks raise it.
Element.prototype.scrollIntoView = vi.fn()

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  return {
    fetchSnapshot: vi.fn(async () => fixture.buildSnapshot()),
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

function show() {
  return render(
    <MemoryRouter initialEntries={['/bookings']}>
      <PersonaProvider initialPersona="sales-admin">
        <SnapshotProvider>
          <Routes>
            <Route path="/bookings" element={<BookingsPage />} />
          </Routes>
        </SnapshotProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

/** The task Create Tasks would raise for BK-9001, as an open task. */
function ownStepTask(): Task {
  const base = buildSnapshot()
  const summary = summarizeCases(base, base.meta.referenceDate).find((c) => c.bookingId === 'BK-9001')!
  const payload = waitingOnTask(
    base.bookings.find((b) => b.id === 'BK-9001')!,
    summary,
    base.meta.referenceDate
  )!
  return {
    ...payload,
    id: 'TSK-OWN-STEP',
    status: 'open',
    createdAt: '2026-09-17T09:00:00+08:00',
    completedAt: null
  } as Task
}

describe('BookingsPage Task Quick View (A29)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  it('leaves Task Open off and creates the step task from the island when the open task is for another step', async () => {
    const own = ownStepTask()
    const fixture = buildSnapshot()
    // TASK_9001 in the fixture is request_document for the sales desk; BK-9001's own step differs.
    const other = fixture.tasks.find((t) => t.bookingId === 'BK-9001')!
    expect(other.action).not.toBe(own.action)
    show()
    await screen.findByText('BK-9001')
    const row = screen.getByRole('row', { name: /Open Booking BK-9001/ })
    expect(within(row).queryByRole('button', { name: /Add Task/ })).toBeNull()
    fireEvent.click(within(row).getByText('BK-9001'))
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).queryByLabelText(/^Task Open: .*Request Latest Three Months Payslips/)).toBeNull()
    expect(sheet.textContent).toContain('1 Other Task Open')
    fireEvent.keyDown(sheet, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9001' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create Tasks' }))
    await waitFor(() =>
      expect(postTask).toHaveBeenCalledWith(expect.objectContaining({ bookingId: 'BK-9001', action: own.action }))
    )
  })

  it('still reads Task Open when the open task is the booking’s own current step', async () => {
    const own = ownStepTask()
    vi.mocked(fetchSnapshot).mockImplementation(async () => {
      const snap = buildSnapshot()
      return { ...snap, tasks: snap.tasks.filter((t) => t.bookingId !== 'BK-9001').concat(own) }
    })
    show()
    const booking = await screen.findByText('BK-9001')
    expect(screen.queryByRole('button', { name: /Add Task/ })).toBeNull()
    fireEvent.click(booking)
    const task = screen.getByLabelText(/^Task Open: /, { selector: 'button' })
    expect(task.closest('[role="dialog"]')!.textContent).toContain('BK-9001')
  })
})
