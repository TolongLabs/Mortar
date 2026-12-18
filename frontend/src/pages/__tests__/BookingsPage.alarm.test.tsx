import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import {
  PLAYBOOKS,
  REFERENCE_DATE,
  type Booking,
  type CaseEvent,
  type CaseSummary,
  type LoanApplication,
  type Snapshot
} from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { fetchSnapshot } from '@/lib/api'
import { BookingsPage } from '@/pages/BookingsPage'
import { booking as baseBooking, stalledCase } from './mockSnapshot'

Element.prototype.scrollIntoView = vi.fn()

const coreMocks = vi.hoisted(() => ({
  overrideCases: null as CaseSummary[] | null
}))

vi.mock('@mortar/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mortar/core')>()
  return {
    ...actual,
    summarizeCases: vi.fn(
      (...args: Parameters<typeof actual.summarizeCases>) => coreMocks.overrideCases ?? actual.summarizeCases(...args)
    )
  }
})

vi.mock('@/lib/api', () => ({
  fetchTellContext: vi.fn(async () => ({ offers: {}, bankers: {} })),
  fetchSnapshot: vi.fn(),
  fetchSignals: vi.fn(async () => null),
  fetchPlaybooks: vi.fn(async () => null),
  reviewEvent: vi.fn(async () => ({})),
  extractMessage: vi.fn(async () => ({})),
  postMessage: vi.fn(async () => ({})),
  postTask: vi.fn(async () => ({})),
  deleteBooking: vi.fn(async () => ({})),
  updateTask: vi.fn(async () => ({})),
  importBookings: vi.fn(async () => ({ importId: 'IMP-TEST', bookings: [] }))
}))

function makeBooking(id: string, overrides: Partial<Booking> = {}): Booking {
  return baseBooking(id, {
    unit: `A-01-${id.slice(-2)}`,
    bookingDate: '2026-09-01',
    buyer: {
      name: `Buyer ${id}`,
      ic: `000000-00-${id.slice(-4)}`,
      phone: `+60 00-000 ${id.slice(-4)}`,
      age: 32,
      grossMonthlyIncomeRm: 9000,
      monthlyCommitmentsRm: 500,
      propertiesOwned: 0
    },
    ...overrides
  })
}

function makeEvent(
  bookingId: string,
  kind: CaseEvent['kind'],
  occurredAt: string,
  applicationId: string | null = null
): CaseEvent {
  return {
    id: `EV-${bookingId}-${kind}`,
    bookingId,
    applicationId,
    track: 'loan',
    kind,
    occurredAt,
    recordedAt: occurredAt,
    reportedBy: 'Staff',
    verifiedBy: null,
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null
  }
}

function makePendingApp(bookingId: string, submittedOn: string): LoanApplication {
  return {
    id: `APP-${bookingId}`,
    bookingId,
    bank: 'Crestline Bank',
    amountRm: 450000,
    submittedOn,
    status: 'pending'
  }
}

function makeSnapshot(bookings: Booking[], events: CaseEvent[], applications: LoanApplication[] = []): Snapshot {
  return {
    meta: { seed: 20260918, referenceDate: REFERENCE_DATE, resetAt: null },
    bookings,
    applications,
    events,
    messages: [],
    playbooks: PLAYBOOKS,
    tasks: [],
    extractions: [],
    signals: [],
    nextActions: []
  }
}

/** The table row of a booking, found by its Select checkbox. */
const rowOf = (id: string) =>
  screen.getAllByRole('row').find((row) => within(row).queryByRole('checkbox', { name: `Select ${id}` }))!
const findRow = (id: string) => waitFor(() => rowOf(id)).then(() => rowOf(id))
/** Opens a row in place and returns its details (the alarm now lives in the fold). */
const openDetails = (id: string) => {
  const row = rowOf(id)
  fireEvent.click(row)
  return row.nextElementSibling as HTMLElement
}

