import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseEvent, CaseSummary, Snapshot } from '@mortar/core'
import { booking, snapshot, stalledCase } from './mockSnapshot'
import { ApiError, postEvent } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'

const refreshMock = vi.hoisted(() => vi.fn(async () => {}))

const appointmentFor = (bookingId: string, note: string): CaseEvent => ({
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
  note
})

const SNAP: Snapshot = snapshot({
  bookings: [
    booking('BK-0024', { unit: 'A-12-03', priceRm: 820000, legalFirm: 'Kuan & Teh Advocates' }),
    booking('BK-0113', { unit: 'B-04-01', priceRm: 610000, legalFirm: 'Kuan & Teh Advocates' }),
    booking('BK-0500', { unit: 'C-08-02', priceRm: 430000, legalFirm: 'Lim Yap & Associates' }),
    booking('BK-0600', { unit: 'E-01-04', priceRm: 470000, legalFirm: 'Kuan & Teh Advocates' }),
    booking('BK-0900', { unit: 'D-02-02', priceRm: 390000 })
  ],
  events: [
    appointmentFor('BK-0024', 'Appointment On 2026-07-29'),
    // A date still to come, so the row reads as a date rather than as passed.
    appointmentFor('BK-0113', 'Appointment On 2026-10-05')
  ]
})

const CASES: CaseSummary[] = [
  stalledCase('BK-0024', {
    stage: 'lo_issued',
    daysSinceLoIssued: 67,
    daysSinceSpaSet: 57,
    stallReasons: ['SPA Set 57 Days Ago, Still Unsigned']
  }),
  stalledCase('BK-0113', { stage: 'lo_issued', daysSinceLoIssued: 65, daysSinceSpaSet: 12, stallReasons: [] }),
  stalledCase('BK-0500', { stage: 'lo_issued', daysSinceLoIssued: 4, daysSinceSpaSet: null, stallReasons: [] }),
  stalledCase('BK-0600', { stage: 'lo_issued', daysSinceLoIssued: 2, daysSinceSpaSet: null, stallReasons: [] }),
  // Not in the legal waiting room: it must not reach the queue.
  stalledCase('BK-0900', { stage: 'loan_applied' })
]

let currentSnap: Snapshot = SNAP
let currentCases: CaseSummary[] = CASES

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: currentSnap, loading: false, error: null, refresh: refreshMock }),
  useCases: () => currentCases
}))

// The Legal page records under the signed-in persona's own name.
vi.mock('@/lib/persona', () => ({
  usePersona: () => ({ persona: 'legal-admin' })
}))

vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  postEvent: vi.fn(async () => ({})),
  postApplication: vi.fn(async () => ({}))
}))

// The preset dialog opens a real date field: Radix's popover positioning
// stalls jsdom (see inlinePopover), so it opens inline instead.
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

import { LegalPage } from '@/pages/LegalPage'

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
// Radix places the select menu with floating-ui, which needs observers,
// pointer capture and scrolling that jsdom lacks.
Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

function renderPage() {
  return render(
    <MemoryRouter>
      <LegalPage />
    </MemoryRouter>
  )
}

/** The figure rendered in the stat tile carrying `label`. */
const stat = (label: string) => screen.getByText(label).closest('div')!.parentElement!.textContent ?? ''

