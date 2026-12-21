import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE, STORIES, generate } from '@mortar/core'
import type { Booking, CaseEvent, Dataset, EventKind, ForecastInsights, InsightBooking } from '@mortar/core'
import { ForecastReports, type HistoryReach } from '../ForecastReports'

vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

function row(bookingId: string, overrides: Partial<InsightBooking> = {}): InsightBooking {
  return {
    bookingId,
    unit: 'A-12-01',
    project: 'Residensi Ujian',
    priceRm: 550000,
    bookingDate: '2026-09-01',
    stage: 'loan_applied',
    ageDays: 40,
    daysInStage: 12,
    daysSinceUpdate: 3,
    holder: 'bank',
    waitingFor: 'Apex Bank To Decide On The Loan',
    nextMove: 'chase_banker',
    assigneeName: 'Nurul Aina',
    ...overrides
  }
}

const outlook = [
  { ...row('BK-O-8', { unit: 'A-12-08' }), probability: 1, deadline: '2026-10-18' },
  { ...row('BK-O-6', { unit: 'A-12-06', stage: 'lo_issued' }), probability: 0.75, deadline: '2026-10-16' },
  { ...row('BK-O-7', { unit: 'A-12-07', stage: 'lo_issued' }), probability: 0.75, deadline: '2026-10-17' },
  { ...row('BK-O-4', { unit: 'A-12-04' }), probability: 0.5, deadline: '2026-10-14' },
  { ...row('BK-O-5', { unit: 'A-12-05' }), probability: 0.5, deadline: '2026-10-15' },
  { ...row('BK-O-2', { unit: 'A-12-02' }), probability: 0.3, deadline: '2026-10-12' },
  { ...row('BK-O-3', { unit: 'A-12-03' }), probability: 0.3, deadline: '2026-10-13' },
  { ...row('BK-O-1', { unit: 'A-12-01' }), probability: 0, deadline: '2026-10-11' },
  { ...row('BK-O-9', { unit: 'A-12-09' }), probability: null, deadline: '2026-10-19' }
]

const approvedAppointment = {
  ...row('BK-A-UPCOMING', { unit: 'B-01-03', stage: 'lo_issued', priceRm: 300000 }),
  appointmentOn: '2026-11-10'
}

