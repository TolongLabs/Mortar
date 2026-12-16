/**
 * PR 3 AC3: the live server no longer reads the fixed demo day. `REFERENCE_DATE` stays only in
 * `assistant/live-check.ts` (the Jev check on the fixed day) and in tests. A new live use fails here.
 */
import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SERVER = join(import.meta.dir, '..', '..')
const ALLOWED = new Set(['src/assistant/live-check.ts'])

function* sources(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (name === '__tests__' || name === 'node_modules') continue
    if (statSync(path).isDirectory()) yield* sources(path)
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) yield path
  }
}

describe('live server code does not use the fixed demo day', () => {
  test('no REFERENCE_DATE outside live-check.ts, in server/src and server/db', () => {
    const offenders: string[] = []
    for (const root of ['src', 'db']) {
      for (const file of sources(join(SERVER, root))) {
        const rel = relative(SERVER, file)
        if (ALLOWED.has(rel)) continue
        // `db/reset.ts` seeds from the date it is given; the default is today, never the constant.
        if (readFileSync(file, 'utf8').includes('REFERENCE_DATE')) offenders.push(rel)
      }
    }
    expect(offenders).toEqual([])
  })

  test('the server entry gives the database and the app one shared clock', () => {
    const index = readFileSync(join(SERVER, 'src', 'index.ts'), 'utf8')
    // Booleans, so a failure does not print the whole file.
    expect(/createDatabase\(sql, clock\)/.test(index)).toBe(true)
    expect(/createApp\(\{\s*now: clock,/.test(index)).toBe(true)
  })
})
