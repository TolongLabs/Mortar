/** The first view's Waiting For Your Check: readings matched to bookings, incoming banker emails among them. */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { profileFor, type Snapshot } from '@mortar/core'
import type { Brief } from '@/lib/api'
import { TodayCards } from '../QueueCards'
import { usePanePrefs, useSidePane } from '../SidePane'
import { useToday, type TodayRow } from '../useToday'
import { practiceProject, practiceSnapshotFor, STORY_BOOKING } from '@/tour/story/practiceCopy'

const mocks = vi.hoisted(() => ({ snapshot: null as unknown }))

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: mocks.snapshot, loading: false, error: null, refresh: async () => {} })
}))

const project = practiceProject('2026-12-17')
const onRow = vi.fn<(row: TodayRow) => void>()
const card = () => screen.queryByRole('region', { name: 'Waiting For Your Check' })

function Cards({ snapshot, ready }: { snapshot: Snapshot; ready: Brief['ready'] }) {
  const today = useToday(
    { brief: { ready, first: true, rows: [] }, failed: false, retry: () => {} },
    { actions: [], tasks: [], bookings: new Map(snapshot.bookings.map((b) => [b.id, b])) }
  )
  const pane = useSidePane(usePanePrefs(), { beside: false, preferred: true })
  return <TodayCards today={today} pane={pane} onRow={onRow} />
}

function show(snapshot: Snapshot, ready: Brief['ready'] = []) {
  mocks.snapshot = snapshot
  render(
    <MemoryRouter>
      <Cards snapshot={snapshot} ready={ready} />
    </MemoryRouter>
  )
}

describe('Waiting For Your Check', () => {
  const bankAsks = practiceSnapshotFor(project, 'bank-asks', profileFor('loan-tan-mei-ling')!)
  const other = bankAsks.bookings.find((b) => b.id !== STORY_BOOKING)!
  const email = { bookingId: other.id, sentence: 'All in.', bank: 'Apex Bank', banks: 1, email: null, notAttached: [] }

  beforeEach(() => onRow.mockClear())

  it('shows the matched banker email on one line, and a press asks about that reading', () => {
    show(bankAsks)
    const row = within(card()!).getByRole('button', { name: /^Review Reading/ })
    expect(row.textContent).toBe('Review Reading: Lim Wei Keat · B-15-08Documents Requested')
    expect(row.title).toMatch(/^Kelvin Teo · Email · .*Payslip/)
    expect(row.closest('a')).toBeNull()
    fireEvent.click(row)
    expect(onRow).toHaveBeenCalledTimes(1)
    expect(onRow.mock.calls[0]![0]).toMatchObject({
      bookingId: STORY_BOOKING,
      question: 'What did Kelvin Teo send us about Lim Wei Keat?',
      about: { kind: 'reading', bookingId: STORY_BOOKING, eventId: 'EV-9004-asked' }
    })
  })

  it('puts the bank emails that are ready before the readings, and keeps the tour’s mark on the reading', () => {
    show(bankAsks, [email])
    const rows = within(card()!).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]!).getByRole('button').textContent).toMatch(/^Check Bank Email/)
    expect(within(rows[1]!).getByRole('button').getAttribute('data-tour')).toBe('ai-review-reading')
  })

  it('hides the card when nothing awaits a check', () => {
    show(practiceSnapshotFor(project, 'signed', profileFor('sales-nurul-aina')!))
    expect(card()).toBeNull()
    expect(screen.getByRole('region', { name: 'Needs You Today' })).toBeTruthy()
  })
})