const INSIGHTS: ForecastInsights = {
  asOf: '2026-10-11',
  forecast: {
    asOf: '2026-10-11',
    horizonDays: 30,
    liveBookings: outlook.length,
    expectedSignings: 4.1,
    rangeLow: 3,
    rangeHigh: 5,
    stageRates: [
      { stage: 'booked', signed: 5, resolved: 10, rate: 0.5, low: 0.24, high: 0.76 },
      { stage: 'loan_applied', signed: 3, resolved: 8, rate: 0.375, low: 0.14, high: 0.69 },
      { stage: 'lo_issued', signed: 2, resolved: 4, rate: 0.5, low: 0.15, high: 0.85 },
      { stage: 'loan_agreement', signed: 1, resolved: 2, rate: 0.5, low: 0.1, high: 0.9 }
    ],
    perBooking: outlook.map(({ bookingId, probability }) => ({ bookingId, probability: probability ?? 0 })),
    support: 'supported'
  },
  history: { scope: 'project', asOf: '2026-10-05', resolved: 22, signed: 11 },
  open: { count: 3, valueRm: 1625000, olderCount: 1, withdrawnCount: 1 },
  outlook,
  approved: {
    count: 3,
    valueRm: 950000,
    withoutAppointmentCount: 1,
    rows: [
      {
        ...row('BK-A-DATED', { unit: 'B-01-01', stage: 'lo_issued', bookingDate: '2026-09-01', priceRm: 350000 }),
        approvedOn: '2026-09-15',
        daysSinceApproval: 26,
        appointmentRecorded: true,
        appointmentOn: null
      },
      {
        ...row('BK-A-NONE', { unit: 'B-01-02', stage: 'lo_issued', bookingDate: '2026-09-02', priceRm: 300000 }),
        approvedOn: '2026-09-20',
        daysSinceApproval: 21,
        appointmentRecorded: false,
        appointmentOn: null
      },
      { ...approvedAppointment, approvedOn: '2026-09-21', daysSinceApproval: 20, appointmentRecorded: true }
    ]
  },
  appointments: {
    from: '2026-10-11',
    to: '2026-11-10',
    upcoming: [{ ...row('BK-APPT-UP', { unit: 'C-01-01' }), appointmentOn: '2026-10-19' }, approvedAppointment],
    overdue: [{ ...row('BK-APPT-OLD', { unit: 'C-01-02' }), appointmentOn: '2026-10-09' }],
    undatedCount: 1
  },
  waiting: {
    groups: [
      { holder: 'bank', count: 2, valueRm: 1200000, oldestDays: 45 },
      { holder: 'buyer', count: 1, valueRm: 425000, oldestDays: null }
    ],
    rows: [
      row('BK-WAIT-OLD', { unit: 'D-01-01', ageDays: 50, daysInStage: 45 }),
      row('BK-WITHDRAWN', {
        unit: 'D-01-02',
        stage: 'lo_issued',
        holder: 'developer',
        waitingFor: 'Buyer Withdrawal To Be Reviewed',
        nextMove: 'review_release',
        daysInStage: null
      }),
      row('BK-WAIT-UNKNOWN', { unit: 'D-01-03', daysInStage: null, daysSinceUpdate: null, holder: 'buyer' })
    ]
  },
  turnaround: {
    bookingToSigning: { sample: 2, medianDays: 15 },
    approvalToSigning: { sample: 1, medianDays: 8 },
    rows: [
      {
        bookingId: 'BK-TURN-1',
        unit: 'E-01-01',
        priceRm: 700000,
        bookedOn: '2026-09-01',
        signedOn: '2026-09-16',
        approvedOn: '2026-09-08',
        bookingToSigningDays: 15,
        approvalToSigningDays: 8
      },
      {
        bookingId: 'BK-TURN-2',
        unit: 'E-01-02',
        priceRm: 600000,
        bookedOn: '2026-08-01',
        signedOn: '2026-08-31',
        approvedOn: null,
        bookingToSigningDays: 30,
        approvalToSigningDays: null
      }
    ]
  },
  exits: {
    count: 2,
    valueRm: 1100000,
    cancelledCount: 1,
    lapsedCount: 1,
    medianDaysToExit: 15,
    unitDaysHeld: 28,
    causes: [
      { cause: 'Loan Rejected', count: 1, valueRm: 600000, share: 600000 / 1100000, unitDaysHeld: 9 },
      { cause: 'No Signal Recorded', count: 1, valueRm: 500000, share: 500000 / 1100000, unitDaysHeld: 19 }
    ],
    rows: [
      {
        ...row('BK-EXIT-CANCEL', { unit: 'F-01-01' }),
        outcome: 'cancelled',
        cause: 'Loan Rejected',
        closedOn: '2026-09-10',
        daysToExit: 9
      },
      {
        ...row('BK-EXIT-LAPSE', { unit: 'F-01-02' }),
        outcome: 'lapsed',
        cause: 'No Signal Recorded',
        closedOn: '2026-09-20',
        daysToExit: 19
      }
    ]
  },
  secondBank: {
    attemptedCount: 2,
    signedCount: 1,
    resolvedCount: 1,
    pendingCount: 1,
    rows: [
      {
        bookingId: 'BK-RETRY-SIGNED',
        unit: 'G-01-01',
        priceRm: 700000,
        resubmittedOn: '2026-09-02',
        outcome: 'signed'
      },
      { bookingId: 'BK-RETRY-OPEN', unit: 'G-01-02', priceRm: 500000, resubmittedOn: '2026-09-06', outcome: 'open' }
    ],
    followUp: [row('BK-REVIEW', { unit: 'G-01-03', holder: 'bank', waitingFor: 'Public Bank To Decide On The Loan' })]
  }
}

