import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseEvent, CaseSummary, Snapshot } from '@mortar/core'
import { booking, snapshot, stalledCase } from './mockSnapshot'
import { postEvent } from '@/lib/api'

// Reference date in mockSnapshot is 2026-09-18. "Passed" means strictly before it.
const appointmentFor = (bookingId: string, date: string): CaseEvent => ({
  id: `EV-${bookingId}`,
  bookingId,
  applicationId: null,
  track: 'legal',
  kind: 'spa_appointment_set',
  occurredAt: '2026-08-28T10:00:00+08:00',
  recordedAt: '2026-08-28T10:05:00+08:00',
  reportedBy: 'Fixture',
  verifiedBy: 'Nurul Aina',
  status: 'confirmed',
  source: 'generator',
  messageId: null,
  document: null,
  note: `Appointment On ${date}`
})

// Longest wait first would be: UP-LONG (90 d), MISSED-NEW (40), MISSED-OLD (10), TODAY (5).
const SNAP: Snapshot = snapshot({
  bookings: [
    booking('BK-UPLONG', { unit: 'A-01-01', priceRm: 500000 }),
    booking('BK-MISSNEW', { unit: 'A-01-02', priceRm: 500000 }),
    booking('BK-MISSOLD', { unit: 'A-01-03', priceRm: 500000 }),
    booking('BK-TODAY', { unit: 'A-01-04', priceRm: 500000 })
  ],
  events: [
    appointmentFor('BK-UPLONG', '2026-10-30'),
    appointmentFor('BK-MISSNEW', '2026-09-10'),
    appointmentFor('BK-MISSOLD', '2026-08-01'),
    // On the reference date itself: not yet passed.
    appointmentFor('BK-TODAY', '2026-09-18')
  ]
})

const CASES: CaseSummary[] = [
  stalledCase('BK-UPLONG', { stage: 'lo_issued', daysSinceLoIssued: 90, daysSinceSpaSet: 3, stallReasons: [] }),
  stalledCase('BK-MISSNEW', { stage: 'lo_issued', daysSinceLoIssued: 40, daysSinceSpaSet: 20, stallReasons: [] }),
  stalledCase('BK-MISSOLD', { stage: 'lo_issued', daysSinceLoIssued: 10, daysSinceSpaSet: 40, stallReasons: [] }),
  stalledCase('BK-TODAY', { stage: 'lo_issued', daysSinceLoIssued: 5, daysSinceSpaSet: 1, stallReasons: [] })
]

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: vi.fn() }),
  useCases: () => CASES
}))
vi.mock('@/lib/persona', () => ({ usePersona: () => ({ persona: 'legal-admin' }), usePageNumeral: () => '02' }))
vi.mock('@/lib/api', () => ({
  postEvent: vi.fn(async () => ({})),
  postApplication: vi.fn(async () => ({}))
}))
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

import { LegalPage } from '@/pages/LegalPage'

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
Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

const renderPage = () =>
  render(
    <MemoryRouter>
      <LegalPage />
    </MemoryRouter>
  )

/** Booking ids in the Appointment Set, Not Signed section, top to bottom. */
const signedSectionIds = () => {
  const section = document.querySelector('[data-tour="legal-appointment-set"]')!
  return within(section as HTMLElement)
    .getAllByRole('row', { name: /Open Booking/ })
    .map((r) => within(r).getByRole('link', { name: /Open Booking/ }).lastElementChild?.textContent)
}

