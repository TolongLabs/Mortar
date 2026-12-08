/**
 * C4 route tests: /api/renovation-packages and PUT /api/bookings/:id/renovation against an
 * in-memory RenovationStore seeded like the schema (RP-1, RP-2).
 */
import { describe, expect, test } from 'bun:test'
import type { Booking } from '@mortar/core'
import type { Database } from '../../db'
import { createApp, type App } from '../app'

type Store = NonNullable<Database['renovation']>
type Pkg = Awaited<ReturnType<Store['list']>>[number]
const RP1: Pkg = { id: 'RP-1', name: 'Scandi Light', priceRm: 38000, packId: 'scandi-light', finishId: 'scandi-light' }
const RP2: Pkg = { id: 'RP-2', name: 'Modern Warm', priceRm: 45000, packId: 'modern-warm', finishId: 'modern-warm' }

const BOOKING = (id: string, owner: string): Booking => ({
  id,
  project: 'Aster Heights',
  unit: id === 'BK-1' ? 'A-12-03' : 'B-08-05',
  priceRm: 550000,
  bookingDate: '2026-09-02',
  buyer: {
    name: 'Raymond Tan Wei Hong',
    ic: '000000-00-9001',
    phone: '+60 00-000 9001',
    age: 31,
    grossMonthlyIncomeRm: 9500,
    monthlyCommitmentsRm: 600,
    propertiesOwned: 0
  },
  salesOwner: owner,
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates'
})
// BK-1 is on Nurul Aina's desk, BK-2 on Farah Izzati's.
const BOOKINGS = [BOOKING('BK-1', 'Nurul Aina'), BOOKING('BK-2', 'Farah Izzati')]

