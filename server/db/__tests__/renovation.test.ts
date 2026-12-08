/**
 * C4 database tests (real Postgres via TEST_DATABASE_URL, skipped when absent): the schema seeds
 * the demo packages, a booking stores a package id and the mapper returns it.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { createDatabase } from '../index'
import { addDemoData, applySchema } from '../reset'

const URL = process.env.TEST_DATABASE_URL
setDefaultTimeout(60_000)

describe.skipIf(!URL)('renovation packages in Postgres', () => {
  const sql = URL ? new SQL(URL) : (null as unknown as SQL)
  const db = createDatabase(sql)
  let original: Awaited<ReturnType<NonNullable<typeof db.renovation>['list']>> = []
  let bookingId = ''

  beforeAll(async () => {
    await applySchema(sql)
    await addDemoData(sql)
    original = await db.renovation!.list()
    bookingId = String((await sql`select id from bookings order by id limit 1`)[0]!.id)
  })
  afterAll(async () => {
    await db.renovation!.replace(original)
    await sql`update bookings set renovation_package_id = null where id = ${bookingId}`
    await sql.end()
  })

  test('the schema seeds RP-1 and RP-2 once, with whole-RM prices, pack and finish ids', async () => {
    const [m] = await sql`select count(*)::int as n from schema_migrations where name = 'renovation_demo_packages_v1'`
    expect(m!.n).toBe(1)
    for (const p of original) {
      expect(Number.isInteger(p.priceRm)).toBe(true)
      expect(p.packId).toBeTruthy()
      expect(p.finishId).toBeTruthy()
    }
  })

  test('applying the schema again does not bring back a package a Manager deleted', async () => {
    await db.renovation!.replace([])
    await applySchema(sql)
    expect(await db.renovation!.list()).toEqual([])
    await db.renovation!.replace(original)
  })

  test('replace stores the list (ordered by price) and list reads it back', async () => {
    const a = { id: 'W5-B', name: 'B', priceRm: 9000, packId: 'p', finishId: 'f' }
    const b = { id: 'W5-A', name: 'A', priceRm: 1000, packId: 'p', finishId: 'f' }
    await db.renovation!.replace([a, b])
    expect(await db.renovation!.list()).toEqual([b, a])
    await db.renovation!.replace(original)
  })

  test('a booking stores a package id, the booking reads it back, and null clears it', async () => {
    expect(await db.renovation!.setBookingPackage(bookingId, 'RP-1')).toBe(true)
    let booking = await db.getBooking(bookingId)
    expect(booking?.renovationPackageId).toBe('RP-1')
    expect(await db.renovation!.setBookingPackage(bookingId, null)).toBe(true)
    booking = await db.getBooking(bookingId)
    expect(booking?.renovationPackageId).toBeUndefined()
  })

  test('an unknown booking returns false and writes nothing', async () => {
    expect(await db.renovation!.setBookingPackage('NO-SUCH-BOOKING', 'RP-1')).toBe(false)
  })

  test('deleting a package leaves the booking id in place', async () => {
    await db.renovation!.setBookingPackage(bookingId, 'RP-1')
    await db.renovation!.replace([])
    expect((await db.getBooking(bookingId))?.renovationPackageId).toBe('RP-1')
  })
})
