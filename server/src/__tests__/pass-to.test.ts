import { describe, expect, test } from 'bun:test'
import { STORIES, type Booking, type CaseEvent, type LoanApplication } from '@mortar/core'
import type { Database } from '../../db'
import { createApp, type App } from '../app'

const openStory = STORIES[0]!

const cancelledBooking: Booking = {
  ...openStory.booking,
  id: 'BK-CANCELLED',
  unit: 'A-12-04'
}
const cancelledEvents: CaseEvent[] = [
  { ...openStory.events[0]!, id: 'EV-CAN-1', bookingId: 'BK-CANCELLED', kind: 'booked' },
  {
    ...openStory.events[0]!,
    id: 'EV-CAN-2',
    bookingId: 'BK-CANCELLED',
    kind: 'cancelled',
    occurredAt: '2026-09-10T10:00:00+08:00',
    recordedAt: '2026-09-10T10:00:00+08:00'
  }
]

const lapsedBooking: Booking = {
  ...openStory.booking,
  id: 'BK-LAPSED',
  unit: 'A-12-05'
}
const lapsedEvents: CaseEvent[] = [
  { ...openStory.events[0]!, id: 'EV-LAP-1', bookingId: 'BK-LAPSED', kind: 'booked' },
  {
    ...openStory.events[0]!,
    id: 'EV-LAP-2',
    bookingId: 'BK-LAPSED',
    kind: 'lapsed',
    occurredAt: '2026-09-10T10:00:00+08:00',
    recordedAt: '2026-09-10T10:00:00+08:00'
  }
]

const disbursedBooking: Booking = {
  ...openStory.booking,
  id: 'BK-DISBURSED',
  unit: 'A-12-06'
}
const disbursedEvents: CaseEvent[] = [
  { ...openStory.events[0]!, id: 'EV-DIS-1', bookingId: 'BK-DISBURSED', kind: 'booked' },
  {
    ...openStory.events[0]!,
    id: 'EV-DIS-2',
    bookingId: 'BK-DISBURSED',
    kind: 'loan_approved',
    track: 'loan',
    occurredAt: '2026-09-08T10:00:00+08:00',
    recordedAt: '2026-09-08T10:00:00+08:00'
  },
  {
    ...openStory.events[0]!,
    id: 'EV-DIS-3',
    bookingId: 'BK-DISBURSED',
    kind: 'spa_signed',
    track: 'legal',
    occurredAt: '2026-09-09T10:00:00+08:00',
    recordedAt: '2026-09-09T10:00:00+08:00'
  },
  {
    ...openStory.events[0]!,
    id: 'EV-DIS-4',
    bookingId: 'BK-DISBURSED',
    kind: 'disbursed',
    track: 'loan',
    occurredAt: '2026-09-10T10:00:00+08:00',
    recordedAt: '2026-09-10T10:00:00+08:00'
  }
]

const spaSignedBooking: Booking = {
  ...openStory.booking,
  id: 'BK-SPA-SIGNED',
  unit: 'A-12-07'
}
const spaSignedEvents: CaseEvent[] = [
  { ...openStory.events[0]!, id: 'EV-SPA-1', bookingId: 'BK-SPA-SIGNED', kind: 'booked' },
  {
    ...openStory.events[0]!,
    id: 'EV-SPA-2',
    bookingId: 'BK-SPA-SIGNED',
    kind: 'spa_signed',
    track: 'legal',
    occurredAt: '2026-09-09T10:00:00+08:00',
    recordedAt: '2026-09-09T10:00:00+08:00'
  }
]

const orphanLoanBooking: Booking = {
  ...openStory.booking,
  id: 'BK-ORPHAN-LOAN',
  unit: 'A-12-08',
  loanOwner: 'No Demo Loan Owner'
}
const orphanLoanEvents: CaseEvent[] = [
  { ...openStory.events[0]!, id: 'EV-ORPHAN-1', bookingId: 'BK-ORPHAN-LOAN', kind: 'booked' }
]

function makeApp() {
  const bookings: Booking[] = [
    openStory.booking,
    cancelledBooking,
    lapsedBooking,
    disbursedBooking,
    spaSignedBooking,
    orphanLoanBooking
  ]
  const applications: LoanApplication[] = [...openStory.applications]
  const events: CaseEvent[] = [
    ...openStory.events,
    ...cancelledEvents,
    ...lapsedEvents,
    ...disbursedEvents,
    ...spaSignedEvents,
    ...orphanLoanEvents
  ]

  const doc = {
    id: 'DOC-TEST-1',
    bookingId: null,
    fileName: 'payslip.pdf',
    mime: 'application/pdf',
    size: 10,
    sha256: 'test-sha',
    uploadedBy: 'Nurul Aina',
    uploadedById: 'sales-nurul-aina',
    uploadedAt: '2026-09-18T10:00:00+08:00'
  }

  const db = {
    ping: async () => {},
    sessionSecret: async () => 'test-session-secret',
    getBooking: async (id: string) => bookings.find((b) => b.id === id) ?? null,
    getApplication: async (id: string) => applications.find((a) => a.id === id) ?? null,
    eventsForBooking: async (bookingId: string) => events.filter((e) => e.bookingId === bookingId),
    insertEvent: async (event: CaseEvent) => {
      events.push(event)
      return event
    },
    getDocument: async (id: string) => (id === doc.id ? doc : null),
    purgeUnlinkedDocuments: async () => 0,
    caseData: async () => ({ bookings, applications, events, tasks: [] })
  }

  const app: App = createApp({ db: db as unknown as Database, jev: {} as never, jevAvailable: false })
  return { app, events }
}