describe('LegalPage missed appointments (A37)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists missed appointments first, oldest missed date first, then upcoming by longest wait', () => {
    renderPage()
    expect(screen.getByText('4 Bookings With A Signing Date. 2 Dates Have Already Passed.')).toBeTruthy()
    expect(signedSectionIds()).toEqual(['BK-MISSOLD', 'BK-MISSNEW', 'BK-UPLONG', 'BK-TODAY'])
  })

  it('does not treat an appointment on the reference date as missed', () => {
    renderPage()
    const today = screen.getByRole('row', { name: /BK-TODAY/ })
    expect(within(today).queryByText(/Was On/)).toBeNull()
    expect(within(today).getByText('18 Sep 2026').className).not.toContain('text-v2-danger-fg')
    expect(within(today).queryByRole('button')).toBeNull()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-TODAY' }))
    const signingButton = screen.getByRole('button', { name: 'Record Signing' })
    expect(signingButton.className).toContain('text-v2-on-primary')
    expect(signingButton.className).not.toContain('bg-primary')
  })

  it('offers Reschedule and Record Signing on the island for any Appointment Set row with no row buttons', () => {
    renderPage()
    const tbody = document.querySelector('[data-tour="legal-appointment-set"] tbody')!
    expect(within(tbody as HTMLElement).queryAllByRole('button')).toHaveLength(0)

    for (const id of ['BK-MISSOLD', 'BK-MISSNEW', 'BK-UPLONG', 'BK-TODAY'] as const) {
      fireEvent.click(screen.getByRole('checkbox', { name: `Select ${id}` }))
      const island = screen.getByRole('region', { name: 'Selected bookings actions' })
      const reschedule = within(island).getByRole('button', { name: 'Reschedule' }) as HTMLButtonElement
      const signing = within(island).getByRole('button', { name: 'Record Signing' }) as HTMLButtonElement
      expect(reschedule.disabled).toBe(false)
      expect(signing.disabled).toBe(false)
      expect(reschedule.className).toContain('text-v2-on-primary')
      expect(signing.className).toContain('text-v2-on-primary')
      expect(reschedule.className).not.toContain('bg-primary')
      expect(signing.className).not.toContain('bg-primary')
      fireEvent.click(within(island).getByRole('button', { name: 'Clear Selection' }))
    }
  })

  it('marks missed appointments as Was On before upcoming dates and keeps both actions on the island', () => {
    renderPage()
    const missed = screen.getByRole('row', { name: /BK-MISSOLD/ })
    const upcoming = screen.getByRole('row', { name: /BK-UPLONG/ })
    expect(within(missed).getByText('Was On 1 Aug 2026').className).toContain('text-v2-danger-fg')
    expect(within(upcoming).getByText('30 Oct 2026').className).not.toContain('text-v2-danger-fg')

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-MISSOLD' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-UPLONG' }))
    const island = screen.getByRole('region', { name: 'Selected bookings actions' })
    expect((within(island).getByRole('button', { name: 'Reschedule' }) as HTMLButtonElement).disabled).toBe(false)
    expect((within(island).getByRole('button', { name: 'Record Signing' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('opens Reschedule preset to SPA Appointment Set from the island and posts an appointment, never a signing', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-MISSOLD' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Reschedule The SPA Appointment')).toBeTruthy()
    expect(within(dialog).getByText('BK-MISSOLD · A-01-03 · Raymond Tan Wei Hong')).toBeTruthy()
    // The Legal dialog locks the update to the action chosen: it is shown, never a chooser.
    expect(within(dialog).queryByRole('combobox', { name: 'What Happened' })).toBeNull()
    expect(within(dialog).getByText('SPA Appointment Set')).toBeTruthy()

    fireEvent.click(within(dialog).getByLabelText('Appointment Date', { selector: 'button' }))
    fireEvent.click(await within(dialog).findByLabelText('Monday, September 21st, 2026'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({ bookingId: 'BK-MISSOLD', track: 'legal', kind: 'spa_appointment_set' })
      )
    )
    expect(vi.mocked(postEvent)).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'spa_signed' }))
  })

  it('switches the dialog preset when Record Signing follows Reschedule on the same booking', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-MISSOLD' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
    let dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Reschedule The SPA Appointment')).toBeTruthy()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Record Signing' }))
    dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Record The SPA Signing')).toBeTruthy()
    expect(within(dialog).getByText('BK-MISSOLD · A-01-03 · Raymond Tan Wei Hong')).toBeTruthy()
    // The Legal dialog locks the update to the action chosen: it is shown, never a chooser.
    expect(within(dialog).queryByRole('combobox', { name: 'What Happened' })).toBeNull()
    expect(within(dialog).getByText('SPA Signed')).toBeTruthy()
  })
})
