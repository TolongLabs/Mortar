/**
 * `bun run db:reset`: applies the schema, deletes demo data, and adds it back as seeded.
 * `--include-added` also removes the bookings people added, so the next import is `BK-0141` again.
 */
import { SQL } from 'bun'
import { isResetEnabled } from '../src/util'
import { applySchema, resetDemoData } from './reset'

const INCLUDE_ADDED = '--include-added'
const flags = process.argv.slice(2)
const unknown = flags.filter((flag) => flag !== INCLUDE_ADDED)
if (unknown.length > 0) {
  console.error(`db:reset does not know ${unknown.join(' ')}. The only flag is ${INCLUDE_ADDED}.`)
  process.exit(1)
}
const includeAdded = flags.includes(INCLUDE_ADDED)

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  console.error('db:reset needs DATABASE_URL')
  process.exit(1)
}

// The same switch that turns off the demo data actions on a real-data host.
if (!isResetEnabled(process.env.MORTAR_DEMO_RESET)) {
  console.error('db:reset is off: MORTAR_DEMO_RESET is off for this database')
  process.exit(1)
}

const sql = new SQL(databaseUrl)
// A new database has no bookings table to count until the schema is in.
await applySchema(sql)
const [added] = await sql`select count(*) as n from bookings where not demo_seed`
const meta = await resetDemoData(sql, undefined, { includeAdded })
await sql.end()
console.log(`demo data ready: seed ${meta.seed}, reference ${meta.referenceDate}, resetAt ${meta.resetAt}`)
console.log(`bookings people added: ${added.n} ${includeAdded ? 'removed' : `kept (${INCLUDE_ADDED} removes them)`}`)
