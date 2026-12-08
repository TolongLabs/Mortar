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
vi.mock('@/lib/persona', () => ({ usePersona: () => ({ persona: 'legal-admin' }) }))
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
    .map((r) => within(r).getAllByRole('cell')[1].textContent)
}

describe('LegalPage missed appointments (A37)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists missed appointments first, oldest missed date first, then upcoming by longest wait', () => {
    renderPage()
    expect(signedSectionIds()).toEqual(['BK-MISSOLD', 'BK-MISSNEW', 'BK-UPLONG', 'BK-TODAY'])
  })

  it('does not treat an appointment on the reference date as missed', () => {
    renderPage()
    const today = screen.getByRole('row', { name: /BK-TODAY/ })
    expect(within(today).queryByText(/Was On/)).toBeNull()
    expect(within(today).getByText('18 Sep 2026').className).not.toContain('text-status-danger-fg')
    const leadingButton = within(today).getByRole('button', { name: 'Record Signing' })
    expect(leadingButton.className).toContain('border-input')
    expect(leadingButton.className).not.toContain('bg-primary')
  })

  it('offers Reschedule and Record Signing on every Appointment Set row, with the second action in More Actions', async () => {
    renderPage()
    for (const [id, leading, secondary] of [
      ['BK-MISSOLD', 'Reschedule', 'Record Signing'],
      ['BK-MISSNEW', 'Reschedule', 'Record Signing'],
      ['BK-UPLONG', 'Record Signing', 'Reschedule'],
      ['BK-TODAY', 'Record Signing', 'Reschedule']
    ] as const) {
      const row = screen.getByRole('row', { name: new RegExp(id) })
      const leadingButton = within(row).getByRole('button', { name: leading })
      expect(leadingButton).toBeTruthy()
      expect(leadingButton.className).toContain('border-input')
      expect(leadingButton.className).not.toContain('bg-primary')
      expect(within(row).queryByRole('button', { name: secondary })).toBeNull()
      fireEvent.keyDown(within(row).getByRole('button', { name: `More Actions For ${id}` }), { key: 'ArrowDown' })
      const menu = await screen.findByRole('menu')
      expect(within(menu).getByRole('menuitem', { name: secondary })).toBeTruthy()
      fireEvent.keyDown(menu, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    }
    expect(screen.getAllByRole('button', { name: 'Reschedule' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Record Signing' })).toHaveLength(2)
  })

  it('leads with Reschedule on a missed row and with Record Signing on an upcoming one', async () => {
    renderPage()
    const actionsFor = async (id: string) => {
      const row = screen.getByRole('row', { name: new RegExp(id) })
      const leading = within(row).getByRole('button', { name: /^(Reschedule|Record Signing)$/ }).textContent
      fireEvent.keyDown(within(row).getByRole('button', { name: `More Actions For ${id}` }), { key: 'ArrowDown' })
      const menu = await screen.findByRole('menu')
      const secondary = within(menu).getByRole('menuitem', { name: /^(Reschedule|Record Signing)$/ }).textContent
      fireEvent.keyDown(menu, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
      return [leading, secondary]
    }
    expect(await actionsFor('BK-MISSOLD')).toEqual(['Reschedule', 'Record Signing'])
    expect(await actionsFor('BK-UPLONG')).toEqual(['Record Signing', 'Reschedule'])
  })

  it('opens Reschedule preset to SPA Appointment Set and posts an appointment, never a signing', async () => {
    renderPage()
    const row = screen.getByRole('row', { name: /BK-MISSOLD/ })
    fireEvent.click(within(row).getByRole('button', { name: 'Reschedule' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Reschedule The SPA Appointment')).toBeTruthy()
    expect(within(dialog).getByRole('combobox', { name: 'What Happened' }).textContent).toContain('SPA Appointment Set')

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
    const row = () => screen.getByRole('row', { name: /BK-MISSOLD/ })
    fireEvent.click(within(row()).getByRole('button', { name: 'Reschedule' }))
    let dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Reschedule The SPA Appointment')).toBeTruthy()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.keyDown(within(row()).getByRole('button', { name: 'More Actions For BK-MISSOLD' }), {
      key: 'ArrowDown'
    })
    const menu = await screen.findByRole('menu')
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Record Signing' }))
    dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Record The SPA Signing')).toBeTruthy()
    expect(within(dialog).getByRole('combobox', { name: 'What Happened' }).textContent).toContain('SPA Signed')
  })
})