function fakeStore() {
  const state = {
    packages: [RP1, RP2] as Pkg[],
    bookings: { 'BK-1': null, 'BK-2': null } as Record<string, string | null>
  }
  const store: Store = {
    async list() {
      return state.packages
    },
    async replace(p) {
      state.packages = p
    },
    async setBookingPackage(id, packageId) {
      if (!(id in state.bookings)) return false
      state.bookings[id] = packageId
      return true
    }
  }
  return { state, store }
}
function makeApp() {
  const { state, store } = fakeStore()
  const db = {
    ping: async () => {},
    sessionSecret: async () => 'test-session-secret',
    getBooking: async (id: string) => BOOKINGS.find((b) => b.id === id) ?? null,
    caseData: async () => ({ bookings: BOOKINGS, applications: [], events: [], tasks: [] }),
    renovation: store
  }
  const app: App = createApp({ db: db as unknown as Database, jev: {} as never, jevAvailable: false })
  return { app, state }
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
const put = (body: unknown) => ({ method: 'PUT', body: JSON.stringify(body) })

describe('GET /api/renovation-packages', () => {
  test.each(['sales-nurul-aina', 'loan-tan-mei-ling', 'legal-admin', 'manager'])('%s sees the packages', async (id) => {
    const { app } = makeApp()
    const res = await as(app, id, '/api/renovation-packages')
    expect(res?.status).toBe(200)
    expect((await res!.json()) as { packages: Pkg[] }).toEqual({ packages: [RP1, RP2] })
  })
})

describe('PUT /api/renovation-packages (Manager only)', () => {
  test.each(['sales-nurul-aina', 'loan-tan-mei-ling', 'legal-admin'])(
    '%s gets 403 and nothing is stored',
    async (id) => {
      const { app, state } = makeApp()
      expect((await as(app, id, '/api/renovation-packages', put({ packages: [] })))?.status).toBe(403)
      expect(state.packages).toEqual([RP1, RP2])
    }
  )

  test('Manager replaces the list; ids and names are trimmed', async () => {
    const { app, state } = makeApp()
    const next = { id: ' RP-9 ', name: ' Zen Oak ', priceRm: 52000, packId: 'modern-warm', finishId: 'scandi-light' }
    const res = await as(app, 'manager', '/api/renovation-packages', put({ packages: [next] }))
    expect(res?.status).toBe(200)
    expect(state.packages).toEqual([{ ...next, id: 'RP-9', name: 'Zen Oak' }])
  })

  test('Manager may empty the list', async () => {
    const { app, state } = makeApp()
    expect((await as(app, 'manager', '/api/renovation-packages', put({ packages: [] })))?.status).toBe(200)
    expect(state.packages).toEqual([])
  })

  test.each([
    ['not an array', { packages: 'x' }],
    ['no body key', {}],
    ['missing name', { packages: [{ id: 'A', priceRm: 1, packId: 'p', finishId: 'f' }] }],
    ['negative price', { packages: [{ ...RP1, priceRm: -1 }] }],
    ['fractional price', { packages: [{ ...RP1, priceRm: 10.5 }] }],
    ['price as text', { packages: [{ ...RP1, priceRm: '38000' }] }],
    ['duplicate id', { packages: [RP1, { ...RP2, id: 'RP-1' }] }],
    ['too many', { packages: Array.from({ length: 51 }, (_, i) => ({ ...RP1, id: `P${i}` })) }]
  ])('bad body (%s) is a 400 and changes nothing', async (_n, payload) => {
    const { app, state } = makeApp()
    const res = await as(app, 'manager', '/api/renovation-packages', put(payload))
    expect(res?.status).toBe(400)
    expect(((await res!.json()) as { error: string }).error).toBeTruthy()
    expect(state.packages).toEqual([RP1, RP2])
  })
})

describe('PUT /api/bookings/:id/renovation', () => {
  const set = (app: App, who: string, id: string, packageId: unknown) =>
    as(app, who, `/api/bookings/${id}/renovation`, put({ packageId }))

  test.each(['sales-nurul-aina', 'manager'])('%s sets and clears a package', async (who) => {
    const { app, state } = makeApp()
    const res = await set(app, who, 'BK-1', 'RP-2')
    expect(res?.status).toBe(200)
    expect(await res!.json()).toEqual({ id: 'BK-1', renovationPackageId: 'RP-2' })
    expect(state.bookings['BK-1']).toBe('RP-2')
    expect((await set(app, who, 'BK-1', null))?.status).toBe(200)
    expect(state.bookings['BK-1']).toBeNull()
  })

  test.each(['loan-tan-mei-ling', 'legal-admin'])('%s gets 403 and nothing changes', async (who) => {
    const { app, state } = makeApp()
    expect((await set(app, who, 'BK-1', 'RP-1'))?.status).toBe(403)
    expect(state.bookings['BK-1']).toBeNull()
  })

  test('a booking that does not exist is 404', async () => {
    const { app } = makeApp()
    expect((await set(app, 'sales-nurul-aina', 'BK-404', 'RP-1'))?.status).toBe(404)
  })

  test('a Sales Admin cannot touch a booking that is not on their desk: 404 and nothing stored', async () => {
    const { app, state } = makeApp()
    const res = await set(app, 'sales-nurul-aina', 'BK-2', 'RP-1') // BK-2 belongs to Farah Izzati
    expect(res?.status).toBe(404)
    expect(((await res!.json()) as { error: string }).error).toContain('BK-2')
    expect(state.bookings['BK-2']).toBeNull()
    // clearing is refused the same way
    state.bookings['BK-2'] = 'RP-2'
    expect((await set(app, 'sales-nurul-aina', 'BK-2', null))?.status).toBe(404)
    expect(state.bookings['BK-2']).toBe('RP-2')
  })

  test('the owning Sales Admin and a Manager can set it on that same booking', async () => {
    const { app, state } = makeApp()
    expect((await set(app, 'sales-farah-izzati', 'BK-2', 'RP-1'))?.status).toBe(200)
    expect((await set(app, 'manager', 'BK-2', 'RP-2'))?.status).toBe(200)
    expect(state.bookings['BK-2']).toBe('RP-2')
  })

  test('an unknown package id is 400 and the booking keeps its package', async () => {
    const { app, state } = makeApp()
    await set(app, 'manager', 'BK-1', 'RP-1')
    expect((await set(app, 'manager', 'BK-1', 'RP-nope'))?.status).toBe(400)
    expect(state.bookings['BK-1']).toBe('RP-1')
  })

  test('packageId must be given: missing key, number and empty object are 400', async () => {
    const { app } = makeApp()
    expect((await as(app, 'manager', '/api/bookings/BK-1/renovation', put({})))?.status).toBe(400)
    expect((await set(app, 'manager', 'BK-1', 7))?.status).toBe(400)
    expect(
      (await as(app, 'manager', '/api/bookings/BK-1/renovation', { method: 'PUT', body: 'not json' }))?.status
    ).toBe(400)
  })

  test('a package the Manager later deletes cannot be newly chosen, but the booking keeps the stored id (readers show it as none)', async () => {
    const { app, state } = makeApp()
    await set(app, 'manager', 'BK-1', 'RP-1')
    await as(app, 'manager', '/api/renovation-packages', put({ packages: [RP2] }))
    expect(state.bookings['BK-1']).toBe('RP-1')
    expect((await set(app, 'manager', 'BK-1', 'RP-1'))?.status).toBe(400)
  })
})
