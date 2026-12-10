/** `bun run db:reset`: applies the schema, deletes demo data, and adds it back as seeded. */
import { SQL } from 'bun'
import { resetDemoData } from './reset'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  console.error('db:reset needs DATABASE_URL')
  process.exit(1)
}

const sql = new SQL(databaseUrl)
const meta = await resetDemoData(sql)
await sql.end()
console.log(`demo data ready: seed ${meta.seed}, reference ${meta.referenceDate}, resetAt ${meta.resetAt}`)
