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
  usePersona: () => ({ persona: 'legal-admin' }),
  usePageNumeral: () => '02'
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

const bookingId = (row: HTMLElement) =>
  within(row).getByRole('link', { name: /Open Booking/ }).lastElementChild?.textContent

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
    expect(screen.getByText('awaiting SPA').nextElementSibling?.textContent).toBe('4')
    expect(screen.getByText('past the threshold').nextElementSibling?.textContent).toBe('1')
    expect(screen.getByText('Longest Wait').nextElementSibling?.textContent).toBe('67 d')
    expect(screen.getByText('Value Held').nextElementSibling?.textContent).toContain('RM 2,330,000')
  })

  it('lists the waiting cases across the two sections and leaves the loan-stage one out', () => {
    renderPage()
    const rows = screen.getAllByRole('row', { name: /Open Booking/ })
    const ids = rows.map(bookingId)
    // The no-appointment section comes first on the page, then the set-but-unsigned one.
    expect(ids).toEqual(['BK-0500', 'BK-0600', 'BK-0024', 'BK-0113'])
    expect(ids).not.toContain('BK-0900')
  })

  it('shows a passed appointment as the date it was, and a date still to come as itself', () => {
    renderPage()
    // A set appointment whose date has gone by with nothing signed is the case
    // to chase, so the cell says what happened rather than reading as a plan.
    const passed = within(screen.getByRole('row', { name: /BK-0024/ })).getByText('Was On 29 Jul 2026')
    expect(passed.className).toContain('text-v2-danger-fg')
    expect(within(screen.getByRole('row', { name: /BK-0024/ })).queryByText('29 Jul 2026')).toBeNull()

    const upcoming = within(screen.getByRole('row', { name: /BK-0113/ })).getByText('5 Oct 2026')
    expect(upcoming.className).not.toContain('text-v2-danger-fg')
  })

  it('carries the appointment date alone, never the note it was written into', () => {
    renderPage()
    // The column header already says SPA Appointment, so repeating it in the
    // cell only ever left less room for the date.
    const appointmentCells = screen
      .getAllByRole('row', { name: /Open Booking/ })
      .map((row) => within(row).getAllByRole('cell')[5].textContent)
    expect(appointmentCells).toEqual(['Not Set', 'Not Set', 'Was On 29 Jul 2026', '5 Oct 2026'])
  })

  it('sizes the columns so no cell text truncates at 1280 or 1440', () => {
    renderPage()
    const table = screen.getAllByRole('columnheader', { name: /^Unit/ })[0].closest('table') as HTMLTableElement

    const widths = [...table.querySelectorAll('col')].map((col) =>
      parseInt((col as HTMLTableColElement).style.width, 10)
    )
    expect(widths).toHaveLength(7)
    expect(widths.slice(0, 2)).toEqual([56, 124])
    expect(widths[3]).toBe(164)
    expect(widths[4]).toBe(108)
    expect(widths[5]).toBe(168)
    expect(widths[6]).toBe(136)
    expect(widths[3] - 16).toBeGreaterThanOrEqual(148)
    expect(widths[5] - 16).toBeGreaterThanOrEqual(144)
    expect(widths[6] - 20).toBeGreaterThanOrEqual(116)
    expect(parseInt(table.style.minWidth, 10)).toBeLessThanOrEqual(886)
  })

  it('splits the queue into Not Sent For Signing and Sent For Signing, Not Signed sections', () => {
    renderPage()
    const unscheduled = screen.getByRole('region', { name: 'Not Sent For Signing' })
    const scheduled = screen.getByRole('region', { name: 'Sent For Signing, Not Signed' })
    expect(within(unscheduled).getByText(/2 Bookings With An Approved Loan And Not Sent For Signing/)).toBeTruthy()
    expect(within(scheduled).getByText('2 Bookings Sent For Signing. 1 Signing Is Overdue.')).toBeTruthy()
  })

  it('puts each queue table on a solid card surface', () => {
    renderPage()
    const sections = [
      screen.getByRole('heading', { name: 'Not Sent For Signing' }).closest('section'),
      screen.getByRole('heading', { name: 'Sent For Signing, Not Signed' }).closest('section')
    ]
    for (const section of sections) {
      const table = section?.querySelector('table')
      expect(table).toBeTruthy()
      const surface = table?.closest('[data-slot="table-container"]')?.parentElement
      expect(surface?.className).toContain('bg-v2-surface')
      expect(surface?.className).not.toContain('border-v2-hairline')
      expect(surface?.className).toContain('shadow-v2-card')
    }
  })

  it('labels Days Waiting in full and explains when the count starts', () => {
    renderPage()
    expect(screen.getAllByRole('columnheader', { name: 'Days Waiting' }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('columnheader', { name: 'Days Since LO' })).toBeNull()
    expect(screen.getByText(/Days Count From Loan Approval/)).toBeTruthy()
  })

  it('groups the panel load by firm and refuses to read it as performance', () => {
    renderPage()
    const load = screen.getByRole('list', { name: 'Awaiting By Firm' })
    const firms = within(load)
      .getAllByRole('listitem')
      .map((item) => [...item.querySelectorAll('p, span:not([aria-hidden])')].map((cell) => cell.textContent))
    expect(firms).toEqual([
      ['Kuan & Teh Advocates', 'Median 65 d · RM 1.9m', '3'],
      ['Lim Yap & Associates', 'Median 4 d · RM 430.0k', '1']
    ])
    expect(screen.getByRole('heading', { name: 'Reading This Table' })).toBeTruthy()
    expect(screen.getByText(/Load, not performance/)).toBeTruthy()
  })

  it('sorts queue by firm ascending, descending, and back to default across clicks', () => {
    renderPage()
    const queueTable = screen.getAllByRole('columnheader', { name: /^Unit/ })[0].closest('table')!
    const firmHeader = within(queueTable).getByRole('columnheader', { name: 'Firm' })
    const firmButton = within(firmHeader).getByRole('button', { name: 'Firm' })

    const queueRows = () => within(queueTable).getAllByRole('row', { name: /Open Booking/ })
    const rowIds = () => queueRows().map(bookingId)
    const firmCells = () => queueRows().map((r) => within(r).getAllByRole('cell')[3].textContent)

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
    for (const table of screen.getAllByRole('columnheader', { name: /^Unit/ }).map((h) => h.closest('table')!)) {
      expect(within(table.querySelector('tbody')!).queryAllByRole('button')).toHaveLength(0)
      for (const button of within(table).getAllByRole('button')) {
        expect(button.className).not.toContain('bg-v2-primary')
      }
    }

    // Selecting a Not Sent For Signing row enables Record Sent For Signing and disables signing/reschedule.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    const island = screen.getByRole('region', { name: 'Selected bookings actions' })
    const buttons = within(island).getAllByRole('button')
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      'Record Sent For Signing',
      'Record Signing',
      'Update Date',
      'Export To Excel',
      ''
    ])
    for (const button of buttons.slice(0, 4)) {
      expect(button.className).toContain('text-v2-on-primary')
      expect(button.classList.contains('bg-v2-primary')).toBe(false)
    }
    expect(
      (within(island).getByRole('button', { name: 'Record Sent For Signing' }) as HTMLButtonElement).disabled
    ).toBe(false)
    const signingBtn = within(island).getByRole('button', { name: 'Record Signing' }) as HTMLButtonElement
    expect(signingBtn.getAttribute('aria-disabled')).toBe('true')
    const rescheduleBtn = within(island).getByRole('button', { name: 'Update Date' })
    expect(rescheduleBtn.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(signingBtn)
    fireEvent.click(rescheduleBtn)
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.focus(signingBtn)
    expect(await screen.findByRole('tooltip')).toHaveProperty('textContent', 'Only For Bookings Sent For Signing')

    // Switching to an Appointment Set row flips which actions are enabled.
    fireEvent.click(screen.getByRole('button', { name: 'Clear Selection' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0024' }))
    const updatedIsland = screen.getByRole('region', { name: 'Selected bookings actions' })
    const apptBtn = within(updatedIsland).getByRole('button', { name: 'Record Sent For Signing' }) as HTMLButtonElement
    expect(apptBtn.getAttribute('aria-disabled')).toBe('true')
    expect((within(updatedIsland).getByRole('button', { name: 'Record Signing' }) as HTMLButtonElement).disabled).toBe(
      false
    )
    expect((within(updatedIsland).getByRole('button', { name: 'Update Date' }) as HTMLButtonElement).disabled).toBe(
      false
    )

    fireEvent.focus(apptBtn)
    expect(await screen.findByRole('tooltip')).toHaveProperty('textContent', 'Only For Bookings Not Sent For Signing')
  })

  it('disables Record Signing with its reason when a Not Sent For Signing row is in the selection', async () => {
    renderPage()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0113' }))

    const island = screen.getByRole('region', { name: 'Selected bookings actions' })
    const signingBtn = within(island).getByRole('button', { name: 'Record Signing' }) as HTMLButtonElement
    expect(signingBtn.getAttribute('aria-disabled')).toBe('true')
    fireEvent.focus(signingBtn)
    expect(await screen.findByRole('tooltip')).toHaveProperty('textContent', 'Only For Bookings Sent For Signing')
  })

  it('records an SPA appointment from the island, preset, without opening the case', async () => {
    renderPage()

    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
    fireEvent.click(screen.getByRole('button', { name: 'Send For Signing' }))

    const first = screen.getByRole('checkbox', { name: 'Select BK-0500' })
    expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' })
    expect(scroll.mock.contexts[0]).toBe(screen.getByRole('region', { name: 'Not Sent For Signing' }))
    expect(document.activeElement).toBe(first)
    expect(first.getAttribute('aria-checked')).toBe('false')
    scroll.mockRestore()
    fireEvent.click(first)
    fireEvent.click(screen.getByRole('button', { name: 'Record Sent For Signing' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Record Sent For Signing')).toBeTruthy()
    expect(within(dialog).getByText('BK-0500 · C-08-02 · Raymond Tan Wei Hong')).toBeTruthy()
    // Locked preset, so the reader writes down the call they already took without changing the event kind.
    expect(within(dialog).queryByRole('combobox', { name: 'What Happened' })).toBeNull()
    expect(within(dialog).getByText('Sent For Signing')).toBeTruthy()

    // The form needs the appointment date before it will save.
    fireEvent.click(within(dialog).getByLabelText('Sent For Signing Date', { selector: 'button' }))
    fireEvent.click(await within(dialog).findByLabelText('Monday, September 21st, 2026'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({ bookingId: 'BK-0500', track: 'legal', kind: 'spa_appointment_set' })
      )
    )
    // Saved, so the dialog stands down, selection clears and the queue re-reads once.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected bookings actions' })).toBeNull())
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
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected bookings actions' })).toBeNull())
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
    fireEvent.click(screen.getByRole('button', { name: 'Record Sent For Signing' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Record Sent For Signing')).toBeTruthy()
    expect(within(dialog).getByText('2 Bookings')).toBeTruthy()

    fireEvent.click(within(dialog).getByLabelText('Sent For Signing Date', { selector: 'button' }))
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
        note: 'Sent For Signing On 2026-09-21',
        reportedBy: 'Arvind Raj'
      },
      {
        bookingId: 'BK-0600',
        track: 'legal',
        kind: 'spa_appointment_set',
        applicationId: undefined,
        document: undefined,
        occurredOn: '2026-09-18',
        note: 'Sent For Signing On 2026-09-21',
        reportedBy: 'Arvind Raj'
      }
    ])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected bookings actions' })).toBeNull())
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
    fireEvent.click(screen.getByRole('button', { name: 'Record Sent For Signing' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByLabelText('Sent For Signing Date', { selector: 'button' }))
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
    fireEvent.click(screen.getByRole('button', { name: 'Record Sent For Signing' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByLabelText('Sent For Signing Date', { selector: 'button' }))
    fireEvent.click(await within(dialog).findByLabelText('Monday, September 21st, 2026'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))

    await waitFor(() => expect(vi.mocked(postEvent)).toHaveBeenCalledTimes(1))

    fireEvent.keyDown(dialog, { key: 'Escape' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    fireEvent.pointerDown(document.body)
    expect(screen.getByRole('dialog')).toBeTruthy()

    const island = screen.getByRole('region', { name: 'Selected bookings actions', hidden: true })
    expect(
      (within(island).getByRole('button', { name: 'Record Sent For Signing', hidden: true }) as HTMLButtonElement)
        .disabled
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
    fireEvent.click(screen.getByRole('button', { name: 'Record Sent For Signing' }))

    expect(await screen.findByRole('dialog')).toBeTruthy()

    // BK-0500 now has an appointment set, so it moves to Sent For Signing, Not Signed.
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
    fireEvent.click(screen.getByRole('button', { name: 'Record Sent For Signing' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByLabelText('Sent For Signing Date', { selector: 'button' }))
    fireEvent.click(await within(dialog).findByLabelText('Monday, September 21st, 2026'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record Update' }))

    await waitFor(() => expect(vi.mocked(postEvent)).toHaveBeenCalledTimes(1))

    // Before the second post starts, BK-0600 leaves Not Sent For Signing.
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

    // Simulate that BK-0600 actually committed before timing out, so refresh moves it out of Not Sent For Signing.
    refreshMock.mockImplementationOnce(async () => {
      currentCases = currentCases.map((c) =>
        c.bookingId === 'BK-0500' || c.bookingId === 'BK-0600' ? { ...c, daysSinceSpaSet: 0 } : c
      )
    })

    renderPage()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0500' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0600' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select BK-0700' }))
    fireEvent.click(screen.getByRole('button', { name: 'Record Sent For Signing' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByLabelText('Sent For Signing Date', { selector: 'button' }))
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
