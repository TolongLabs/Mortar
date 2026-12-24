import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEMO_PROFILES, type CaseSummary, type Snapshot } from '@mortar/core'
import { booking, snapshot, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { OverviewSuggested } from '../Suggested'

afterEach(cleanup)

const PROFILE = DEMO_PROFILES.find((profile) => profile.name === 'Nurul Aina')!

/** One buyer message per booking, read by Mortar AI and not reviewed yet. */
function withReadings(sent: Record<string, string>): Snapshot {
  const ids = Object.keys(sent)
  return snapshot({
    bookings: ids.map((id) => booking(id)),
    messages: ids.map((id) => ({
      id: `MSG-${id}`,
      bookingId: id,
      senderRole: 'buyer',
      senderName: 'Test Buyer',
      language: 'en',
      sentAt: sent[id]!,
      body: 'I am not sure whether to continue.',
      origin: 'live'
    })),
    extractions: ids.map((id) => ({
      messageId: `MSG-${id}`,
      event: { value: 'buyer_hesitant', probabilities: { buyer_hesitant: 0.98 }, confidence: 0.98 },
      document: { value: 'none', probabilities: { none: 1 }, confidence: 1 },
      owner: { value: 'sales', probabilities: { sales: 0.9 }, confidence: 0.9 },
      withdrawalRisk: 0.5,
      needsAction: 0.8,
      meta: { source: 'cache', stale: false, latencyMs: null }
    })),
    events: ids.map((id) => ({
      id: `EV-${id}`,
      bookingId: id,
      applicationId: null,
      track: 'sales',
      kind: 'buyer_hesitant',
      occurredAt: sent[id]!,
      recordedAt: sent[id]!,
      reportedBy: 'Jev',
      verifiedBy: null,
      status: 'provisional',
      source: 'jev',
      messageId: `MSG-${id}`,
      document: null,
      note: null
    }))
  })
}

function show(snap: Snapshot, cases: CaseSummary[]) {
  render(
    <MemoryRouter>
      <OverviewSuggested
        snapshot={snap}
        cases={cases}
        steps={new Map()}
        readings={new Map(cases.map((summary) => [summary.bookingId, 1]))}
        suggestions={new Map()}
        profile={PROFILE}
        onCreate={vi.fn()}
        onChanged={vi.fn()}
      />
    </MemoryRouter>
  )
}

const reviewing = () => screen.getByRole('link', { name: 'Review Reading' }).getAttribute('href')

describe('Suggested readings', () => {
  it('leads with the booking that has gone longest without an update, not the newest message', () => {
    show(
      withReadings({
        'BK-0101': '2026-09-17T18:00:00+08:00',
        'BK-0102': '2026-09-15T09:00:00+08:00',
        'BK-0103': '2026-09-16T09:00:00+08:00'
      }),
      [
        stalledCase('BK-0101', { daysSinceEvidence: 3 }),
        stalledCase('BK-0102', { daysSinceEvidence: 11 }),
        stalledCase('BK-0103', { daysSinceEvidence: 10 })
      ]
    )
    expect(reviewing()).toBe('/bookings/BK-0102?view=messages')
    // One line: what it read, and whose booking.
    expect(screen.getByText('Raymond Tan Wei Hong, A-12-03')).toBeTruthy()
  })

  it('shows the newest message first when two bookings have been quiet equally long', () => {
    show(withReadings({ 'BK-0101': '2026-09-15T09:00:00+08:00', 'BK-0102': '2026-09-17T09:00:00+08:00' }), [
      stalledCase('BK-0101', { daysSinceEvidence: 1 }),
      stalledCase('BK-0102', { daysSinceEvidence: 1 })
    ])
    expect(reviewing()).toBe('/bookings/BK-0102?view=messages')
    expect(screen.queryByText(/No Update For/)).toBeNull()
  })

  it('shows no quiet pill for a booking updated today', () => {
    show(withReadings({ 'BK-0101': '2026-09-18T09:00:00+08:00' }), [stalledCase('BK-0101', { daysSinceEvidence: 0 })])
    expect(reviewing()).toBe('/bookings/BK-0101?view=messages')
    expect(screen.queryByText(/No Update For/)).toBeNull()
  })
})