const sessions = new WeakMap<App, Map<string, string>>()

async function as(app: App, profileId: string, path: string, init?: RequestInit) {
  const jar = sessions.get(app) ?? sessions.set(app, new Map()).get(app)!
  let cookie = jar.get(profileId)
  if (!cookie) {
    const r = await app.fetch(
      new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId }) })
    )
    cookie = r?.headers.get('set-cookie')?.split(';')[0] ?? ''
    jar.set(profileId, cookie)
  }
  const headers = new Headers(init?.headers)
  headers.set('cookie', cookie)
  return app.fetch(new Request(`http://test${path}`, { ...init, headers }))
}

const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) })

describe('POST /api/events with passed_to', () => {
  const validPayload = {
    bookingId: openStory.booking.id,
    track: 'sales',
    kind: 'passed_to',
    targetDesk: 'legal',
    note: 'Loan approved, please prepare SPA',
    reportedBy: 'Nurul Aina'
  }

  test('accepts passed_to on an open case by an allowed persona and records a confirmed event', async () => {
    const { app, events } = makeApp()
    const beforeCount = events.length
    const res = await as(app, 'sales-nurul-aina', '/api/events', post(validPayload))

    expect(res?.status).toBe(200)
    const event = (await res?.json()) as CaseEvent
    expect(event.kind).toBe('passed_to')
    expect(event.status).toBe('confirmed')
    expect(event.note).toBe('Sales Admin passed this to Legal Admin: Loan approved, please prepare SPA')
    expect(events).toHaveLength(beforeCount + 1)
  })

  test('refuses passed_to without a valid session (fail closed)', async () => {
    const { app } = makeApp()
    const res = await app.fetch(new Request('http://test/api/events', post(validPayload)))
    expect(res?.status).toBe(401)
  })

  test('refuses passed_to for a persona without access to the booking', async () => {
    const { app } = makeApp()
    const otherSales = await as(app, 'sales-farah-izzati', '/api/events', post(validPayload))
    expect(otherSales?.status).toBe(404)

    const unassignedLegal = await as(app, 'legal-admin', '/api/events', post(validPayload))
    expect(unassignedLegal?.status).toBe(404)
  })

  test.each([
    ['cancelled', 'BK-CANCELLED'],
    ['lapsed', 'BK-LAPSED'],
    ['disbursed', 'BK-DISBURSED'],
    ['spa_signed', 'BK-SPA-SIGNED']
  ])('refuses passed_to on a %s case', async (_stage, bookingId) => {
    const { app } = makeApp()
    const res = await as(app, 'sales-nurul-aina', '/api/events', post({ ...validPayload, bookingId }))
    expect(res?.status).toBe(409)
  })

  test('refuses passed_to when note is missing, empty, whitespace-only, or over 200 characters', async () => {
    const { app } = makeApp()

    const missing = await as(app, 'sales-nurul-aina', '/api/events', post({ ...validPayload, note: undefined }))
    expect(missing?.status).toBe(400)

    const empty = await as(app, 'sales-nurul-aina', '/api/events', post({ ...validPayload, note: '' }))
    expect(empty?.status).toBe(400)

    const spaces = await as(app, 'sales-nurul-aina', '/api/events', post({ ...validPayload, note: '   ' }))
    expect(spaces?.status).toBe(400)

    const tooLong = await as(app, 'sales-nurul-aina', '/api/events', post({ ...validPayload, note: 'x'.repeat(201) }))
    expect(tooLong?.status).toBe(400)

    const exactLimit = await as(
      app,
      'sales-nurul-aina',
      '/api/events',
      post({ ...validPayload, note: 'x'.repeat(200) })
    )
    expect(exactLimit?.status).toBe(200)
  })

  test('refuses passed_to when targetDesk is missing or invalid', async () => {
    const { app } = makeApp()

    const missing = await as(app, 'sales-nurul-aina', '/api/events', post({ ...validPayload, targetDesk: undefined }))
    expect(missing?.status).toBe(400)

    const invalid = await as(app, 'sales-nurul-aina', '/api/events', post({ ...validPayload, targetDesk: 'manager' }))
    expect(invalid?.status).toBe(400)
  })

  test('refuses passed_to to a desk with no staff member for this booking', async () => {
    const { app, events } = makeApp()
    const beforeCount = events.length
    const res = await as(
      app,
      'sales-nurul-aina',
      '/api/events',
      post({ ...validPayload, bookingId: 'BK-ORPHAN-LOAN', targetDesk: 'loan_admin' })
    )
    expect(res?.status).toBe(409)
    expect(events).toHaveLength(beforeCount)
  })

  test('refuses passed_to through the document link route', async () => {
    const { app, events } = makeApp()
    const beforeCount = events.length
    const res = await as(
      app,
      'sales-nurul-aina',
      '/api/documents/DOC-TEST-1/link',
      post({ bookingId: openStory.booking.id, kind: 'passed_to' })
    )
    expect(res?.status).toBe(400)
    expect(events).toHaveLength(beforeCount)
  })
})
