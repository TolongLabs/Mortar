import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { profileFor, type Booking, type CaseSummary, type Task } from '@mortar/core'
import { YourTasks } from '@/components/chase/TodayRail'
import { ApiError, type TaskCloseOut } from '@/lib/api'
import { booking as makeBooking, stalledCase } from '@/pages/__tests__/mockSnapshot'

// The close-out's date field opens inline: Radix's popover positioning stalls jsdom (see inlinePopover).
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}))
// Radix sizes each radio with a ResizeObserver, which jsdom lacks.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
)

import { notify } from '@/components/ui/toastConfig'

function LocationEcho() {
  return <div data-testid="location">{useLocation().pathname}</div>
}

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: 'TASK-1',
    bookingId: 'BK-9001',
    action: 'request_document',
    title: 'Request Payslip From Raymond Tan Wei Hong',
    ownerRole: 'sales',
    ownerName: 'Nurul Aina',
    dueOn: '2026-09-20',
    status: 'open',
    origin: 'jev',
    createdAt: '2026-09-16T00:00:00+08:00',
    completedAt: null,
    ...overrides
  }
}

function renderTasks(
  tasks: Task[],
  onComplete: (task: Task, closeOut: TaskCloseOut) => Promise<boolean>,
  profileId = 'sales-nurul-aina',
  options?: {
    bookings?: ReadonlyMap<string, Booking>
    cases?: ReadonlyMap<string, CaseSummary>
    mineOnly?: boolean
    onRefresh?: () => Promise<void> | void
  }
) {
  const profile = profileFor(profileId)!
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route
          path="/"
          element={
            <YourTasks
              mine={tasks}
              everyone={tasks}
              mineOnly={options?.mineOnly ?? true}
              onMineOnly={vi.fn()}
              profile={profile}
              referenceDate="2026-09-18"
              completing={new Set()}
              onComplete={onComplete}
              onRefresh={options?.onRefresh}
              bookings={options?.bookings}
              cases={options?.cases}
            />
          }
        />
        <Route path="/bookings/:id" element={<LocationEcho />} />
      </Routes>
    </MemoryRouter>
  )
}

