/**
 * Every tour step, pointed at the real page it walks through.
 *
 * `tourSteps.test.ts` can only tell that a target is shaped like a selector.
 * This mounts the app the way `main.tsx` does, router, persona, snapshot, with
 * a mocked snapshot carrying enough for every step to draw the thing it names,
 * and asks `document.querySelector` for each step's own target. A renamed
 * attribute, a target left on a card that only renders with data, or a step
 * pointed at a page that no longer holds it fails here rather than in front of
 * a person halfway through a walkthrough.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseEvent, CaseSummary, Extraction, IsoDate, Message, Snapshot, Task } from '@mortar/core'
import { PERSONA_STAFF, summarizeCases } from '@mortar/core'
import { buildSnapshot } from '@/components/bookings/__tests__/snapshotFixture'
import { PERSONAS, type Persona } from '@/lib/persona'
import { TOUR_STEPS } from './tourSteps'

const BASE = buildTourSnapshot()
/** The first case still awaiting an SPA appointment: the step the panel opens on. */
const CASE_ID = (BASE.cases.find((entry) => entry.stallReasons.length > 0) ?? BASE.cases[0]).bookingId

vi.mock('@/lib/api', async (importOriginal) => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const { DEFAULT_PROJECT_SETTINGS } = await import('@mortar/core')
  const { ApiError } = await importOriginal<typeof import('@/lib/api')>()
  return {
    ApiError,
    fetchInventory: vi.fn(async () => ({ held: [] })),
    fetchLayouts: vi.fn(async () => ({ plans: [], rules: [], siteUnits: 0 })),
    fetchRenovationPackages: vi.fn(async () => []),
    fetchProjectSettings: vi.fn(async () => ({ settings: DEFAULT_PROJECT_SETTINGS })),
    saveProjectSettings: vi.fn(async (settings: unknown) => ({ settings })),
    fetchSnapshot: vi.fn(async () => BASE.snapshot),
    fetchHealth: vi.fn(async () => ({ ok: true, channelSummary: true })),
    sendWeeklySummary: vi.fn(async () => ({ sent: true })),
    fetchSignals: vi.fn(async () => fixture.SIGNALS_9001),
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
    reviewEvent: vi.fn(async () => ({})),
    extractMessage: vi.fn(async () => ({})),
    postMessage: vi.fn(async () => ({ message: {}, extraction: fixture.EXTRACTION_9001, event: null })),
    postEvent: vi.fn(async () => ({})),
    postApplication: vi.fn(async () => ({})),
    postTask: vi.fn(async () => ({})),
    updateTask: vi.fn(async () => ({})),
    deleteBooking: vi.fn(async () => ({})),
    importBookings: vi.fn(async () => ({ importId: 'IMP-TOUR', bookings: [] })),
    undoImport: vi.fn(async () => ({ removed: [] }))
  }
})

