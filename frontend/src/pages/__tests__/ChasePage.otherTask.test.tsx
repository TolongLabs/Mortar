import { render, screen, within } from '@testing-library/react'
import { ThemeProvider } from '@/hooks/useTheme'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseSummary, Snapshot, Task } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { nextAction, snapshot, stalledCase } from './mockSnapshot'

// A29 (#75 suggestion 29): an open task for a different step no longer replaces Create Task
// on Today's chase card (and no longer hides the No Update pill).
Element.prototype.scrollIntoView = vi.fn()

let SNAP: Snapshot
let CASES: CaseSummary[]

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: vi.fn() }),
  useCases: () => CASES
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  fetchTellContext: vi.fn(async () => ({ offers: {}, bankers: {} })),
  postTask: vi.fn(),
  updateTask: vi.fn(),
  fetchNextAction: vi.fn(),
  postEvent: vi.fn(),
  postApplication: vi.fn()
}))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}))

import { ChasePage } from '@/pages/ChasePage'

/** BK-0040's step is chase_banker for the loan desk; this task is a different step on a different desk. */
const OTHER_STEP_TASK: Task = {
  id: 'TASK-OTHER',
  bookingId: 'BK-0040',
  action: 'request_document',
  title: 'Ask For The Missing Document',
  ownerRole: 'sales_admin',
  ownerName: 'Nurul Aina',
  dueOn: '2026-09-20',
  status: 'open',
  origin: 'staff',
  createdAt: '2026-09-16T00:00:00+08:00',
  completedAt: null
}

function renderChase() {
  return render(
    <MemoryRouter initialEntries={['/chase?view=all']}>
      <ThemeProvider>
        <PersonaProvider>
          <ChasePage />
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}

describe('ChasePage with a task for a different step (A29)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    SNAP = snapshot({
      tasks: [OTHER_STEP_TASK],
      nextActions: [nextAction('BK-0040', 'chase_banker', 'loan_admin', 1.95)]
    })
    CASES = [
      stalledCase('BK-9001', { applications: [{ id: 'APP-1', bank: 'Crestline Bank', status: 'submitted' }] }),
      stalledCase('BK-0040', {
        daysSinceEvidence: 12,
        applications: [{ id: 'APP-2', bank: 'Crestline Bank', status: 'submitted' }],
        stallReasons: ['Application Undecided For 10 Working Days']
      })
    ]
  })

  it('still offers selection and shows other tasks open as words for the current step', () => {
    renderChase()
    const card = screen.getByTestId('chase-card-BK-0040')
    expect(within(card).getByRole('checkbox', { name: /^Select A-15-05/ })).toBeTruthy()
    expect(within(card).getByText('1 Other Task Open')).toBeTruthy()
    expect(within(card).queryByRole('button', { name: /^Create Task/ })).toBeNull()
    expect(within(card).queryByText('Task Open')).toBeNull()
  })

  it('keeps the No Update pill, since the open task does not cover the current step', () => {
    renderChase()
    const card = screen.getByTestId('chase-card-BK-0040')
    expect(within(card).getByText(/^No Update \d+ Days/)).toBeTruthy()
  })

  it('leaves a booking with no open task selectable as before', () => {
    renderChase()
    const card = screen.getByTestId('chase-card-BK-9001')
    expect(within(card).getByRole('checkbox', { name: /^Select / })).toBeTruthy()
    expect(within(card).queryByRole('button', { name: /^Create Task/ })).toBeNull()
  })
})
