/**
 * #213: writes to `meta.value` and `imports.removed` store a real JSON value, not a JSON string
 * holding JSON text. Real Postgres via TEST_DATABASE_URL (skipped without it). Readers must keep
 * accepting rows written the old way (`${JSON.stringify(x)}::jsonb`, which Bun.SQL double-encodes).
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { DEFAULT_PROJECT_SETTINGS, buildForecastModel, REFERENCE_DATE, generate } from '@mortar/core'
import type { Booking, BookingDraft, CaseEvent, ProjectSettings } from '@mortar/core'
import { createDatabase } from '../index'
import { addDemoData, applySchema, deleteDemoData } from '../reset'
import { FORECAST_MODEL_KEY, FORECAST_MODEL_TTL_MS } from '../forecast-model'

const URL = process.env.TEST_DATABASE_URL
setDefaultTimeout(60_000)

describe.skipIf(!URL)('JSON columns hold JSON values (#213)', () => {
  const sql = URL ? new SQL(URL) : (null as unknown as SQL)
  const db = createDatabase(sql)

  const typeOf = async (key: string) =>
    ((await sql`select jsonb_typeof(value) as t from meta where key = ${key}`)[0] as { t: string } | undefined)?.t
  const text = async (key: string) =>
    ((await sql`select value #>> '{}' as v from meta where key = ${key}`)[0] as { v: string } | undefined)?.v

  const settings: ProjectSettings = { ...DEFAULT_PROJECT_SETTINGS, projectName: 'T213 Synthetic Project' }

  beforeAll(async () => {
    await applySchema(sql)
    await addDemoData(sql)
  })
  afterAll(async () => {
    await sql`delete from imports where id like 'T213-%'`
    await sql`delete from booking_removals where project = 'T213 Project'`
    await sql`delete from meta where key = 'project_settings'`
    await sql`insert into meta (key, value) values ('project_settings', ${JSON.stringify(DEFAULT_PROJECT_SETTINGS)}::text::jsonb)`
    await sql.end()
  })

  describe('project_settings', () => {
    test('a new write is a jsonb object and the reader returns it', async () => {
      await db.setProjectSettings(settings)
      expect(await typeOf('project_settings')).toBe('object')
      expect(await db.getProjectSettings()).toEqual(settings)
    })
    test('an old-style row (a string holding JSON text) is still read', async () => {
      await sql`delete from meta where key = 'project_settings'`
      await sql`insert into meta (key, value) values ('project_settings', ${JSON.stringify(settings)}::jsonb)`
      expect(await typeOf('project_settings')).toBe('string')
      expect(await db.getProjectSettings()).toEqual(settings)
      db.forgetSnapshot()
      expect((await db.snapshot()).projectSettings).toEqual(settings)
    })
    test('writing over an old-style row converts it to an object', async () => {
      await db.setProjectSettings(settings)
      expect(await typeOf('project_settings')).toBe('object')
    })
  })

  describe('session_secret', () => {
    test('a new secret is a jsonb string that is not double quoted, and the reader returns it', async () => {
      await sql`delete from meta where key = 'session_secret'`
      const secret = await db.sessionSecret()
      expect(await typeOf('session_secret')).toBe('string')
      expect(await text('session_secret')).toBe(secret)
      expect(secret.startsWith('"')).toBe(false)
      expect(await db.sessionSecret()).toBe(secret)
    })
    test('an old-style row keeps its secret, so existing sessions stay valid', async () => {
      await sql`delete from meta where key = 'session_secret'`
      const secret = 'synthetic-secret-aaaa-bbbb-cccc'
      await sql`insert into meta (key, value) values ('session_secret', ${JSON.stringify(secret)}::jsonb)`
      expect(await db.sessionSecret()).toBe(secret)
    })
  })

  describe('forecast_model_v1', () => {
    test('a model the snapshot builds is a jsonb object and the snapshot returns it', async () => {
      await sql`delete from meta where key = ${FORECAST_MODEL_KEY}`
      db.forgetSnapshot()
      const snap = await db.snapshot()
      expect(await typeOf(FORECAST_MODEL_KEY)).toBe('object')
      const stored = (await sql`select value from meta where key = ${FORECAST_MODEL_KEY}`)[0] as { value: unknown }
      expect(snap.forecastModel).toEqual(stored.value as typeof snap.forecastModel)
    })
    test('an old-style fresh model is read as is, not rebuilt', async () => {
      const now = new Date()
      const model = buildForecastModel(
        generate({ seed: 9, referenceDate: REFERENCE_DATE, bookings: 40 }),
        REFERENCE_DATE,
        now.toISOString(),
        new Date(now.getTime() + FORECAST_MODEL_TTL_MS).toISOString()
      )
      await sql`delete from meta where key = ${FORECAST_MODEL_KEY}`
      await sql`insert into meta (key, value) values (${FORECAST_MODEL_KEY}, ${JSON.stringify(model)}::jsonb)`
      expect(await typeOf(FORECAST_MODEL_KEY)).toBe('string')
      db.forgetSnapshot()
      expect((await db.snapshot()).forecastModel).toEqual(model)
      expect(await typeOf(FORECAST_MODEL_KEY)).toBe('string') // fresh, so not rewritten
    })
  })

  describe('imports.removed', () => {
    const draft = (unit: string): BookingDraft => ({
      project: 'T213 Project',
      unit,
      priceRm: 500000,
      bookingDate: '2026-09-01',
      buyer: {
        name: 'Synthetic Buyer',
        ic: '000000-00-0001',
        phone: '+60 00-000 0001',
        age: 36,
        grossMonthlyIncomeRm: 8000,
        monthlyCommitmentsRm: 0,
        propertiesOwned: 0
      },
      salesOwner: 'Unassigned',
      loanOwner: 'Tan Mei Ling',
      legalFirm: 'Unassigned'
    })
    const booked = (b: Booking): CaseEvent => ({
      id: `T213-EV-${b.id}`,
      bookingId: b.id,
      applicationId: null,
      track: 'sales',
      kind: 'booked',
      occurredAt: '2026-09-01T09:00:00+08:00',
      recordedAt: '2026-09-18T09:00:00+08:00',
      reportedBy: 'Tan Mei Ling',
      verifiedBy: 'Tan Mei Ling',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: null,
      note: 'Imported From T213'
    })

    test('an undone import stores `removed` as a jsonb array with the right content', async () => {
      const [b] = await db.importBookings(
        { id: 'T213-UNDO', source: null, reportedBy: 'Test Staff', createdAt: '2026-09-18T10:00:00+08:00' },
        [draft('T213-01')],
        booked
      )
      expect(await db.undoImport('T213-UNDO', 'Test Staff', '2026-09-18T10:10:00+08:00')).toEqual({ removed: [b!.id] })
      const [row] = await sql`select jsonb_typeof(removed) as t, removed from imports where id = 'T213-UNDO'`
      expect(row.t).toBe('array')
      expect(row.removed).toEqual([
        { id: b!.id, unit: 'T213-01', project: 'T213 Project', buyerName: 'Synthetic Buyer', priceRm: 500000 }
      ])
    })
    test('an old-style `removed` (a string holding JSON text) is still readable as the same value', async () => {
      const value = [{ id: 'BK-9999', unit: 'X', project: 'T213 Project', buyerName: 'Synthetic Buyer', priceRm: 1 }]
      await sql`insert into imports (id, source, reported_by, created_at, booking_ids, removed)
        values ('T213-OLD', null, 'Test Staff', now(), '{}', ${JSON.stringify(value)}::jsonb)`
      const [old] = await sql`select jsonb_typeof(removed) as t from imports where id = 'T213-OLD'`
      expect(old.t).toBe('string')
      // No code reads `removed` back; the retention trace is read by people with SQL. The old text must parse to the same value.
      const [parsed] = await sql`select (removed #>> '{}')::jsonb as v from imports where id = 'T213-OLD'`
      expect(parsed.v).toEqual(value)
    })
  })

  describe('the demo seed in reset.ts', () => {
    test('Add Demo Data writes project_settings as a jsonb object, and the seed keys stay plain values', async () => {
      await deleteDemoData(sql)
      await sql`delete from meta where key = 'project_settings'`
      await addDemoData(sql)
      expect(await typeOf('project_settings')).toBe('object')
      expect(await typeOf('seed')).toBe('number')
      expect(await typeOf('referenceDate')).toBe('string')
      expect(await text('referenceDate')).toBe(REFERENCE_DATE)
      db.forgetSnapshot()
      expect(await db.getProjectSettings()).toEqual(DEFAULT_PROJECT_SETTINGS)
    })
  })
})