describe('LegalPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(postEvent)
      .mockReset()
      .mockResolvedValue({} as never)
    currentSnap = SNAP
    currentCases = CASES
    refreshMock.mockReset().mockImplementation(async () => {})
  })

  it('counts only the cases sitting between approval and signing', () => {
    renderPage()
    expect(document.querySelector('[data-tour="legal-header"]')).toBeTruthy()
    expect(document.querySelector('[data-tour="legal-no-appointment"]')).toBeTruthy()
    expect(document.querySelector('[data-tour="legal-appointment-set"]')).toBeTruthy()
    expect(document.querySelector('[data-tour="legal-panel-load"]')).toBeTruthy()
    expect(stat('Awaiting SPA')).toContain('4')
    expect(stat('Past The Threshold')).toContain('1')
    expect(stat('Longest Wait')).toContain('67 d')
  })

  it('lists the waiting cases across the two sections and leaves the loan-stage one out', () => {
    renderPage()
    const rows = screen.getAllByRole('row', { name: /Open Booking/ })
    const ids = rows.map((r) => within(r).getAllByRole('cell')[1].textContent)
    // The no-appointment section comes first on the page, then the set-but-unsigned one.
    expect(ids).toEqual(['BK-0500', 'BK-0600', 'BK-0024', 'BK-0113'])
    expect(ids).not.toContain('BK-0900')
  })

  it('shows a passed appointment as the date it was, and a date still to come as itself', () => {
    renderPage()
    // A set appointment whose date has gone by with nothing signed is the case
    // to chase, so the cell says what happened rather than reading as a plan.
    const passed = within(screen.getByRole('row', { name: /BK-0024/ })).getByText('Was On 29 Jul 2026')
    expect(passed.className).toContain('text-status-danger-fg')
    expect(within(screen.getByRole('row', { name: /BK-0024/ })).queryByText('29 Jul 2026')).toBeNull()

    const upcoming = within(screen.getByRole('row', { name: /BK-0113/ })).getByText('5 Oct 2026')
    expect(upcoming.className).not.toContain('text-status-danger-fg')
  })

  it('carries the appointment date alone, never the note it was written into', () => {
    renderPage()
    // The column header already says SPA Appointment, so repeating it in the
    // cell only ever left less room for the date.
    const appointmentCells = screen
      .getAllByRole('row', { name: /Open Booking/ })
      .map((row) => within(row).getAllByRole('cell')[6].textContent)
    expect(appointmentCells).toEqual(['Not Set', 'Not Set', 'Was On 29 Jul 2026', '5 Oct 2026'])
  })

  it('sizes the columns so no cell text truncates at 1280 or 1440', () => {
    renderPage()
    const table = screen.getAllByRole('columnheader', { name: 'Booking' })[0].closest('table') as HTMLTableElement

    // Every fixed column is declared, and the widths are the ones the longest
    // real cell in each column needs: the slack lands on Buyer rather than
    // truncating somebody else's text.
    const widths = [...table.querySelectorAll('col')].map((col) => parseInt((col as HTMLTableElement).style.width, 10))
    expect(widths).toHaveLength(8)
    expect(widths.slice(0, 3)).toEqual([40, 80, 80])
    expect(widths[4]).toBe(196) // Firm: "Kuan & Teh Advocates", 172px of 14px text
    expect(widths[5]).toBe(116) // Days Since Loan Approved
    expect(widths[6]).toBe(148) // Appointment: "Was On 29 Jul 2026"
    expect(widths[7]).toBe(108) // Value: "RM 778,000"
    expect(widths[4] - 24).toBeGreaterThanOrEqual(172)
    expect(widths[6] - 24).toBeGreaterThanOrEqual(124)
    // The table fits inside the 1150px card width at 1280px, so nothing
    // scrolls sideways at 1280 either.
    expect(parseInt(table.style.minWidth, 10)).toBeLessThanOrEqual(1150)
  })

  it('splits the queue into No Appointment Yet and Appointment Set, Not Signed sections', () => {
    renderPage()
    expect(screen.getByText(/No Appointment Yet \(2\)/)).toBeTruthy()
    expect(screen.getByText(/Appointment Set, Not Signed \(2\)/)).toBeTruthy()
  })

  it('puts each queue table on a solid card surface', () => {
    renderPage()
    const sections = [
      screen.getByText(/No Appointment Yet/).closest('section'),
      screen.getByText(/Appointment Set, Not Signed/).closest('section')
    ]
    for (const section of sections) {
      const table = section?.querySelector('table')
      expect(table).toBeTruthy()
      const surface = table?.closest('[data-slot="table-container"]')?.parentElement
      expect(surface?.className).toContain('bg-card')
      expect(surface?.className).toContain('border-card-border')
      expect(surface?.className).toContain('shadow-card')
    }
  })

  it('renders Days Since Loan Approved column header instead of Days Since LO', () => {
    renderPage()
    expect(screen.getAllByRole('columnheader', { name: 'Days Since Loan Approved' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('columnheader', { name: 'Days Since LO' })).toBeNull()
  })

  it('groups the panel load by firm and refuses to read it as performance', () => {
    renderPage()
    const load = screen.getByRole('columnheader', { name: 'Awaiting' }).closest('table')!
    const firms = within(load)
      .getAllByRole('row')
      .slice(1)
      .map((r) =>
        within(r)
          .getAllByRole('cell')
          .map((c) => c.textContent)
      )
    // Two cases with Kuan & Teh, two with Lim Yap; the median of a pair is
    // their mean.
    expect(firms).toEqual([
      ['Kuan & Teh Advocates', '3', '65 d', 'RM 1.9m'],
      ['Lim Yap & Associates', '1', '4 d', 'RM 430.0k']
    ])
    expect(screen.getByText(/Load, not performance/)).toBeTruthy()
  })

  it('sorts queue by firm ascending, descending, and back to default across clicks', () => {
    renderPage()
    const queueTable = screen.getAllByRole('columnheader', { name: 'Booking' })[0].closest('table')!
    const firmHeader = within(queueTable).getByRole('columnheader', { name: 'Firm' })
    const firmButton = within(firmHeader).getByRole('button', { name: 'Firm' })

    const queueRows = () => within(queueTable).getAllByRole('row', { name: /Open Booking/ })
    const rowIds = () => queueRows().map((r) => within(r).getAllByRole('cell')[1].textContent)
    const firmCells = () => queueRows().map((r) => within(r).getAllByRole('cell')[4].textContent)

    fireEvent.click(firmButton)
    expect(firmHeader.getAttribute('aria-sort')).toBe('ascending')
    expect(firmCells()).toEqual(['Kuan & Teh Advocates', 'Lim Yap & Associates'])
    expect(rowIds()).toEqual(['BK-0600', 'BK-0500'])

    fireEvent.click(firmButton)
    expect(firmHeader.getAttribute('aria-sort')).toBe('descending')
    expect(firmCells()).toEqual(['Lim Yap & Associates', 'Kuan & Teh Advocates'])
    expect(rowIds()).toEqual(['BK-0500', 'BK-0600'])

    fireEvent.click(firmButton)
    expect(firmHeader.getAttribute('aria-sort')).toBe('none')
    expect(rowIds()).toEqual(['BK-0500', 'BK-0600'])
  })

  it('puts queue actions on the island in order with queue-specific availability and no row buttons', async () => {
    renderPage()

    // Neither queue table carries any button inside tbody.
    for (const table of screen.getAllByRole('columnheader', { name: 'Booking' }).map((h) => h.closest('table')!)) {
      expect(within(table.querySelector('tbody')!).queryAllByRole('button')).toHaveLength(0)
      for (const button of within(table).getAllByRole('button')) {
        expect(button.className).not.toContain('bg-primary')
      }
    }

    // Selecting a No Appointment Yet row enables Record Appointment and disables signing/reschedule.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    const island = screen.getByRole('region', { name: 'Selected bookings actions' })
    const buttons = within(island).getAllByRole('button')
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      'Record Appointment',
      'Record Signing',
      'Reschedule',
      'Export To Excel',
      'Clear Selection'
    ])
    for (const button of buttons.slice(0, 4)) {
      expect(button.className).toContain('border-input')
      expect(button.className).not.toContain('bg-primary')
    }
    expect((within(island).getByRole('button', { name: 'Record Appointment' }) as HTMLButtonElement).disabled).toBe(
      false
    )
    const signingBtn = within(island).getByRole('button', { name: 'Record Signing' }) as HTMLButtonElement
    expect(signingBtn.disabled).toBe(true)
    expect((within(island).getByRole('button', { name: 'Reschedule' }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.focus(signingBtn.parentElement!)
    expect(await screen.findByRole('tooltip')).toHaveProperty(
      'textContent',
      'Only For Bookings With An Appointment Set'
    )

    // Switching to an Appointment Set row flips which actions are enabled.
    fireEvent.click(screen.getByRole('button', { name: 'Clear Selection' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0024' }))
    const updatedIsland = screen.getByRole('region', { name: 'Selected bookings actions' })
    const apptBtn = within(updatedIsland).getByRole('button', { name: 'Record Appointment' }) as HTMLButtonElement
    expect(apptBtn.disabled).toBe(true)
    expect((within(updatedIsland).getByRole('button', { name: 'Record Signing' }) as HTMLButtonElement).disabled).toBe(
      false
    )
    expect((within(updatedIsland).getByRole('button', { name: 'Reschedule' }) as HTMLButtonElement).disabled).toBe(
      false
    )

    fireEvent.focus(apptBtn.parentElement!)
    expect(await screen.findByRole('tooltip')).toHaveProperty(
      'textContent',
      'Only For Bookings With No Appointment Yet'
    )
  })

  it('disables Record Signing with its reason when a No Appointment Yet row is in the selection', async () => {
    renderPage()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0113' }))

    const island = screen.getByRole('region', { name: 'Selected bookings actions' })
    const signingBtn = within(island).getByRole('button', { name: 'Record Signing' }) as HTMLButtonElement
    expect(signingBtn.disabled).toBe(true)
    fireEvent.focus(signingBtn.parentElement!)
    expect(await screen.findByRole('tooltip')).toHaveProperty(
      'textContent',
      'Only For Bookings With An Appointment Set'
    )
  })

  it('records an SPA appointment from the island, preset, without opening the case', async () => {
    renderPage()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    fireEvent.click(screen.getByRole('button', { name: 'Record Appointment' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Record The SPA Appointment')).toBeTruthy()
    expect(within(dialog).getByText('BK-0500 · C-08-02 · Raymond Tan Wei Hong')).toBeTruthy()
    // Locked preset, so the reader writes down the call they already took without changing the event kind.
    expect(within(dialog).queryByRole('combobox', { name: 'What Happened' })).toBeNull()
    expect(within(dialog).getByText('SPA Appointment Set')).toBeTruthy()

    // The form needs the appointment date before it will save.
    fireEvent.click(within(dialog).getByLabelText('Appointment Date', { selector: 'button' }))
    fireEvent.click(await within(dialog).findByLabelText('Monday, September 21st, 2026'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({ bookingId: 'BK-0500', track: 'legal', kind: 'spa_appointment_set' })
      )
    )
    // Saved, so the dialog stands down, selection clears and the queue re-reads once.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('region', { name: 'Selected bookings actions' })).toBeNull()
    expect(refreshMock).toHaveBeenCalledTimes(1)
  })

  it('records an SPA signing from the island, preset, without opening the case', async () => {
    renderPage()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0113' }))
    fireEvent.click(screen.getByRole('button', { name: 'Record Signing' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Record The SPA Signing')).toBeTruthy()
    expect(within(dialog).getByText('BK-0113 · B-04-01 · Raymond Tan Wei Hong')).toBeTruthy()
    expect(within(dialog).queryByRole('combobox', { name: 'What Happened' })).toBeNull()
    expect(within(dialog).getByText('SPA Signed')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({ bookingId: 'BK-0113', track: 'legal', kind: 'spa_signed' })
      )
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('region', { name: 'Selected bookings actions' })).toBeNull()
    expect(refreshMock).toHaveBeenCalledTimes(1)
  })

  it('saving with two rows selected makes two sequential saves in queue order and clears the selection', async () => {
    let releaseFirst!: () => void
    const firstPending = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })
    vi.mocked(postEvent).mockImplementationOnce(async () => {
      await firstPending
      return {} as never
    })

    renderPage()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0600' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    fireEvent.click(screen.getByRole('button', { name: 'Record Appointment' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Record The SPA Appointment')).toBeTruthy()
    expect(within(dialog).getByText('2 Bookings')).toBeTruthy()

    fireEvent.click(within(dialog).getByLabelText('Appointment Date', { selector: 'button' }))
    fireEvent.click(await within(dialog).findByLabelText('Monday, September 21st, 2026'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))

    await waitFor(() => expect(vi.mocked(postEvent)).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postEvent).mock.calls[0][0].bookingId).toBe('BK-0500')

    releaseFirst()
    await waitFor(() => expect(vi.mocked(postEvent)).toHaveBeenCalledTimes(2))
    expect(vi.mocked(postEvent).mock.calls.map(([input]) => input)).toEqual([
      {
        bookingId: 'BK-0500',
        track: 'legal',
        kind: 'spa_appointment_set',
        applicationId: undefined,
        document: undefined,
        occurredOn: '2026-09-18',
        note: 'Appointment On 2026-09-21',
        reportedBy: 'Arvind Raj'
      },
      {
        bookingId: 'BK-0600',
        track: 'legal',
        kind: 'spa_appointment_set',
        applicationId: undefined,
        document: undefined,
        occurredOn: '2026-09-18',
        note: 'Appointment On 2026-09-21',
        reportedBy: 'Arvind Raj'
      }
    ])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('region', { name: 'Selected bookings actions' })).toBeNull()
    expect(refreshMock).toHaveBeenCalledTimes(1)
  })

  it('stops on a refused second save out of three, keeps remaining bookings selected, and reports one saved', async () => {
    currentSnap = snapshot({
      bookings: [
        ...SNAP.bookings,
        booking('BK-0700', { unit: 'F-02-01', priceRm: 450000, legalFirm: 'Kuan & Teh Advocates' })
      ],
      events: SNAP.events
    })
    currentCases = [
      ...CASES,
      stalledCase('BK-0700', { stage: 'lo_issued', daysSinceLoIssued: 1, daysSinceSpaSet: null, stallReasons: [] })
    ]

    const errorSpy = vi.spyOn(notify, 'error')
    vi.mocked(postEvent)
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new ApiError('This booking already has an appointment.', 409))

    renderPage()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0600' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0700' }))
    fireEvent.click(screen.getByRole('button', { name: 'Record Appointment' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByLabelText('Appointment Date', { selector: 'button' }))
    fireEvent.click(await within(dialog).findByLabelText('Monday, September 21st, 2026'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))

    await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Saved 1 Of 3 Bookings. The Rest Were Not Saved.'))
    expect(vi.mocked(postEvent)).toHaveBeenCalledTimes(2)
    expect(vi.mocked(postEvent).mock.calls.map(([input]) => input.bookingId)).toEqual(['BK-0500', 'BK-0600'])

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    expect(screen.getByRole('checkbox', { name: 'Select BK-0500' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('checkbox', { name: 'Select BK-0600' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('checkbox', { name: 'Select BK-0700' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('region', { name: 'Selected bookings actions' }).textContent).toContain('2 Selected')
    errorSpy.mockRestore()
  })

  it('blocks dialog dismissal, disables island actions, and warns before unload while saving', async () => {
    let releaseSave!: () => void
    const pendingSave = new Promise<void>((resolve) => {
      releaseSave = resolve
    })
    vi.mocked(postEvent).mockImplementationOnce(async () => {
      await pendingSave
      return {} as never
    })

    renderPage()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    fireEvent.click(screen.getByRole('button', { name: 'Record Appointment' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByLabelText('Appointment Date', { selector: 'button' }))
    fireEvent.click(await within(dialog).findByLabelText('Monday, September 21st, 2026'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))

    await waitFor(() => expect(vi.mocked(postEvent)).toHaveBeenCalledTimes(1))

    fireEvent.keyDown(dialog, { key: 'Escape' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    fireEvent.pointerDown(document.body)
    expect(screen.getByRole('dialog')).toBeTruthy()

    const island = screen.getByRole('region', { name: 'Selected bookings actions', hidden: true })
    expect(
      (within(island).getByRole('button', { name: 'Record Appointment', hidden: true }) as HTMLButtonElement).disabled
    ).toBe(true)
    expect(
      (within(island).getByRole('button', { name: 'Export To Excel', hidden: true }) as HTMLButtonElement).disabled
    ).toBe(true)

    const unloadWhileSaving = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unloadWhileSaving)
    expect(unloadWhileSaving.defaultPrevented).toBe(true)

    releaseSave()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const unloadAfterSaving = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unloadAfterSaving)
    expect(unloadAfterSaving.defaultPrevented).toBe(false)
  })

  it('closes the dialog and clears the pending action when a selected booking leaves its queue on refresh', async () => {
    const view = renderPage()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0600' }))
    fireEvent.click(screen.getByRole('button', { name: 'Record Appointment' }))

    expect(await screen.findByRole('dialog')).toBeTruthy()

    // BK-0500 now has an appointment set, so it moves to Appointment Set, Not Signed.
    currentCases = CASES.map((c) => (c.bookingId === 'BK-0500' ? { ...c, daysSinceSpaSet: 0 } : c))
    view.rerender(
      <MemoryRouter>
        <LegalPage />
      </MemoryRouter>
    )

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // Selecting another row later never reopens the cleared action.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0024' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('skips a target that left its queue during a batch save and counts it as not saved', async () => {
    const errorSpy = vi.spyOn(notify, 'error')
    let releaseFirst!: () => void
    const firstPending = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })
    vi.mocked(postEvent).mockImplementationOnce(async () => {
      await firstPending
      return {} as never
    })

    const view = renderPage()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0600' }))
    fireEvent.click(screen.getByRole('button', { name: 'Record Appointment' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByLabelText('Appointment Date', { selector: 'button' }))
    fireEvent.click(await within(dialog).findByLabelText('Monday, September 21st, 2026'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))

    await waitFor(() => expect(vi.mocked(postEvent)).toHaveBeenCalledTimes(1))

    // Before the second post starts, BK-0600 leaves No Appointment Yet.
    currentCases = CASES.map((c) => (c.bookingId === 'BK-0600' ? { ...c, daysSinceSpaSet: 0 } : c))
    view.rerender(
      <MemoryRouter>
        <LegalPage />
      </MemoryRouter>
    )

    releaseFirst()
    await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Saved 1 Of 2 Bookings. The Rest Were Not Saved.'))
    expect(vi.mocked(postEvent)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(postEvent).mock.calls[0][0].bookingId).toBe('BK-0500')
    errorSpy.mockRestore()
  })

  it('stops on a timeout on the second save, refreshes, drops bookings that left the queue, and never calls it not saved', async () => {
    currentSnap = snapshot({
      bookings: [
        ...SNAP.bookings,
        booking('BK-0700', { unit: 'F-02-01', priceRm: 450000, legalFirm: 'Kuan & Teh Advocates' })
      ],
      events: SNAP.events
    })
    currentCases = [
      ...CASES,
      stalledCase('BK-0700', { stage: 'lo_issued', daysSinceLoIssued: 1, daysSinceSpaSet: null, stallReasons: [] })
    ]

    const errorSpy = vi.spyOn(notify, 'error')
    vi.mocked(postEvent)
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new ApiError('Took Too Long, Try Again.', null))

    // Simulate that BK-0600 actually committed before timing out, so refresh moves it out of No Appointment Yet.
    refreshMock.mockImplementationOnce(async () => {
      currentCases = currentCases.map((c) =>
        c.bookingId === 'BK-0500' || c.bookingId === 'BK-0600' ? { ...c, daysSinceSpaSet: 0 } : c
      )
    })

    renderPage()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0600' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0700' }))
    fireEvent.click(screen.getByRole('button', { name: 'Record Appointment' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByLabelText('Appointment Date', { selector: 'button' }))
    fireEvent.click(await within(dialog).findByLabelText('Monday, September 21st, 2026'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))

    await waitFor(() =>
      expect(errorSpy).toHaveBeenCalledWith(
        'Saved 1 Of 3 Bookings. The Last One May Or May Not Have Been Saved. Check It Before Trying Again.'
      )
    )
    const message = String(errorSpy.mock.calls[0][0])
    expect(message).not.toMatch(/not saved/i)
    expect(vi.mocked(postEvent)).toHaveBeenCalledTimes(2)
    expect(vi.mocked(postEvent).mock.calls.map(([input]) => input.bookingId)).toEqual(['BK-0500', 'BK-0600'])
    expect(refreshMock).toHaveBeenCalledTimes(1)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('checkbox', { name: 'Select BK-0500' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('checkbox', { name: 'Select BK-0600' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('checkbox', { name: 'Select BK-0700' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('region', { name: 'Selected bookings actions' }).textContent).toContain('1 Selected')
    errorSpy.mockRestore()
  })
})