// The date fields open inline: Radix's popover positioning stalls jsdom (see inlinePopover).
vi.mock('@/components/sales-chart/webgl', () => ({ canUseWebGL: () => false }))
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))
vi.mock('@/components/ui/toastConfig', () => ({ notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

import { SnapshotProvider } from '@/lib/data'
import { PersonaProvider } from '@/lib/persona'
import { selectProfile } from '@/lib/session'
import { profileForPersona } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { App } from '@/App'

/**
 * Where a step lands, and what proves it: a link on every page but the case
 * one, and the case page names its booking in the breadcrumb rather than in a
 * heading. The breadcrumb is read on every page because it is the one piece of
 * the shell that has to agree with the route, so an anchor can never be found
 * on a page the walkthrough did not actually reach.
 */
const BREADCRUMB: Partial<Record<string, RegExp>> = {
  '/chase': /^Overview$/,
  '/chase?view=all': /^Overview$/,
  '/bookings': /^Bookings$/,
  '/bookings/:id': new RegExp(`^Booking ${CASE_ID}$`),
  '/sales-chart': /^Sales Chart$/,
  '/forecast': /^Forecast$/,
  '/legal': /^Legal$/,
  '/team': /^Team$/,
  '/documents/upload': /^Upload A Document$/,
  '/import': /^Add Bookings$/,
  '/settings': /^Settings$/
}
const PAGE_OF: Record<string, string> = {
  '/chase': 'Overview',
  '/chase?view=all': 'Overview',
  '/bookings': 'Bookings',
  '/bookings/:id': 'The Case Page',
  '/sales-chart': 'Sales Chart',
  '/forecast': 'Forecast',
  '/legal': 'Legal',
  '/team': 'Team',
  '/documents/upload': 'Upload Document',
  '/import': 'Add Bookings',
  '/settings': 'Settings'
}

/** The route a step lands on. `TourProvider` resolves `:id` to the first stalled
 * case, so the anchors are checked against the same case the walkthrough opens. */
function entryFor(route: string) {
  return route === '/bookings/:id' ? `/bookings/${CASE_ID}` : route
}

function renderTour(persona: Persona, entry: string) {
  window.localStorage.setItem('mortar.persona', persona)
  // The active profile is read once at import; choose this tour's profile for each render.
  selectProfile(profileForPersona(persona))
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ThemeProvider>
        <PersonaProvider>
          <SnapshotProvider>
            <App />
          </SnapshotProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}

describe('tour anchors', () => {
  beforeAll(() => {
    // Radix places popovers, tooltips and select menus with floating-ui, which
    // needs observers, pointer capture and scrolling that jsdom lacks.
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
  })

  beforeEach(() => {
    window.localStorage.clear()
  })

  for (const { id: persona } of PERSONAS) {
    for (const [index, step] of TOUR_STEPS[persona].entries()) {
      const name = `${persona} step ${index + 1}: ${step.label}`

      it(`${name} has its anchor on ${PAGE_OF[step.route] ?? step.route}`, async () => {
        const crumb = BREADCRUMB[step.route]
        if (!crumb) throw new Error(`Missing breadcrumb for ${step.route}`)
        renderTour(persona, entryFor(step.route))
        // Shell anchors live in the sidebar drawer, which the top bar opens.
        if (
          step.target === '[data-tour="sidebar-nav"]' ||
          step.target === '[data-tour="add-menu"]' ||
          step.target === '[data-tour="profile-menu"]'
        ) {
          fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
        }
        // Collapsed anchors: open the section that draws them, as a person would.
        if (step.target === '[data-tour="forecast-reports"]') {
          await waitFor(() => expect(screen.getByRole('button', { name: /Detailed Reports/ })).toBeTruthy(), {
            timeout: 3000
          })
          fireEvent.click(screen.getByRole('button', { name: /Detailed Reports/ }))
        }
        if (step.target === '[data-tour="case-ai-suggests"]') {
          await waitFor(
            () => expect(screen.getAllByRole('button', { name: 'Review Reading' }).length).toBeGreaterThan(0),
            { timeout: 3000 }
          )
          const review = screen.getAllByRole('button', { name: 'Review Reading' }).at(0)
          if (review) fireEvent.click(review)
        }
        // Both halves wait: the breadcrumb for the route, the target for the
        // data, since a card or a queue only draws once the snapshot has landed.
        await waitFor(
          () => {
            expect(breadcrumbs().at(-1)).toMatch(crumb)
            expect(document.querySelector(step.target), `${name} has no element for ${step.target}`).toBeTruthy()
          },
          { timeout: 3000 }
        )
      })
    }
  }
})

/** The breadcrumb labels the nav is showing, full ones and the mobile short form alike. */
function breadcrumbs() {
  return [...document.querySelectorAll('nav span span')].map((span) => span.textContent ?? '')
}

/**
 * One mocked snapshot, built to draw every anchor: the shared bookings fixture
 * for the ledger and the case page, then the few records the other pages hold
 * back until there is something to show: open work for My Queue and two approved,
 * unsigned cases with a panel firm each. One case has an appointment.
 */
function buildTourSnapshot(): { snapshot: Snapshot; cases: CaseSummary[] } {
  const shared = buildSnapshot()
  const asOf = shared.meta.referenceDate
  const today = new Date(`${asOf}T00:00:00+08:00`)
  const on = (offset: number): IsoDate => {
    const date = new Date(today)
    date.setDate(date.getDate() + offset)
    return date.toISOString().slice(0, 10)
  }

  // Two cases in the legal waiting room, one panel firm each: one still to be
  // scheduled, one whose appointment date has gone by unsigned.
  const legal: { firm: string; appointment: IsoDate | null }[] = [
    { firm: 'Kuan & Teh Advocates', appointment: null },
    { firm: 'Lim Yap & Associates', appointment: on(-40) }
  ]

  const bookings: Snapshot['bookings'] = legal.map((entry, index) => ({
    id: `BK-8${index}01`,
    project: 'Aster Heights',
    unit: `E-0${index + 1}-02`,
    priceRm: 470000 + index * 140000,
    bookingDate: on(-70 - index),
    buyer: {
      name: index === 0 ? 'Siti Hajar Binti Omar' : 'Arjun Pillai',
      ic: '000000-00-XXXX',
      phone: '+60 00-000 XXXX',
      age: 34 + index,
      grossMonthlyIncomeRm: 8500 + index * 1500,
      monthlyCommitmentsRm: 1200,
      propertiesOwned: 0
    },
    salesOwner: 'Nurul Aina',
    loanOwner: 'Tan Mei Ling',
    legalFirm: entry.firm
  }))

  const events: CaseEvent[] = legal.flatMap((entry, index) => {
    const booked = confirmed('booked', bookings[index].id, bookings[index].bookingDate)
    const approved = confirmed('loan_approved', bookings[index].id, on(-50 - index))
    if (!entry.appointment) return [booked, approved]
    // A date still to come reads as a plan; one long past reads as a chase.
    return [
      booked,
      approved,
      confirmed('spa_appointment_set', bookings[index].id, on(-35), `Appointment On ${entry.appointment}`)
    ]
  })

  // One open task per persona, so Open Tasks is never empty for the reader.
  const tasks: Task[] = legal.map((_, index) => {
    const persona: Persona = index === 0 ? 'legal-admin' : 'loan-admin'
    return {
      id: `TASK-8${index}01`,
      bookingId: bookings[index].id,
      action: 'schedule_spa',
      title: `Book The SPA Appointment For ${bookings[index].id}`,
      ownerRole: persona === 'legal-admin' ? 'legal' : 'loan_admin',
      ownerName: PERSONA_STAFF[persona].name,
      dueOn: on(-3),
      status: 'open',
      origin: 'staff',
      createdAt: `${on(-6)}T09:00:00+08:00`,
      completedAt: null
    }
  })

  // One pending Mortar AI proposal on the first stalled case, so the case page
  // draws its Mortar AI Suggests block. The extraction, its message and the
  // provisional loan event must agree, or the panel shows no reading.
  const preliminary = summarizeCases(
    {
      bookings: [...shared.bookings, ...bookings],
      applications: shared.applications,
      events: [...shared.events, ...events],
      tasks: [...shared.tasks, ...tasks]
    },
    asOf
  )
  const tourCaseId = preliminary.find((entry) => entry.stallReasons.length > 0)?.bookingId ?? shared.bookings[0].id
  const tourMessage: Message = {
    id: 'MSG-TOUR-1',
    bookingId: tourCaseId,
    senderRole: 'banker',
    senderName: 'Aisha Rahman',
    language: 'en',
    sentAt: `${on(-2)}T10:00:00+08:00`,
    body: 'Please send the latest three months payslips for this booking.',
    origin: 'fixture'
  }
  const tourExtraction: Extraction = {
    messageId: tourMessage.id,
    event: { value: 'documents_requested', probabilities: { documents_requested: 0.94 }, confidence: 0.91 },
    document: { value: 'payslip', probabilities: { payslip: 0.97 }, confidence: 0.93 },
    owner: { value: 'loan_admin', probabilities: { loan_admin: 0.8 }, confidence: 0.88 },
    withdrawalRisk: 0.05,
    needsAction: 0.95,
    meta: { source: 'cache', stale: false, latencyMs: null }
  }
  const tourProposal: CaseEvent = {
    id: 'EV-TOUR-J1',
    bookingId: tourCaseId,
    applicationId: shared.applications.find((entry) => entry.bookingId === tourCaseId)?.id ?? null,
    track: 'loan',
    kind: 'documents_requested',
    occurredAt: `${on(-2)}T10:05:00+08:00`,
    recordedAt: `${on(-2)}T10:05:00+08:00`,
    reportedBy: 'Jev',
    verifiedBy: null,
    status: 'provisional',
    source: 'jev',
    messageId: tourMessage.id,
    document: 'payslip',
    note: '94% Probability'
  }

  const snapshot: Snapshot = {
    ...shared,
    bookings: [...shared.bookings, ...bookings],
    events: [...shared.events, ...events, tourProposal],
    tasks: [...shared.tasks, ...tasks],
    messages: [...shared.messages, tourMessage],
    extractions: [...shared.extractions, tourExtraction]
  }
  const cases = summarizeCases(
    {
      bookings: snapshot.bookings,
      applications: snapshot.applications,
      events: snapshot.events,
      tasks: snapshot.tasks
    },
    snapshot.meta.referenceDate
  )
  return { snapshot, cases }
}

function confirmed(kind: CaseEvent['kind'], bookingId: string, day: IsoDate, note: string | null = null): CaseEvent {
  return {
    id: `EV-${bookingId}-${kind}`,
    bookingId,
    applicationId: null,
    track: kind === 'booked' ? 'sales' : 'loan',
    kind,
    occurredAt: `${day}T10:00:00+08:00`,
    recordedAt: `${day}T10:05:00+08:00`,
    reportedBy: 'Nurul Aina',
    verifiedBy: 'Nurul Aina',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note
  }
}
