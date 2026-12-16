import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import type { Reading } from '@mortar/core'
import { withAi } from '../pipeline'
import { MIME, makeDocx } from './files'
import {
  PROFILES as P,
  TEST_DATABASE_URL,
  cleanup,
  icOf,
  makeEnv,
  nameOf,
  reset,
  seedBooking,
  textFor,
  type Env
} from './harness'

setDefaultTimeout(60_000)

const empty: Reading = { ics: [], name: null, unit: null, docType: null, bank: null, dates: [], appointmentDate: null }
const f = (value: string) => ({ value, confidence: 'high' as const })

test('withAi carries every name across, from the script reading', () => {
  const out = withAi({ ...empty, name: f('Test Buyer One'), names: [f('Test Buyer One'), f('Test Buyer Two')] }, empty)
  expect(out.names?.map((n) => n.value)).toEqual(['Test Buyer One', 'Test Buyer Two'])
})

describe.skipIf(!TEST_DATABASE_URL)('a file with two people through the real upload', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    env.clock.now = new Date('2026-09-18T04:00:00Z')
    env.ai.answer = { docType: null }
  })
  const drop = async (lines: string[]) => {
    const res = await env.upload(P.manager, 'two.docx', makeDocx(lines), MIME.docx)
    return (await res.json()) as { result: { outcome: string; reasons: string[] } }
  }

  test('a second IC and name make a proposal whose reason names nobody', async () => {
    await seedBooking(env, { n: 1 })
    const lines = [...textFor('payslip', 1), `Name: ${nameOf(2)}`, `NRIC No.: ${icOf(2)}`]
    const { result } = await drop(lines)
    expect(result.outcome).toBe('proposal')
    expect(result.reasons).toContain("This file may hold more than one person's papers.")
    const text = result.reasons.join(' ')
    expect(text).not.toContain(icOf(2))
    expect(text).not.toContain(nameOf(2))
  })

  test('control: one person alone is still automatic', async () => {
    await seedBooking(env, { n: 1 })
    expect((await drop(textFor('payslip', 1))).result.outcome).toBe('auto')
  })
})
