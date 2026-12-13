/**
 * Loan Readiness API route tests: POST /api/bookings/import accepts blank or valid
 * financing, bankApplied, and preApproval, preserves them through cleanDraft,
 * and rejects invalid values with 400.
 */
import { describe, expect, test } from 'bun:test'
import { DEFAULT_PROJECT_SETTINGS, type Booking, type BookingDraft } from '@mortar/core'
import type { Database } from '../../db'
import { createApp, type App } from '../app'

function makeApp() {
  const imported: Booking[][] = []
  const db = {
    ping: async () => {},
    sessionSecret: async () => 'test-session-secret',
    getProjectSettings: async () => DEFAULT_PROJECT_SETTINGS,
    importBookings: async (_batch: unknown, drafts: BookingDraft[]) => {
      const rows = drafts.map((d, i) => ({ ...d, id: `BK-014${i + 1}` })) as Booking[]
      imported.push(rows)
      return rows
    }
  }
  const app: App = createApp({ db: db as unknown as Database, jev: {} as never, jevAvailable: false })
  return { app, imported }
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

const BASE_DRAFT: BookingDraft = {
  project: DEFAULT_PROJECT_SETTINGS.projectName,
  unit: 'A-12-03',
  priceRm: 612800,
  bookingDate: '2026-09-02',
  buyer: {
    name: 'SAMPLE BUYER A',
    ic: '000000-00-0001',
    phone: '+60 00-000 0001',
    age: 36,
    grossMonthlyIncomeRm: 8500,
    monthlyCommitmentsRm: 400,
    propertiesOwned: 0
  },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates'
}

describe('POST /api/bookings/import Loan Readiness', () => {
  test('accepts a booking with all Loan Readiness fields omitted', async () => {
    const { app, imported } = makeApp()
    const res = await as(app, 'sales-nurul-aina', '/api/bookings/import', {
      method: 'POST',
      body: JSON.stringify({ bookings: [BASE_DRAFT], reportedBy: 'Nurul Aina', source: 'Direct Entry' })
    })
    expect(res?.status).toBe(201)
    expect(imported).toHaveLength(1)
    expect(imported[0]?.[0]?.financing ?? null).toBeNull()
  })

  test('preserves valid financing, bankApplied (up to 80 chars), and preApproval', async () => {
    const { app, imported } = makeApp()
    const bank80 = 'B'.repeat(80)
    const draft: BookingDraft = {
      ...BASE_DRAFT,
      financing: 'bank_loan',
      bankApplied: `  ${bank80}  `,
      preApproval: 'not_yet'
    }
    const res = await as(app, 'sales-nurul-aina', '/api/bookings/import', {
      method: 'POST',
      body: JSON.stringify({ bookings: [draft], reportedBy: 'Nurul Aina', source: 'Direct Entry' })
    })
    expect(res?.status).toBe(201)
    expect(imported[0]?.[0]).toMatchObject({
      financing: 'bank_loan',
      bankApplied: bank80,
      preApproval: 'not_yet'
    })
  })

  test('rejects invalid financing, preApproval, or bankApplied over 80 chars with 400', async () => {
    const { app, imported } = makeApp()
    for (const bad of [
      { ...BASE_DRAFT, financing: 'personal_loan' },
      { ...BASE_DRAFT, preApproval: 'pending' },
      { ...BASE_DRAFT, bankApplied: 'B'.repeat(81) }
    ]) {
      const res = await as(app, 'sales-nurul-aina', '/api/bookings/import', {
        method: 'POST',
        body: JSON.stringify({ bookings: [bad], reportedBy: 'Nurul Aina', source: 'Direct Entry' })
      })
      expect(res?.status).toBe(400)
    }
    expect(imported).toHaveLength(0)
  })
})
