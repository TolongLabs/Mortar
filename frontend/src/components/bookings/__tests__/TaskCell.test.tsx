import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Task } from '@mortar/core'
import { TaskCell } from '../TaskCell'

// Radix tooltips position with floating-ui, which needs observers jsdom lacks.
for (const observer of ['ResizeObserver', 'IntersectionObserver'] as const) {
  vi.stubGlobal(
    observer,
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
}

const TASK: Task = {
  id: 'TSK-1',
  bookingId: 'BK-0001',
  action: 'request_document',
  title: 'Request Payslip From Buyer',
  ownerRole: 'loan_admin',
  ownerName: 'Aiman Rizal',
  dueOn: '2026-09-20',
  status: 'open',
  origin: 'staff',
  createdAt: '2026-09-16T00:00:00+08:00',
  completedAt: null
}

describe('TaskCell', () => {
  it('gives the Task Open trigger enough padding for a 24px tap target without resizing the pill (issue L10)', () => {
    render(<TaskCell openTask={TASK} />)

    const trigger = screen.getByRole('button', { name: /Task Open:/ })
    // The pill itself stays the spec's 22px; the trigger's own padding, not the
    // pill, gets the clickable area to the 24px accessible tap-target floor.
    expect(trigger.className).toMatch(/\bp-0\.5\b/)
    expect(screen.getByText('Task Open')).toBeTruthy()
  })

  it('shows the empty-value mark and no button when there is no open task', () => {
    render(<TaskCell openTask={null} />)

    expect(screen.getByText('\u2014')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows other open tasks as plain text without a button when no task is open for the current step', () => {
    const { rerender } = render(<TaskCell openTask={null} otherOpen={1} />)

    expect(screen.getByText('1 Other Task Open')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()

    rerender(<TaskCell openTask={null} otherOpen={2} />)

    expect(screen.getByText('2 Other Tasks Open')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
