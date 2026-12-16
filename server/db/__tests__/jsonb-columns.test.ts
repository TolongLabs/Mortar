/**
 * #213: store settings and other JSON columns as real JSON values, not JSON text,
 * while readers keep accepting rows written the old way.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { DEFAULT_PROJECT_SETTINGS } from '@mortar/core'
import type { Booking, BookingDraft, CaseEvent, ForecastModel } from '@mortar/core'
import { createDatabase } from '../index'
import { FORECAST_MODEL_KEY, FORECAST_MODEL_STAGES, FORECAST_MODEL_TTL_MS } from '../forecast-model'
import { addDemoData, applySchema, deleteDemoData } from '../reset'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('jsonb columns (#213)', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const db = createDatabase(sql)
  const project = 'W2TEST-213 Project'

  beforeAll(async () => {
    await applySchema(sql)
    await addDemoData(sql)
  })

  afterAll(async () => {
    await sql`delete from bookings where project = ${project}`
    await sql`delete from imports where id like 'W2TEST-213-%'`
    await sql`delete from meta where key in ('session_secret', ${FORECAST_MODEL_KEY})`
    await addDemoData(sql)
    db.forgetSnapshot()
    await sql.end()
  })

  test('forecast_model_v1 is stored as a jsonb object, not a string', async () => {
    await sql`delete from meta where key = ${FORECAST_MODEL_KEY}`
    db.forgetSnapshot()
    await db.snapshot()

    const [row] = await sql`select jsonb_typeof(value) as t from meta where key = ${FORECAST_MODEL_KEY}`
    expect(row?.t).toBe('object')
  })

  test('project_settings is stored as a jsonb object, not a string', async () => {
    await db.setProjectSettings({ ...DEFAULT_PROJECT_SETTINGS, projectName: project })

    const [row] = await sql`select jsonb_typeof(value) as t from meta where key = 'project_settings'`
    expect(row?.t).toBe('object')
  })

  test('session_secret is stored as a raw jsonb string, not JSON-quoted text', async () => {
    await sql`delete from meta where key = 'session_secret'`
    const secret = await db.sessionSecret()

    const [row] =
      await sql`select jsonb_typeof(value) as t, value #>> '{}' as raw from meta where key = 'session_secret'`
    expect(row?.t).toBe('string')
    expect(row?.raw).toBe(secret)
    expect(String(row?.raw).startsWith('"')).toBe(false)
  })

  test('imports.removed is stored as a jsonb array, not a string', async () => {
    const draft: BookingDraft = {
      project,
      unit: 'J-01',
      priceRm: 600000,
      bookingDate: '2026-09-01',
      buyer: {
        name: 'SAMPLE BUYER',
        ic: '000000-00-0001',
        phone: '+60 00-000 0001',
        age: 35,
        grossMonthlyIncomeRm: 8000,
        monthlyCommitmentsRm: 0,
        propertiesOwned: 0
      },
      salesOwner: 'Unassigned',
      loanOwner: 'Tan Mei Ling',
      legalFirm: 'Unassigned'
    }
    const booked = (booking: Booking): CaseEvent => ({
      id: `W2TEST-213-EV-${booking.id}`,
      bookingId: booking.id,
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
      note: 'Imported for #213'
    })

    await db.importBookings(
      {
        id: 'W2TEST-213-A',
        source: 'w2test-213.csv',
        reportedBy: 'Tan Mei Ling',
        createdAt: '2026-09-18T09:00:00+08:00'
      },
      [draft],
      booked
    )
    await db.undoImport('W2TEST-213-A', 'Tan Mei Ling', '2026-09-18T10:00:00+08:00')

    const [row] = await sql`select jsonb_typeof(removed) as t from imports where id = 'W2TEST-213-A'`
    expect(row?.t).toBe('array')
  })

  test('addDemoData in server/db/reset.ts seeds project_settings as a jsonb object', async () => {
    await deleteDemoData(sql)
    await addDemoData(sql)

    const [row] = await sql`select jsonb_typeof(value) as t from meta where key = 'project_settings'`
    expect(row?.t).toBe('object')
  })

  test('readers accept old-style project_settings stored as JSON text', async () => {
    const oldSettings = { ...DEFAULT_PROJECT_SETTINGS, projectName: 'W2TEST-213 Legacy' }
    await sql`insert into meta (key, value) values ('project_settings', to_jsonb(${JSON.stringify(oldSettings)}::text))
      on conflict (key) do update set value = excluded.value`
    db.forgetSnapshot()

    expect(await db.getProjectSettings()).toEqual(oldSettings)
    expect((await db.snapshot()).projectSettings).toEqual(oldSettings)
  })

  test('readers accept old-style session_secret stored as JSON-quoted text', async () => {
    const oldSecret = 'w2test-213-old-session-secret'
    await sql`insert into meta (key, value) values ('session_secret', to_jsonb(${JSON.stringify(oldSecret)}::text))
      on conflict (key) do update set value = excluded.value`

    expect(await db.sessionSecret()).toBe(oldSecret)
  })

  test('readers accept old-style forecast_model_v1 stored as JSON text', async () => {
    // Read on the demo day, with a model dated to it, so it is kept and not rebuilt.
    const demoDay = new Date('2026-09-18T04:00:00Z')
    const refreshedAt = demoDay.toISOString()
    const nextRefreshAt = new Date(demoDay.getTime() + FORECAST_MODEL_TTL_MS).toISOString()
    const oldModel: ForecastModel = {
      version: 1,
      asOf: '2026-09-18',
      refreshedAt,
      nextRefreshAt,
      groups: {},
      stages: FORECAST_MODEL_STAGES.map((stage) => ({ stage, signed: 0, resolved: 0 })),
      overall: { signed: 0, resolved: 0 }
    }
    await sql`insert into meta (key, value) values (${FORECAST_MODEL_KEY}, to_jsonb(${JSON.stringify(oldModel)}::text))
      on conflict (key) do update set value = excluded.value`
    await createDatabase(sql, () => demoDay).snapshot()
    // Accepted without falling back to a rebuild (which would overwrite the row).
    const [row] =
      await sql`select jsonb_typeof(value) as t, value #>> '{}' as raw from meta where key = ${FORECAST_MODEL_KEY}`
    expect(row?.t).toBe('string')
    expect(JSON.parse(String(row?.raw))).toEqual(oldModel)
  })
})