describe('YourTasks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('opens the booking case page when a task row identity is clicked', () => {
    renderTasks(
      [task()],
      vi.fn(async () => true)
    )

    const link = document.querySelector('a[href="/bookings/BK-9001"]')!
    fireEvent.click(link)

    expect(screen.getByTestId('location').textContent).toBe('/bookings/BK-9001')
  })

  // Issue #75: Complete is a close-out, so "no answer" and "approved Friday" no longer read the same.
  it('closes a task out with what happened and a next date, without navigating away', async () => {
    const onComplete = vi.fn(async () => true)
    const t = task({ action: 'chase_banker', title: 'Call The Banker About A-12-03' })
    renderTasks([t], onComplete)

    fireEvent.click(screen.getByRole('checkbox', { name: `Select BK-9001 · ${t.title}` }))
    fireEvent.click(screen.getByRole('button', { name: 'Complete Tasks' }))
    expect(onComplete).not.toHaveBeenCalled()

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Complete Task' })).toBeTruthy()
    const form = within(dialog).getByRole('form', { name: `Close Out: ${t.title}` })
    const close = within(form).getByRole('button', { name: 'Close Task' })
    expect(close.hasAttribute('disabled')).toBe(true)

    fireEvent.change(within(form).getByLabelText('What Happened'), { target: { value: 'No answer, try Tuesday' } })
    // A result alone is not enough: the close-out says what comes next.
    expect(close.hasAttribute('disabled')).toBe(true)
    fireEvent.click(within(form).getByRole('radio', { name: 'Follow Up On' }))
    fireEvent.click(close)

    // Two working days on: Friday 18 Sep to Tuesday 22 Sep, never a weekend.
    await waitFor(() =>
      expect(onComplete).toHaveBeenCalledWith(t, { result: 'No answer, try Tuesday', followUpOn: '2026-09-22' })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByTestId('location')).toBeNull()
  })

  it('closes a task out as Recorded An Update, with no next date', async () => {
    const onComplete = vi.fn(async () => true)
    const t = task()
    renderTasks([t], onComplete)

    fireEvent.click(screen.getByRole('checkbox', { name: `Select BK-9001 · ${t.title}` }))
    fireEvent.click(screen.getByRole('button', { name: 'Complete Tasks' }))
    fireEvent.change(screen.getByLabelText('What Happened'), { target: { value: 'Payslip received' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Recorded An Update' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close Task' }))

    await waitFor(() => expect(onComplete).toHaveBeenCalledWith(t, { result: 'Payslip received' }))
  })

  it('cancels a close-out without completing the task, by Cancel or Escape, back on the island button', async () => {
    const onComplete = vi.fn(async () => true)
    const t = task()
    renderTasks([t], onComplete)

    fireEvent.click(screen.getByRole('checkbox', { name: `Select BK-9001 · ${t.title}` }))
    const islandButton = screen.getByRole('button', { name: 'Complete Tasks' })

    fireEvent.click(islandButton)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(islandButton)

    fireEvent.click(islandButton)
    fireEvent.keyDown(screen.getByLabelText('What Happened'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(islandButton)
    expect(onComplete).not.toHaveBeenCalled()
  })

  it('takes the close-out away once the task is closed, and keeps it when closing fails', async () => {
    const t = task()
    const closeOut = async (onComplete: () => Promise<boolean>) => {
      const view = renderTasks([t], onComplete)
      fireEvent.click(screen.getByRole('checkbox', { name: `Select BK-9001 · ${t.title}` }))
      fireEvent.click(screen.getByRole('button', { name: 'Complete Tasks' }))
      fireEvent.change(screen.getByLabelText('What Happened'), { target: { value: 'Payslip received' } })
      fireEvent.click(screen.getByRole('radio', { name: 'Recorded An Update' }))
      fireEvent.click(screen.getByRole('button', { name: 'Close Task' }))
      await waitFor(() => expect(onComplete).toHaveBeenCalled())
      return view
    }

    const closed = await closeOut(vi.fn(async () => true))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected tasks actions' })).toBeNull())
    closed.unmount()

    await closeOut(vi.fn(async () => false))
    expect(screen.getByRole('form', { name: `Close Out: ${t.title}` })).toBeTruthy()
    expect((screen.getByLabelText('What Happened') as HTMLInputElement).value).toBe('Payslip received')
  })

  it('hides selection from a profile who does not own the task', () => {
    renderTasks(
      [task()],
      vi.fn(async () => true),
      'sales-farah-izzati'
    )
    const row = screen.getByTestId('task-row-TASK-1')
    expect(within(row).queryByRole('checkbox')).toBeNull()
  })

  it('puts manager flagged follow-ups before tasks ordered only by due date', () => {
    renderTasks(
      [
        task({ id: 'TASK-URGENT', title: 'Unflagged Urgent Task', dueOn: '2026-09-18' }),
        task({
          id: 'TASK-FLAGGED',
          title: 'Manager Flagged Task',
          dueOn: '2026-09-22',
          managerFlaggedBy: 'Robert Khoo'
        })
      ],
      vi.fn()
    )

    const rows = screen.getAllByRole('listitem')
    expect(rows[0]?.textContent).toContain('Manager Flagged Task')
    expect(rows[0]?.textContent).toContain('From Robert Khoo')
    expect(rows[1]?.textContent).toContain('Unflagged Urgent Task')
  })

  it('marks a task due today, an overdue one, and a later one', () => {
    renderTasks(
      [
        task({ id: 'T-1', title: 'Late', dueOn: '2026-09-17' }),
        task({ id: 'T-2', title: 'Now', dueOn: '2026-09-18' }),
        task({ id: 'T-3', title: 'Later', dueOn: '2026-09-25' })
      ],
      vi.fn()
    )
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]?.textContent).toContain('Overdue')
    expect(rows[1]?.textContent).toContain('Due Today')
    expect(rows[2]?.textContent).toContain('Due 25 Sep')
  })

  it('keeps no action button inside a Your Tasks row other than identity, checkbox and chevron', () => {
    const t = task()
    renderTasks(
      [t],
      vi.fn(async () => true)
    )

    const row = screen.getByTestId('task-row-TASK-1')
    expect(within(row).getAllByRole('checkbox')).toHaveLength(1)
    expect(
      within(row)
        .getAllByRole('link')
        .map((l) => l.getAttribute('href'))
    ).toEqual(['/bookings/BK-9001'])
    expect(
      within(row)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    ).toEqual([`Details For BK-9001 · ${t.title}`])

    fireEvent.click(within(row).getByRole('button', { name: `Details For BK-9001 · ${t.title}` }))
    expect(
      within(row)
        .getAllByRole('link')
        .map((l) => l.textContent)
    ).toContain('Open Case')
    expect(
      within(row)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    ).toEqual([`Hide Details For BK-9001 · ${t.title}`])
  })

  it('closes two selected tasks sequentially without overlap, disables list checkboxes while saving, and focuses heading', async () => {
    let resolveFirst!: (ok: boolean) => void
    const first = new Promise<boolean>((resolve) => {
      resolveFirst = resolve
    })
    const onComplete = vi.fn().mockReturnValueOnce(first).mockResolvedValueOnce(true)
    const onRefresh = vi.fn().mockResolvedValue(undefined)
    const t1 = task({ id: 'TASK-1', title: 'First Task', dueOn: '2026-09-18' })
    const t2 = task({ id: 'TASK-2', bookingId: 'BK-0040', title: 'Second Task', dueOn: '2026-09-19' })
    renderTasks([t1, t2], onComplete, 'sales-nurul-aina', { onRefresh })

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9001 · First Task' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0040 · Second Task' }))
    fireEvent.click(screen.getByRole('button', { name: 'Complete Tasks' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Complete 2 Tasks' })).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText('What Happened'), { target: { value: 'Called both buyers' } })
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Recorded An Update' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close Task' }))

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1))
    expect(
      (screen.getByRole('checkbox', { name: 'Select BK-0040 · Second Task', hidden: true }) as HTMLButtonElement)
        .disabled
    ).toBe(true)
    expect((screen.getByRole('button', { name: 'Clear Selection', hidden: true }) as HTMLButtonElement).disabled).toBe(
      true
    )

    resolveFirst(true)
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(2))
    expect(onComplete).toHaveBeenNthCalledWith(1, t1, { result: 'Called both buyers' })
    expect(onComplete).toHaveBeenNthCalledWith(2, t2, { result: 'Called both buyers' })
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected tasks actions' })).toBeNull())
    expect(document.activeElement).toBe(document.getElementById('today-tasks-heading'))
  })

  it('focuses the next surviving checkbox after completing an earlier task', async () => {
    const onComplete = vi.fn(async () => true)
    const t1 = task({ id: 'TASK-1', title: 'First Task', dueOn: '2026-09-18' })
    const t2 = task({ id: 'TASK-2', bookingId: 'BK-0040', title: 'Second Task', dueOn: '2026-09-19' })
    renderTasks([t1, t2], onComplete)

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9001 · First Task' }))
    fireEvent.click(screen.getByRole('button', { name: 'Complete Tasks' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('What Happened'), { target: { value: 'Done' } })
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Recorded An Update' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close Task' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Select BK-0040 · Second Task' }))
  })

  it('stops on a failed middle task of three, leaves the third untouched and keeps both selected', async () => {
    const onComplete = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const t1 = task({ id: 'TASK-1', title: 'First Task', dueOn: '2026-09-18' })
    const t2 = task({ id: 'TASK-2', bookingId: 'BK-0040', title: 'Second Task', dueOn: '2026-09-19' })
    const t3 = task({ id: 'TASK-3', bookingId: 'BK-0041', title: 'Third Task', dueOn: '2026-09-20' })
    renderTasks([t1, t2, t3], onComplete)

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9001 · First Task' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0040 · Second Task' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0041 · Third Task' }))
    fireEvent.click(screen.getByRole('button', { name: 'Complete Tasks' }))

    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('What Happened'), { target: { value: 'Follow up done' } })
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Recorded An Update' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close Task' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('Closed 1 task; 2 not closed.'))
    expect(onComplete).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('task-row-TASK-1').getAttribute('data-state')).toBeNull()
    expect(screen.getByTestId('task-row-TASK-2').getAttribute('data-state')).toBe('selected')
    expect(screen.getByTestId('task-row-TASK-3').getAttribute('data-state')).toBe('selected')
  })

  it('refreshes and asks the user to check on an ambiguous timeout error', async () => {
    const onComplete = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(new ApiError('Took Too Long, Try Again.', null))
    const onRefresh = vi.fn().mockResolvedValue(undefined)
    const t1 = task({ id: 'TASK-1', title: 'First Task', dueOn: '2026-09-18' })
    const t2 = task({ id: 'TASK-2', bookingId: 'BK-0040', title: 'Second Task', dueOn: '2026-09-19' })
    const t3 = task({ id: 'TASK-3', bookingId: 'BK-0041', title: 'Third Task', dueOn: '2026-09-20' })
    renderTasks([t1, t2, t3], onComplete, 'sales-nurul-aina', { onRefresh })

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9001 · First Task' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0040 · Second Task' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0041 · Third Task' }))
    fireEvent.click(screen.getByRole('button', { name: 'Complete Tasks' }))

    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('What Happened'), { target: { value: 'Follow up done' } })
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Recorded An Update' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close Task' }))

    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(notify.error).toHaveBeenCalledWith(
      'Closed 1 task; the last one may or may not have gone through, and 1 not tried. Check it before trying again.'
    )
    expect(screen.getByTestId('task-row-TASK-1').getAttribute('data-state')).toBeNull()
    expect(screen.getByTestId('task-row-TASK-2').getAttribute('data-state')).toBe('selected')
    expect(screen.getByTestId('task-row-TASK-3').getAttribute('data-state')).toBe('selected')
  })

  it('does not reopen Complete Tasks for another task after the open dialog task is refreshed away', () => {
    const profile = profileFor('sales-nurul-aina')!
    const t1 = task({ id: 'TASK-1', title: 'First Task', dueOn: '2026-09-18' })
    const t2 = task({ id: 'TASK-2', bookingId: 'BK-0040', title: 'Second Task', dueOn: '2026-09-19' })
    const onComplete = vi.fn(async () => true)
    const view = render(
      <MemoryRouter initialEntries={['/']}>
        <YourTasks
          mine={[t1, t2]}
          everyone={[t1, t2]}
          mineOnly
          onMineOnly={vi.fn()}
          profile={profile}
          referenceDate="2026-09-18"
          completing={new Set()}
          onComplete={onComplete}
        />
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-9001 · First Task' }))
    fireEvent.click(screen.getByRole('button', { name: 'Complete Tasks' }))
    expect(screen.getByRole('dialog')).toBeTruthy()

    view.rerender(
      <MemoryRouter initialEntries={['/']}>
        <YourTasks
          mine={[t2]}
          everyone={[t2]}
          mineOnly
          onMineOnly={vi.fn()}
          profile={profile}
          referenceDate="2026-09-18"
          completing={new Set()}
          onComplete={onComplete}
        />
      </MemoryRouter>
    )
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0040 · Second Task' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('pages 16 tasks at 15 per page with the bar', () => {
    const tasks = Array.from({ length: 16 }, (_, i) =>
      task({ id: `TASK-${String(i + 1).padStart(2, '0')}`, title: `Task ${String(i + 1).padStart(2, '0')}` })
    )
    renderTasks(
      tasks,
      vi.fn(async () => true)
    )

    expect(screen.getAllByTestId(/task-row-/)).toHaveLength(15)
    expect(screen.getByText('Showing 1 To 15 Of 16')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next Page' }))
    expect(screen.getAllByTestId(/task-row-/)).toHaveLength(1)
    expect(screen.getByText('Showing 16 To 16 Of 16')).toBeTruthy()
  })

  it('expands a row to show Booking, Due, Owner, Created, blockers and Open Case', () => {
    const b = makeBooking('BK-9001')
    const c = stalledCase('BK-9001', { stallReasons: ['Application Undecided For 10 Working Days'] })
    const t = task({ id: 'TASK-1' })
    const t2 = task({ id: 'TASK-2', bookingId: 'BK-UNKNOWN', title: 'Orphan Task' })
    renderTasks(
      [t, t2],
      vi.fn(async () => true),
      'sales-nurul-aina',
      {
        bookings: new Map([[b.id, b]]),
        cases: new Map([[c.bookingId, c]])
      }
    )

    const firstRow = screen.getByTestId('task-row-TASK-1')
    fireEvent.click(within(firstRow).getByRole('button', { name: `Details For A-12-03 · ${t.title}` }))
    for (const label of ['Booking', 'Due', 'Owner', 'Created', 'Blockers', 'Next Step']) {
      expect(within(firstRow).getByText(label)).toBeTruthy()
    }
    expect(within(firstRow).getByText('Application Undecided For 10 Working Days')).toBeTruthy()
    expect(within(firstRow).getByRole('link', { name: 'Open Case' }).getAttribute('href')).toBe('/bookings/BK-9001')

    const unknownRow = screen.getByTestId('task-row-TASK-2')
    fireEvent.click(within(unknownRow).getByRole('button', { name: 'Details For BK-UNKNOWN · Orphan Task' }))
    expect(within(unknownRow).getByText('No Blocker Recorded')).toBeTruthy()
  })
})
