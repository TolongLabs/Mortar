/** QueueCards shows waiting readings matched to bookings, including incoming banker emails. */
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { profileFor } from '@mortar/core'
import { QueueCards } from '../QueueCards'
import { practiceProject, practiceSnapshotFor, STORY_BOOKING } from '@/tour/story/practiceCopy'

const mocks = vi.hoisted(() => ({ snapshot: null as unknown }))

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: mocks.snapshot, loading: false, error: null, refresh: async () => {} })
}))

const project = practiceProject('2026-12-17')

describe('QueueCards waiting readings', () => {
  it('shows the matched banker email on Mei Ling’s Today with a Review Reading link', () => {
    const snap = practiceSnapshotFor(project, 'bank-asks', profileFor('loan-tan-mei-ling')!)
    mocks.snapshot = snap
    render(
      <MemoryRouter>
        <QueueCards
          brief={{ brief: { ready: [], first: true, rows: [] }, failed: false, retry: () => {} }}
          queue={{ actions: [], tasks: [], bookings: new Map(snap.bookings.map((b) => [b.id, b])) }}
        />
      </MemoryRouter>
    )
    const region = screen.getByRole('region', { name: 'Waiting For Your Check' })
    expect(within(region).getByText(/Kelvin Teo/)).toBeTruthy()
    expect(within(region).getByText(/Email/)).toBeTruthy()
    expect(within(region).getAllByText(/Lim Wei Keat/).length).toBeGreaterThan(0)
    expect(within(region).getAllByText(/payslip/i).length).toBeGreaterThan(0)
    const link = within(region).getByRole('link', { name: 'Review Reading' })
    expect(link.getAttribute('href')).toBe(`/bookings/${STORY_BOOKING}?view=messages`)
  })

  it('hides the card when no reading awaits review', () => {
    const snap = practiceSnapshotFor(project, 'signed', profileFor('sales-nurul-aina')!)
    mocks.snapshot = snap
    render(
      <MemoryRouter>
        <QueueCards
          brief={{ brief: { ready: [], first: true, rows: [] }, failed: false, retry: () => {} }}
          queue={{ actions: [], tasks: [], bookings: new Map(snap.bookings.map((b) => [b.id, b])) }}
        />
      </MemoryRouter>
    )
    expect(screen.queryByRole('region', { name: 'Waiting For Your Check' })).toBeNull()
  })
})