const EMPTY: ForecastInsights = {
  ...INSIGHTS,
  forecast: {
    ...INSIGHTS.forecast,
    liveBookings: 0,
    expectedSignings: 0,
    rangeLow: 0,
    rangeHigh: 0,
    stageRates: [
      { stage: 'booked', signed: 0, resolved: 0, rate: 0, low: 0, high: 1 },
      { stage: 'loan_applied', signed: 0, resolved: 0, rate: 0, low: 0, high: 1 },
      { stage: 'lo_issued', signed: 0, resolved: 0, rate: 0, low: 0, high: 1 }
    ],
    perBooking: [],
    support: 'insufficient-history'
  },
  history: { scope: 'visible', asOf: '2026-10-11', resolved: 0, signed: 0 },
  open: { count: 0, valueRm: 0, olderCount: 0, withdrawnCount: 0 },
  outlook: [],
  approved: { count: 0, valueRm: 0, withoutAppointmentCount: 0, rows: [] },
  appointments: { from: '2026-10-11', to: '2026-11-10', upcoming: [], overdue: [], undatedCount: 0 },
  waiting: { groups: [], rows: [] },
  turnaround: {
    bookingToSigning: { sample: 0, medianDays: null },
    approvalToSigning: { sample: 0, medianDays: null },
    rows: []
  },
  exits: {
    count: 0,
    valueRm: 0,
    cancelledCount: 0,
    lapsedCount: 0,
    medianDaysToExit: null,
    unitDaysHeld: 0,
    causes: [],
    rows: []
  },
  secondBank: { attemptedCount: 0, signedCount: 0, resolvedCount: 0, pendingCount: 0, rows: [], followUp: [] }
}

function renderReports(insights: ForecastInsights = INSIGHTS, reach: HistoryReach = 'all') {
  return render(
    <MemoryRouter>
      <ForecastReports insights={insights} reach={reach} />
    </MemoryRouter>
  )
}

function selectReport(title: string) {
  const rail = within(screen.getByRole('navigation', { name: 'Reports' }))
  fireEvent.click(rail.getByRole('button', { name: new RegExp(title) }))
  return screen.getByRole('region', { name: title })
}

function methodFor(pane: HTMLElement) {
  fireEvent.click(within(pane).getByRole('button', { name: 'How This Is Counted' }))
  return screen.getByRole('dialog')
}

function expectFigure(pane: HTMLElement, label: string, value: string) {
  expect(within(pane).getByText(label, { selector: 'dt' }).parentElement?.querySelector('dd')?.textContent).toBe(value)
}

