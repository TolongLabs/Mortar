import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { summarizeCases, type Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { ChasePage } from '../ChasePage'
import { booking, snapshot } from './mockSnapshot'

Element.prototype.scrollIntoView = vi.fn()

let data: Snapshot

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: data, loading: false, error: null, refresh: vi.fn() }),
  useCases: () => summarizeCases(data, data.meta.referenceDate)
}))
vi.mock('@/lib/api', () => ({ postTask: vi.fn().mockResolvedValue({}), fetchNextAction: vi.fn() }))

describe('A flag sent from the case page on a case that is not overdue (A40)', () => {
  beforeEach(() => {
    localStorage.setItem('mortar.profile', 'manager')
    const row = booking('BK-9001', { bookingDate: '2026-09-17' })
    data = snapshot({
      bookings: [row],
      events: [
        {
          id: 'EV-1',
          bookingId: row.id,
          applicationId: null,
          track: 'sales',
          kind: 'booked',
          occurredAt: '2026-09-17T09:00:00+08:00',
          recordedAt: '2026-09-17T09:00:00+08:00',
          reportedBy: 'Test',
          verifiedBy: 'Test',
          status: 'confirmed',
          source: 'staff',
          messageId: null,
          document: null,
          note: null
        }
      ],
      tasks: [
        {
          id: 'TASK-1',
          bookingId: row.id,
          action: 'request_document',
          title: 'Collect Documents',
          ownerRole: 'loan_admin',
          ownerName: 'Tan Mei Ling',
          dueOn: '2026-09-18',
          status: 'open',
          origin: 'staff',
          createdAt: '2026-09-18T09:00:00+08:00',
          completedAt: null,
          managerFlaggedBy: 'Robert Khoo'
        }
      ]
    })
  })

  it('appears under Follow-Ups, awaiting a reply, without adding to the Overdue Cases figure', () => {
    render(
      <MemoryRouter initialEntries={['/chase?view=all']}>
        <ThemeProvider>
          <PersonaProvider>
            <ChasePage />
          </PersonaProvider>
        </ThemeProvider>
      </MemoryRouter>
    )
    const figures = screen.getByRole('region', { name: "Today's figures" })
    expect(within(figures).getByText('Overdue Cases').closest('div')!.parentElement!.textContent).toMatch(
      /Overdue Cases\s*0/
    )

    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Follow-Ups/ }))
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    expect(within(sent).getByText('Awaiting Reply')).toBeTruthy()
    expect(within(sent).getByRole('button', { name: /Quick View .*BK-9001/ })).toBeTruthy()
  })
})
