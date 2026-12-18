/**
 * AC-A33: Today lists a live booking with an unreviewed Mortar AI reading even before a stall rule
 * fires, marks it `N Reading(s) To Review`, and keeps the stalled figures about stalled bookings only.
 */
import { cleanup, render, screen, within } from '@testing-library/react'
import { ThemeProvider } from '@/hooks/useTheme'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseSummary, Snapshot } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { booking, snapshot, stalledCase } from './mockSnapshot'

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
vi.mock('@/components/ui/toastConfig', () => ({ notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

import { ChasePage } from '@/pages/ChasePage'

const message = (id: string, bookingId: string) => ({
  id,
  bookingId,
  senderRole: 'buyer' as const,
  senderName: 'Test Buyer',
  language: 'en' as const,
  sentAt: '2026-09-17T10:00:00+08:00',
  body: 'I emailed my payslip this morning.',
  origin: 'live' as const
})
const reading = (
  id: string,
  bookingId: string,
  messageId: string,
  status: 'provisional' | 'confirmed' = 'provisional'
) => ({
  id,
  bookingId,
  applicationId: null,
  track: 'sales' as const,
  kind: 'documents_received' as const,
  occurredAt: '2026-09-17T10:05:00+08:00',
  recordedAt: '2026-09-17T10:05:00+08:00',
  reportedBy: 'Jev',
  verifiedBy: null,
  status,
  source: 'jev' as const,
  messageId,
  document: 'payslip' as const,
  note: null
})

const extraction = (messageId: string) => ({
  messageId,
  event: { value: 'documents_received' as const, probabilities: { documents_received: 0.98 }, confidence: 0.98 },
  document: { value: 'payslip' as const, probabilities: { payslip: 0.97 }, confidence: 0.9 },
  owner: { value: 'loan_admin' as const, probabilities: { loan_admin: 0.9 }, confidence: 0.88 },
  withdrawalRisk: 0.04,
  needsAction: 0.3,
  meta: { source: 'cache' as const, stale: false, latencyMs: null }
})

function renderPage() {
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

describe('ChasePage readings to review', () => {
  beforeEach(() => {
    cleanup()
    window.localStorage.clear()
    SNAP = snapshot({
      bookings: [
        booking('BK-9001'),
        booking('BK-0040', { unit: 'A-15-05' }),
        booking('BK-0041', { unit: 'A-16-05' }),
        booking('BK-0042', { unit: 'A-17-05' })
      ],
      extractions: [extraction('MSG-1'), extraction('MSG-2'), extraction('MSG-3')],
      messages: [message('MSG-1', 'BK-9001'), message('MSG-2', 'BK-0041'), message('MSG-3', 'BK-0042')],
      events: [
        reading('EV-1', 'BK-9001', 'MSG-1'),
        reading('EV-2', 'BK-0041', 'MSG-2'),
        // Already confirmed: nothing left to review.
        reading('EV-3', 'BK-0042', 'MSG-3', 'confirmed')
      ]
    })
    CASES = [
      stalledCase('BK-9001'),
      stalledCase('BK-0040'),
      // Not stalled: fresh update, but a reading waits for a person.
      stalledCase('BK-0041', { daysSinceEvidence: 1, stallReasons: [] }),
      stalledCase('BK-0042', { daysSinceEvidence: 1, stallReasons: [] })
    ]
  })

  it('marks a stalled booking with a pending reading', () => {
    renderPage()
    const row = screen.getByTestId('chase-card-BK-9001')
    expect(
      within(row)
        .getByRole('link', { name: /1 Reading To Review/ })
        .getAttribute('href')
    ).toBe('/bookings/BK-9001?view=messages')
    expect(within(screen.getByTestId('chase-card-BK-0040')).queryByText(/To Review/)).toBeNull()
  })

  it('lists a non-stalled booking whose reading is unreviewed, and only that one', () => {
    renderPage()
    const row = screen.getByTestId('chase-card-BK-0041')
    expect(
      within(row)
        .getByRole('link', { name: /1 Reading To Review/ })
        .getAttribute('href')
    ).toBe('/bookings/BK-0041?view=messages')
    // A reviewed reading and a quiet booking stay off Today.
    expect(screen.queryByTestId('chase-card-BK-0042')).toBeNull()
  })

  it('keeps the stalled figure about stalled bookings only', () => {
    renderPage()
    const figures = screen.getByRole('region', { name: "Today's figures" })
    expect(within(figures).getByText('Stalled Bookings')).toBeTruthy()
    // BK-9001 and BK-0040 stall; BK-0041 is listed for review but is not stalled.
    expect(within(figures).getByText('2')).toBeTruthy()
  })
})