function renderBookings() {
  return render(
    <MemoryRouter initialEntries={['/bookings']}>
      <PersonaProvider initialPersona="manager">
        <SnapshotProvider>
          <Routes>
            <Route path="/bookings" element={<BookingsPage />} />
          </Routes>
        </SnapshotProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

describe('BookingsPage alarm and high-risk tint (T3)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
    coreMocks.overrideCases = null
  })

  it('shows Stuck with the first stall reason in danger tone, never Slow, when stallReasons is non-empty (AC5)', async () => {
    const b1 = makeBooking('BK-9001', { priceRm: 680000 })
    const snap = makeSnapshot(
      [b1],
      [makeEvent('BK-9001', 'booked', '2026-09-01T09:00:00+08:00')],
      [makePendingApp('BK-9001', '2026-09-02')]
    )
    vi.mocked(fetchSnapshot).mockResolvedValue(snap)
    coreMocks.overrideCases = [
      stalledCase('BK-9001', {
        daysSinceEvidence: 12,
        applications: [
          {
            applicationId: 'APP-BK-9001',
            bank: 'Crestline Bank',
            status: 'pending',
            pendingSince: '2026-09-02'
          }
        ],
        stallReasons: ['Application Undecided For 10 Working Days', 'No Update For 12 Days']
      })
    ]

    renderBookings()
    await findRow('BK-9001')
    const row = openDetails('BK-9001')
    const stuckBadge = within(row).getByText('Stuck')
    expect(stuckBadge.className).toMatch(/v2-danger/)
    expect(within(row).getByText('Application Undecided For 10 Working Days')).toBeTruthy()
    expect(within(row).queryByText('Slow')).toBeNull()
  })

  it('shows Slow in warning tone at 4+ waiting days when not stuck, and nothing below 4 days (AC5)', async () => {
    const bSlow = makeBooking('BK-9002', { priceRm: 500000 })
    const bBoundary = makeBooking('BK-9003', { priceRm: 450000 })
    const snap = makeSnapshot(
      [bSlow, bBoundary],
      [
        makeEvent('BK-9002', 'booked', '2026-09-11T09:00:00+08:00'),
        makeEvent('BK-9003', 'booked', '2026-09-12T09:00:00+08:00')
      ],
      [makePendingApp('BK-9002', '2026-09-11'), makePendingApp('BK-9003', '2026-09-12')]
    )
    vi.mocked(fetchSnapshot).mockResolvedValue(snap)
    coreMocks.overrideCases = [
      stalledCase('BK-9002', {
        daysSinceEvidence: 4,
        applications: [
          { applicationId: 'APP-BK-9002', bank: 'Crestline Bank', status: 'pending', pendingSince: '2026-09-11' }
        ],
        stallReasons: []
      }),
      stalledCase('BK-9003', {
        daysSinceEvidence: 3,
        applications: [
          { applicationId: 'APP-BK-9003', bank: 'Crestline Bank', status: 'pending', pendingSince: '2026-09-12' }
        ],
        stallReasons: []
      })
    ]

    renderBookings()
    await findRow('BK-9002')
    const slowRow = openDetails('BK-9002')
    const slowBadge = within(slowRow).getByText('Slow')
    expect(slowBadge.className).toMatch(/v2-warning/)
    expect(within(slowRow).queryByText('Stuck')).toBeNull()

    const healthyRow = openDetails('BK-9003')
    expect(within(healthyRow).queryByText('Stuck')).toBeNull()
    expect(within(healthyRow).queryByText('Slow')).toBeNull()
  })

  it('shows no alarm for an SPA-signed booking still on an active stage', async () => {
    const bSigned = makeBooking('BK-9005', { priceRm: 600000 })
    const snap = makeSnapshot(
      [bSigned],
      [makeEvent('BK-9005', 'booked', '2026-09-01T09:00:00+08:00')],
      [makePendingApp('BK-9005', '2026-09-01')]
    )
    vi.mocked(fetchSnapshot).mockResolvedValue(snap)
    coreMocks.overrideCases = [
      stalledCase('BK-9005', {
        stage: 'loan_agreement',
        spaSigned: true,
        daysSinceEvidence: 12,
        applications: [
          { applicationId: 'APP-BK-9005', bank: 'Crestline Bank', status: 'pending', pendingSince: '2026-09-01' }
        ],
        stallReasons: ['Application Undecided For 10 Working Days']
      })
    ]

    renderBookings()
    await findRow('BK-9005')
    const signedRow = openDetails('BK-9005')
    expect(within(signedRow).queryByText('Stuck')).toBeNull()
    expect(within(signedRow).queryByText('Slow')).toBeNull()
    expect(within(signedRow).queryByText('Application Undecided For 10 Working Days')).toBeNull()
  })

  it('shows stuck count, slow count, units held, and RM waiting = stuck + slow values in the summary strip (AC5)', async () => {
    const bStuck = makeBooking('BK-9001', { priceRm: 700000 })
    const bSlow = makeBooking('BK-9002', { priceRm: 500000 })
    const bHealthy = makeBooking('BK-9003', { priceRm: 300000 })
    const bClosed = makeBooking('BK-9004', { priceRm: 900000 })
    const snap = makeSnapshot(
      [bStuck, bSlow, bHealthy, bClosed],
      [
        makeEvent('BK-9001', 'booked', '2026-09-01T09:00:00+08:00'),
        makeEvent('BK-9002', 'booked', '2026-09-10T09:00:00+08:00'),
        makeEvent('BK-9003', 'booked', '2026-09-16T09:00:00+08:00'),
        makeEvent('BK-9004', 'booked', '2026-08-20T09:00:00+08:00'),
        makeEvent('BK-9004', 'cancelled', '2026-08-29T09:00:00+08:00')
      ],
      [
        makePendingApp('BK-9001', '2026-09-01'),
        makePendingApp('BK-9002', '2026-09-10'),
        makePendingApp('BK-9003', '2026-09-16')
      ]
    )
    vi.mocked(fetchSnapshot).mockResolvedValue(snap)
    coreMocks.overrideCases = [
      stalledCase('BK-9001', {
        daysSinceEvidence: 10,
        applications: [
          { applicationId: 'APP-BK-9001', bank: 'Crestline Bank', status: 'pending', pendingSince: '2026-09-01' }
        ],
        stallReasons: ['Buyer Raised A Concern']
      }),
      stalledCase('BK-9002', {
        daysSinceEvidence: 8,
        applications: [
          { applicationId: 'APP-BK-9002', bank: 'Crestline Bank', status: 'pending', pendingSince: '2026-09-10' }
        ],
        stallReasons: []
      }),
      stalledCase('BK-9003', {
        daysSinceEvidence: 2,
        applications: [
          { applicationId: 'APP-BK-9003', bank: 'Crestline Bank', status: 'pending', pendingSince: '2026-09-16' }
        ],
        stallReasons: []
      }),
      stalledCase('BK-9004', {
        stage: 'cancelled',
        daysSinceEvidence: 20,
        applications: [],
        stallReasons: []
      })
    ]

    renderBookings()
    const summary = await screen.findByRole('region', { name: 'Booking Alarm Summary' })
    expect(summary.textContent).toMatch(/1\s*Stuck/i)
    expect(summary.textContent).toMatch(/1\s*Slow/i)
    expect(summary.textContent).toMatch(/3/)
    expect(summary.textContent).toMatch(/RM\s*(1,200,000|1\.2\s*m)/i)
  })

  it('keeps existing risk filter and value sort working alongside the alarm column (AC5)', async () => {
    const bHigh = makeBooking('BK-9001', {
      priceRm: 800000,
      buyer: {
        name: 'Buyer High',
        ic: '000000-00-0001',
        phone: '+60 00-000 0001',
        age: 35,
        grossMonthlyIncomeRm: 3500,
        monthlyCommitmentsRm: 1500,
        propertiesOwned: 0
      }
    })
    const bLow = makeBooking('BK-9002', {
      priceRm: 950000,
      buyer: {
        name: 'Buyer Low',
        ic: '000000-00-0002',
        phone: '+60 00-000 0002',
        age: 32,
        grossMonthlyIncomeRm: 30000,
        monthlyCommitmentsRm: 0,
        propertiesOwned: 0
      }
    })
    const snap = makeSnapshot(
      [bHigh, bLow],
      [
        makeEvent('BK-9001', 'booked', '2026-09-01T09:00:00+08:00'),
        makeEvent('BK-9002', 'booked', '2026-09-16T09:00:00+08:00')
      ],
      [makePendingApp('BK-9001', '2026-09-01'), makePendingApp('BK-9002', '2026-09-16')]
    )
    vi.mocked(fetchSnapshot).mockResolvedValue(snap)

    renderBookings()
    await findRow('BK-9001')

    fireEvent.click(screen.getByRole('button', { name: /^Risk(?::|$)/ }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'High Risk' }))
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Select BK-9002' })).toBeNull())
    expect(rowOf('BK-9001')).toBeTruthy()

    fireEvent.click(screen.getByRole('checkbox', { name: 'All Risk Levels' }))
    await waitFor(() => expect(rowOf('BK-9002')).toBeTruthy())

    const sortBtn = screen.getByRole('button', { name: 'Sort: Stalled Bookings First' })
    fireEvent.keyDown(sortBtn, { key: 'Enter' })
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Highest Value First' }))

    const rows = document.querySelectorAll('tbody tr')
    expect(rows[0]?.textContent).toContain('BK-9002')
    expect(rows[1]?.textContent).toContain('BK-9001')
  })

  it('tints the entire High Risk row pink-red via design tokens for light and dark themes, not low or medium rows (AC6)', async () => {
    const bHigh = makeBooking('BK-9001', {
      priceRm: 700000,
      buyer: {
        name: 'Buyer High',
        ic: '000000-00-0001',
        phone: '+60 00-000 0001',
        age: 36,
        grossMonthlyIncomeRm: 3500,
        monthlyCommitmentsRm: 1500,
        propertiesOwned: 0
      }
    })
    const bMed = makeBooking('BK-9002', {
      priceRm: 550000,
      buyer: {
        name: 'Buyer Medium',
        ic: '000000-00-0002',
        phone: '+60 00-000 0002',
        age: 34,
        grossMonthlyIncomeRm: 6800,
        monthlyCommitmentsRm: 400,
        propertiesOwned: 0
      }
    })
    const bLow = makeBooking('BK-9003', { priceRm: 400000 })
    const snap = makeSnapshot(
      [bHigh, bMed, bLow],
      [
        makeEvent('BK-9001', 'booked', '2026-09-16T09:00:00+08:00'),
        makeEvent('BK-9002', 'booked', '2026-09-16T09:00:00+08:00'),
        makeEvent('BK-9003', 'booked', '2026-09-16T09:00:00+08:00')
      ],
      [
        makePendingApp('BK-9001', '2026-09-16'),
        makePendingApp('BK-9002', '2026-09-16'),
        makePendingApp('BK-9003', '2026-09-16')
      ]
    )
    vi.mocked(fetchSnapshot).mockResolvedValue(snap)

    renderBookings()
    const highRow = await findRow('BK-9001')
    const medRow = rowOf('BK-9002')
    const lowRow = rowOf('BK-9003')

    expect(highRow.className).toContain('bg-v2-high-risk-row')
    expect(medRow.className).not.toContain('bg-v2-high-risk-row')
    expect(lowRow.className).not.toContain('bg-v2-high-risk-row')

    fireEvent.click(within(highRow).getByRole('checkbox', { name: 'Select BK-9001' }))
    expect(highRow.className).toContain('bg-v2-high-risk-row')
    expect(highRow.className).not.toContain('bg-v2-tint-lavender')
    expect(highRow.className).toContain('shadow-[inset_2px_0_var(--v2-data-lavender)]')

    fireEvent.click(within(lowRow).getByRole('checkbox', { name: 'Select BK-9003' }))
    expect(lowRow.className).toContain('bg-v2-tint-lavender')
    expect(lowRow.className).toContain('shadow-[inset_2px_0_var(--v2-data-lavender)]')

    const css = readFileSync(resolve(process.cwd(), 'src/globals.css'), 'utf8')
    const blocksFor = (selector: string) =>
      [...css.matchAll(new RegExp(`${selector}\\s*\\{([\\s\\S]*?)\\n\\}`, 'g'))].map((match) => match[1])
    const hasHighRiskToken = (selector: string) =>
      blocksFor(selector).some((block) => /--v2-high-risk-row:\s*[^;]+;/.test(block))
    expect(hasHighRiskToken(':root')).toBe(true)
    expect(hasHighRiskToken('\\.dark')).toBe(true)
    expect(css).toContain('--color-v2-high-risk-row: var(--v2-high-risk-row);')
  })
})