describe('ForecastReports', () => {
  it('shows the hand-derived values and captions on all five rail items', () => {
    renderReports()
    const expected = [
      ['Signing Outlook', '4', 'SPAs By Day 30 · 3 To 5'],
      ['Approved, Awaiting SPA', 'RM 950.0k', '3 Bookings · 1 Not Sent For Signing'],
      ['Where Bookings Are Waiting', '3', 'Unsigned · 2 With The Bank'],
      ['Conversion And Turnaround', '15 d', 'Median Booking To SPA'],
      ['Lost Bookings', '2', 'Exits · RM 1.1m']
    ] as const
    const rail = screen.getByRole('navigation', { name: 'Reports' })

    for (const [title, value, caption] of expected) {
      const button = within(rail).getByRole('button', { name: new RegExp(title) })
      expect(within(button).getByText(title)).toBeTruthy()
      expect(within(button).getByText(value)).toBeTruthy()
      expect(within(button).getByText(caption)).toBeTruthy()
      fireEvent.click(button)
      expect(screen.getByRole('region', { name: title })).toBeTruthy()
    }
  })

  it.each(['all', 'own', 'assigned'] as const)(
    'shows the data date and case-row scope in every report for %s reach',
    (reach) => {
      renderReports(INSIGHTS, reach)
      const titles = [
        'Signing Outlook',
        'Approved, Awaiting SPA',
        'Where Bookings Are Waiting',
        'Conversion And Turnaround',
        'Lost Bookings'
      ]
      const note = 'Records as of 11 Oct 2026. Case rows are limited to your permitted bookings.'

      for (const title of titles) {
        const pane = selectReport(title)
        expect(screen.queryByRole('dialog')).toBeNull()
        fireEvent.click(within(pane).getByRole('button', { name: 'How This Is Counted' }))
        expect(within(screen.getByRole('dialog')).getByText(note)).toBeTruthy()
      }
    }
  )

  it('shows the outlook figures, weekly values and appointment tabs', () => {
    renderReports()
    const pane = selectReport('Signing Outlook')
    const content = within(pane)
    expectFigure(pane, 'Expected SPAs By Day 30', '4')
    expectFigure(pane, 'Likely Range', '3 – 5')
    expectFigure(pane, 'Bookings In The Estimate', '9')
    expect(content.getByText('1 Overdue')).toBeTruthy()
    const weekly = content.getByRole('img', {
      name: 'Expected SPAs grouped by the week of each booking’s day-30 deadline: 11 Oct 3.1, 18 Oct 1.0, 25 Oct 0.0, 1 Nov 0.0, 8 Nov 0.0'
    })
    const stages = content.getByRole('img', {
      name: 'Expected By Stage: With Bank · 7 Bookings 2.6, Loan Approved · 2 Bookings 1.5'
    })
    for (const chart of [weekly, stages]) {
      const totals = [...chart.getAttribute('aria-label')!.matchAll(/ (\d+\.\d)(?=,|$)/g)]
      expect(totals.reduce((sum, [, value]) => sum + Number(value), 0)).toBeCloseTo(INSIGHTS.forecast.expectedSignings)
    }
    expect(content.getByRole('tab', { name: 'Bookings 9' }).getAttribute('aria-selected')).toBe('true')
    expect(content.getByText('0%')).toBeTruthy()
    expect(content.getByText('No Estimate')).toBeTruthy()
    const bookings = content.getAllByRole('row')
    expect(bookings[1]?.textContent).toContain('BK-O-8')
    expect(bookings.at(-1)?.textContent).toContain('BK-O-9')
    fireEvent.mouseDown(content.getByRole('tab', { name: 'Sent For Signing 3' }))
    const appointments = content.getAllByRole('row')
    expect(appointments[1]?.textContent).toContain('9 Oct 2026Overdue')
    expect(appointments[2]?.textContent).toContain('19 Oct 2026')
  })

  it('shows approval waits and distinguishes an undated appointment from no appointment record', () => {
    renderReports()
    const pane = selectReport('Approved, Awaiting SPA')
    const content = within(pane)

    expectFigure(pane, 'Approved, No SPA Yet', '3')
    expectFigure(pane, 'Booking Value', 'RM 950.0k')
    expectFigure(pane, 'Not Sent For Signing', '1')
    expectFigure(pane, 'Longest Wait', '26 d')
    expect(
      content.getByRole('img', { name: /Time Since Approval:.*15–30 d 3, 2 Sent For Signing, 1 Not Recorded/ })
    ).toBeTruthy()
    expect(
      content.getByRole('img', { name: 'Sent For Signing: Next 30 Days 1, Date Passed, Still Unsigned 0' })
    ).toBeTruthy()
    expect(content.getByRole('tab', { name: 'All 3' }).getAttribute('aria-selected')).toBe('true')
    expect(content.getByText('Longest Wait First')).toBeTruthy()
    expect(content.getByText('Recorded, Date Missing')).toBeTruthy()
    const undated = content.getByRole('link', { name: 'B-01-01' })
    expect(undated.getAttribute('href')).toBe('/bookings/BK-A-DATED')
    fireEvent.mouseDown(content.getByRole('tab', { name: 'Not Sent For Signing 1' }))
    expect(content.queryByRole('link', { name: 'B-01-01' })).toBeNull()
    expect(within(content.getByRole('table')).getByText('Not Recorded')).toBeTruthy()

    const method = methodFor(pane)
    expect(method.textContent).toMatch(/3 approved bookings.*RM 950,000/)
    expect(method.textContent).toMatch(/Loan approval does not verify legal readiness or an LO signature/i)
  })

  it('groups unsigned bookings and shows older cases and unknown progress dates', () => {
    renderReports()
    const pane = selectReport('Where Bookings Are Waiting')
    const content = within(pane)

    expectFigure(pane, 'Unsigned Bookings', '3')
    expectFigure(pane, 'Booking Value', 'RM 1.6m')
    expectFigure(pane, '30 Days Or Older', '1')
    expectFigure(pane, 'Longest In One Stage', '45 d')
    expect(
      content.getByRole('img', { name: /Who Holds The Next Move: Bank 2 · RM 1.2m, Buyer 1 · RM 425.0k/ })
    ).toBeTruthy()
    expect(
      content.getByRole('img', { name: /Longest In Stage: Bank 45 d, Buyer No Recorded Progress Date/ })
    ).toBeTruthy()
    expect(content.getByRole('tab', { name: 'All 3' }).getAttribute('aria-selected')).toBe('true')
    expect(content.getByRole('tab', { name: 'Bank 2' })).toBeTruthy()
    expect(content.getByText('Longest In Stage First')).toBeTruthy()
    expect(content.getByText('With Bank · 45 d')).toBeTruthy()
    expect(content.getByText('Buyer Withdrawal To Be Reviewed')).toBeTruthy()
    fireEvent.mouseDown(content.getByRole('tab', { name: 'Buyer 1' }))
    expect(within(content.getByRole('table')).getByText(/No Recorded Progress Date/)).toBeTruthy()
    expect(content.queryByRole('link', { name: 'D-01-01' })).toBeNull()

    const method = methodFor(pane)
    expect(method.textContent).toMatch(/including 1 that is 30 days or older/i)
    expect(within(method).getByText('RM 1,200,000')).toBeTruthy()
    expect(within(method).getByText('RM 425,000')).toBeTruthy()
    expect(method.textContent).toContain(
      'Ages measure time in the recorded stage, not time with the current bank or person. A later bank submission does not reset the clock for the same stage.'
    )
    expect(method.textContent).toMatch(/buyer withdrawal is shown as a release review/i)
  })

  it('shows the stage-rate samples and distinct completed turnaround measures', () => {
    renderReports()
    const pane = selectReport('Conversion And Turnaround')
    const content = within(pane)

    expectFigure(pane, 'Signed By Day 30', '\u2014')
    expectFigure(pane, 'Median Booking To SPA', '15 d')
    expectFigure(pane, 'Median Approval To SPA', '8 d')
    expectFigure(pane, 'Signed Bookings Measured', '2')
    expect(
      content.getByRole('img', { name: 'Signed By Day 30, By Stage: Booked 50%, With Bank 38%, Loan Approved 50%' })
    ).toBeTruthy()
    expect(content.queryByText('Loan Agreement')).toBeNull()
    expect(content.getByRole('tab', { name: 'Signed Bookings 2' })).toBeTruthy()
    expect(content.getByText('Most Recent First')).toBeTruthy()
    const signed = content.getByRole('link', { name: 'E-01-01' })
    expect(signed.getAttribute('href')).toBe('/bookings/BK-TURN-1')
    expect(within(signed.closest('tr')!).getByText('8 d')).toBeTruthy()
    const noApproval = content.getByRole('link', { name: 'E-01-02' }).closest('tr')!
    expect(within(noApproval).getAllByText('\u2014')).toHaveLength(2)

    const method = methodFor(pane)
    expect(method.textContent).toContain(
      'Among bookings that reached each stage and have a known 30-day outcome, the rate shows how many signed by day 30.'
    )
    expect(method.textContent).toContain('2 of 4')
    expect(method.textContent).toContain('1 signed booking')
  })

  it('shows exits, second-bank outcomes and financing reviews in their own tabs', () => {
    renderReports()
    const pane = selectReport('Lost Bookings')
    const content = within(pane)

    expectFigure(pane, 'Cancelled Or Lapsed', '2')
    expectFigure(pane, 'Booking Value', 'RM 1.1m')
    expectFigure(pane, 'Median Days To Exit', '15 d')
    expectFigure(pane, 'Need A Financing Review', '1')
    expect(
      content.getByRole('img', {
        name: 'Confirmed Cause: Loan Rejected 1 · RM 600.0k, No Signal Recorded 1 · RM 500.0k'
      })
    ).toBeTruthy()
    expect(
      content.getByRole('img', { name: 'Second Bank Tried, 2: Signed 1, Cancelled Or Lapsed 0, Still Open 1' })
    ).toBeTruthy()
    expect(content.getByRole('tab', { name: 'Exits 2' }).getAttribute('aria-selected')).toBe('true')
    expect(content.getByText('Highest Value First')).toBeTruthy()
    expect(content.getByRole('columnheader', { name: 'Outcome' })).toBeTruthy()
    fireEvent.mouseDown(content.getByRole('tab', { name: 'Financing Reviews 1' }))
    expect(content.getByRole('link', { name: 'G-01-03' }).getAttribute('href')).toBe('/bookings/BK-REVIEW')
    fireEvent.mouseDown(content.getByRole('tab', { name: 'Second Bank 2' }))
    expect(content.getByRole('columnheader', { name: 'Resubmitted' })).toBeTruthy()

    const method = methodFor(pane)
    expect(method.textContent).toMatch(/1 cancellation and 1 lapse, with RM 1,100,000 in booked value/)
    expect(within(method).getByText('RM 600,000')).toBeTruthy()
    expect(within(method).getByText('RM 500,000')).toBeTruthy()
    expect(method.textContent).toMatch(/not recognized revenue lost or permanent stock loss/i)
    expect(method.textContent).toMatch(
      /2 bookings that went to another bank after a rejection, 1 completed booking, 1 signed, and 1 still open/i
    )
    expect(method.textContent).toMatch(/may be small/i)
    expect(method.textContent).toMatch(/no recoverable money or units are forecast/i)
  })

  it('folds the secondary charts into the method on short windows', () => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media === '(max-height: 899px)',
      addEventListener: () => {},
      removeEventListener: () => {}
    }))
    try {
      renderReports()
      const folded = [
        ['Signing Outlook', /^Expected By Stage:/],
        ['Approved, Awaiting SPA', /Sent For Signing: Next 30 Days/],
        ['Where Bookings Are Waiting', /Longest In Stage: Bank/],
        ['Conversion And Turnaround', /Signed By Day 30, By Stage: Booked/],
        ['Lost Bookings', /Held Off The Market: Unit-Days/]
      ] as const
      for (const [title, name] of folded) {
        const pane = selectReport(title)
        expect(within(pane).queryByRole('img', { name })).toBeNull()
        expect(within(methodFor(pane)).getByRole('img', { name })).toBeTruthy()
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('pages through the signing bookings when more than 15 rows are available', () => {
    const bookings = Array.from({ length: 16 }, (_, index) => ({
      ...row(`BK-P-${index + 1}`, { unit: `P-${index + 1}` }),
      probability: 1 - index / 20,
      deadline: INSIGHTS.asOf
    }))
    renderReports({ ...INSIGHTS, outlook: bookings })
    const pane = within(selectReport('Signing Outlook'))
    expect(pane.getByText('Showing 1 To 15 Of 16')).toBeTruthy()
    expect(pane.queryByRole('link', { name: 'P-16' })).toBeNull()
    fireEvent.click(pane.getByRole('button', { name: 'Next Page' }))
    expect(pane.getByText('Showing 16 To 16 Of 16')).toBeTruthy()
    expect(pane.getByRole('link', { name: 'P-16' }).getAttribute('href')).toBe('/bookings/BK-P-16')
  })

  it('keeps every report meaningful when statistical history and operational rows are empty', () => {
    renderReports(EMPTY)
    const outlook = within(selectReport('Signing Outlook'))
    expect(outlook.getByRole('status').textContent).toMatch(/needs more resolved booking history/i)
    expect(outlook.getAllByText('\u2014')).toHaveLength(2)
    expect(outlook.queryByRole('img', { name: /Expected SPAs grouped by the week/ })).toBeNull()
    fireEvent.mouseDown(outlook.getByRole('tab', { name: 'Sent For Signing 0' }))
    expect(outlook.getByText(/no confirmed sent-for-signing dates fall within/i)).toBeTruthy()
    expect(outlook.getByText(/11 Oct 2026 Through 10 Nov 2026/)).toBeTruthy()

    const lost = selectReport('Lost Bookings')
    expect(methodFor(lost).textContent).toContain(
      'No completed bookings that went to another bank after a rejection are recorded.'
    )
    const lostContent = within(lost)
    fireEvent.mouseDown(lostContent.getByRole('tab', { name: 'Second Bank 0' }))
    expect(lostContent.getByText('No bookings are recorded as going to another bank after a rejection.')).toBeTruthy()
    fireEvent.mouseDown(lostContent.getByRole('tab', { name: 'Financing Reviews 0' }))
    expect(lostContent.getByText(/no open rejected bookings are waiting for a financing review/i)).toBeTruthy()

    const conversion = selectReport('Conversion And Turnaround')
    expectFigure(conversion, 'Median Booking To SPA', '\u2014')
    expectFigure(conversion, 'Median Approval To SPA', '\u2014')
  })
})

