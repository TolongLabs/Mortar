import { expect, test } from 'bun:test'
import { STORIES, type Brief, type CaseEvent, type Snapshot } from '@mortar/core'
import type { BriefVisit } from '../../db/briefVisits'
import { createApp, type AppOptions } from '../app'

const NOW = new Date('2026-09-18T12:00:00+08:00')
const booking = STORIES[0]!.booking
const bookings = [
  { ...booking, id: 'BK-1', salesOwner: 'Nurul Aina' },
  { ...booking, id: 'BK-2', unit: 'A-99-10', salesOwner: 'Farah Izzati' }
]
const event = (bookingId: string, recordedAt: string): CaseEvent => ({
  id: `EV-${bookingId}-${recordedAt}`,
  bookingId,
  applicationId: null,
  track: 'sales',
  kind: 'buyer_contacted',
  occurredAt: recordedAt,
  recordedAt,
  reportedBy: 'Nurul Aina',
  verifiedBy: 'Nurul Aina',
  status: 'confirmed',
  source: 'staff',
  messageId: null,
  document: null,
  note: null
})

function fixture(visit: BriefVisit | null = null) {
  const opened: [string, Date, Date][] = []
  const snapshot: Snapshot = {
    meta: { seed: 1, referenceDate: '2026-09-18', resetAt: null },
    bookings,
    applications: [],
    events: [event('BK-1', '2026-09-17T10:00:00+08:00'), event('BK-2', '2026-09-18T10:00:00+08:00')],
    messages: [],
    playbooks: [],
    tasks: [],
    extractions: [],
    signals: [],
    nextActions: []
  }
  const db = {
    snapshot: async () => snapshot,
    sessionSecret: async () => 'test-secret',
    briefVisits: {
      async open(profileId: string, at: Date, firstSince: Date) {
        opened.push([profileId, at, firstSince])
        return visit ?? { since: firstSince, first: true }
      },
      read: async () => visit
    }
  } as unknown as AppOptions['db']
  const app = createApp({ db, jev: {} as AppOptions['jev'], now: () => NOW })

  const get = async (path: string, profileId?: string, claims = profileId) => {
    const headers: Record<string, string> = {}
    if (profileId) {
      const signedIn = await app.fetch(
        new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId }) })
      )
      headers.cookie = signedIn!.headers.get('set-cookie')!.split(';')[0]!
      headers['x-mortar-profile'] = claims!
    }
    return (await app.fetch(new Request(`http://test${path}`, { headers })))!
  }
  const brief = async (path: string, profileId: string) => (await (await get(path, profileId)).json()) as Brief
  return { get, brief, opened }
}

test('the brief needs the session profile', async () => {
  const { get, opened } = fixture()
  expect((await get('/api/brief')).status).toBe(401)
  expect((await get('/api/brief', 'sales-nurul-aina', 'manager')).status).toBe(409)
  expect(opened).toEqual([])
})

test('a person is told about their own bookings only, a Manager about every booking', async () => {
  const { brief } = fixture()
  expect((await brief('/api/brief', 'sales-nurul-aina')).rows.map((r) => r.bookingId)).toEqual(['BK-1'])
  expect((await brief('/api/brief', 'manager')).rows.map((r) => r.bookingId)).toEqual(['BK-2', 'BK-1'])
})

test('opening counts a visit from the server clock, starting a first one at yesterday', async () => {
  const { brief, opened } = fixture()
  expect((await brief('/api/brief', 'manager')).first).toBe(true)
  expect(opened).toEqual([['manager', NOW, new Date('2026-09-17T00:00:00+08:00')]])
})

test('reading again counts no visit and keeps the same start', async () => {
  const { brief, opened } = fixture({ since: new Date('2026-09-18T09:00:00+08:00'), first: false })
  expect(await brief('/api/brief?peek', 'manager')).toEqual({
    ready: [],
    first: false,
    rows: [{ bookingId: 'BK-2', line: 'Buyer Contacted.', at: '2026-09-18T10:00:00+08:00' }]
  })
  expect(opened).toEqual([])
})