// Issue #75: the sponsor's one number, and "how often were you right?", answered on screen.
describe('ForecastReports with the bookings behind them', () => {
  const booking = (id: string, bookingDate: string): Booking => ({
    id,
    project: 'Residensi Ujian',
    unit: `A-01-${id.slice(-2)}`,
    priceRm: 500000,
    bookingDate,
    buyer: {
      name: 'Test Buyer',
      ic: '000000-00-0000',
      phone: '+60 00-000 0000',
      age: 30,
      grossMonthlyIncomeRm: 10000,
      monthlyCommitmentsRm: 0,
      propertiesOwned: 0
    },
    salesOwner: 'Nurul Aina',
    loanOwner: 'Tan Mei Ling',
    legalFirm: 'Test Chambers'
  })
  const event = (bookingId: string, kind: EventKind, on: string): CaseEvent => ({
    id: `EV-${bookingId}-${kind}`,
    bookingId,
    applicationId: null,
    track: 'sales',
    kind,
    occurredAt: `${on}T12:00:00+08:00`,
    recordedAt: `${on}T18:00:00+08:00`,
    reportedBy: 'Test',
    verifiedBy: 'Test',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null
  })

  function renderWith(insights: ForecastInsights, dataset: Dataset, reach: HistoryReach = 'all') {
    return render(
      <MemoryRouter>
        <ForecastReports insights={insights} dataset={dataset} reach={reach} />
      </MemoryRouter>
    )
  }

  it('reports the latest final four-week intake as N of M signed by day 30, exits kept in the count', () => {
    const bookings = [
      booking('BK-01', '2026-08-20'),
      booking('BK-02', '2026-08-25'),
      booking('BK-03', '2026-09-01'),
      booking('BK-04', '2026-09-05'),
      booking('BK-05', '2026-07-01'),
      booking('BK-06', '2026-09-20')
    ]
    const events = [
      ...bookings.map((b) => event(b.id, 'booked', b.bookingDate)),
      event('BK-01', 'spa_signed', '2026-09-05'),
      event('BK-02', 'cancelled', '2026-09-10'),
      event('BK-04', 'spa_signed', '2026-10-10'),
      event('BK-05', 'spa_signed', '2026-07-20')
    ]
    renderWith(INSIGHTS, { bookings, applications: [], events })
    const pane = selectReport('Conversion And Turnaround')
    const content = within(pane)
    const outcomes = 'Signed By Day 30 1, Signed Later 1, Cancelled Or Lapsed 1'
    expect(content.getByLabelText('Booked From, 15 Aug 2026')).toBeTruthy()
    expect(content.getByLabelText('Booked To, 11 Sep 2026')).toBeTruthy()
    expectFigure(pane, 'Signed By Day 30, 1 Of 4', '25%')
    expect(
      content.getByRole('img', { name: `What Happened To 4 Bookings: ${outcomes}, Still Unsigned 1` })
    ).toBeTruthy()
    const method = methodFor(pane)
    expect(method.textContent).toContain('1 cancellation or lapse, kept in the count.')
    expect(method.textContent).toContain('1 booking signed after day 30')
    expect(method.textContent).toContain('this result is final')
    expect(method.textContent).toContain('the booking-day-30 estimate is not part of it')
    const rail = within(screen.getByRole('navigation', { name: 'Reports' }))
    expect(rail.getByRole('button', { name: /Conversion And Turnaround/ }).textContent).toContain(
      '25%Signed By Day 30 · 15 d Median'
    )

    fireEvent.click(content.getByRole('button', { name: 'How This Is Counted' }))
    fireEvent.click(content.getByLabelText('Booked To, 11 Sep 2026'))
    fireEvent.click(screen.getByLabelText('Sunday, September 20th, 2026'))
    expect(content.queryByRole('img', { name: /What Happened To 4 Bookings/ })).toBeNull()
    expect(
      content.getByRole('img', { name: `What Happened To 5 Bookings: ${outcomes}, Still Unsigned 2` })
    ).toBeTruthy()
    expect(content.getByText(/some bookings have not reached day 30, so this result is not final/i)).toBeTruthy()
    expectFigure(pane, 'Signed By Day 30, 1 Of 5', '20%')
    expect(rail.getByRole('button', { name: /Conversion And Turnaround/ }).textContent).toContain(
      '20%Signed By Day 30 · 15 d Median'
    )
  })

  it('states when the selected dates include no bookings', () => {
    renderWith(EMPTY, { bookings: [], applications: [], events: [] })
    const pane = selectReport('Conversion And Turnaround')
    expectFigure(pane, 'Signed By Day 30, 0 Of 0', '\u2014')
    expect(within(pane).getByText('No bookings were made between these dates.')).toBeTruthy()
    expect(within(pane).queryByRole('img', { name: /What Happened/ })).toBeNull()
  })

  it('shows the accuracy check in How This Is Counted, including where the method was over-confident', () => {
    const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
    const dataset: Dataset = {
      bookings: [...generated.bookings, ...STORIES.map((s) => s.booking)],
      applications: [...generated.applications, ...STORIES.flatMap((s) => s.applications)],
      events: [...generated.events, ...STORIES.flatMap((s) => s.events)]
    }
    renderWith({ ...INSIGHTS, asOf: REFERENCE_DATE }, dataset)
    const pane = selectReport('Signing Outlook')
    const method = within(pane).getByRole('button', { name: 'How This Is Counted' })
    expect(method.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(method)
    expect(method.getAttribute('aria-expanded')).toBe('true')
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toContain('History sample: 22 resolved bookings, 11 signed by booking day 30')
    expect(within(dialog).getByText(/buyer withdrawal without recorded closure stays in the estimate/i)).toBeTruthy()
    expect(within(dialog).getByText(/1 unsigned booking aged 30 days or older is outside this estimate/i)).toBeTruthy()

    expect(dialog.textContent).toContain(
      'Accuracy check: at 19 Aug 2026, the method expected 9.9 signings by booking day 30; 10 happened.'
    )
    expect(dialog.textContent).toContain(
      'It was over-confident in the 50–75% band (54% expected, 40% happened, 10 bookings).'
    )
    expect(within(dialog).getByText('Not measured on real bookings.')).toBeTruthy()
    expect(dialog.textContent).not.toMatch(/Brier|backtest/i)
  })

  // A Loan or Legal view drops a booking as it signs, so a check on it would count only what is left.
  it('names a Sales Admin’s own bookings, and shows neither check on a view that keeps only assigned bookings', () => {
    const bookings = [booking('BK-01', '2026-08-20'), booking('BK-02', '2026-08-25')]
    const events = [
      ...bookings.map((b) => event(b.id, 'booked', b.bookingDate)),
      event('BK-01', 'spa_signed', '2026-09-05')
    ]
    const own = renderWith(INSIGHTS, { bookings, applications: [], events }, 'own')
    const pane = selectReport('Conversion And Turnaround')
    expectFigure(pane, 'Signed By Day 30, 1 Of 2 Of Your Bookings', '50%')
    expect(methodFor(pane).textContent).toContain('1 of 2 of your bookings signed by booking day 30 (50%).')
    const ownOutlook = selectReport('Signing Outlook')
    expect(methodFor(ownOutlook).textContent).toMatch(/accuracy check on your bookings/i)
    own.unmount()

    renderWith(INSIGHTS, { bookings, applications: [], events }, 'assigned')
    const outlook = selectReport('Signing Outlook')
    fireEvent.click(within(outlook).getByRole('button', { name: 'How This Is Counted' }))
    expect(screen.getByRole('dialog').textContent).toMatch(/accuracy check: not shown here\..*signed bookings leave/i)
    const assigned = selectReport('Conversion And Turnaround')
    expectFigure(assigned, 'Not Shown Here', '\u2014')
    expect(within(assigned).queryByRole('heading', { name: 'Intake' })).toBeNull()
    expect(methodFor(assigned).textContent).toMatch(/not shown here\..*signed bookings leave/i)
  })
})
