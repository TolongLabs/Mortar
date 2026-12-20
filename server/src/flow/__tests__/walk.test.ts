/**
 * AC1, the demo walk: a loan buyer booked 3 days ago, IC copy and bank statement on file, no bank
 * application and no option record. The cards run papers missing (4), papers missing (1), ready to
 * submit, and Submit To Banks leads to the bank drafts (the email screen). Nothing here may change when
 * the end of the flow changes.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import {
  P,
  TEST_DATABASE_URL,
  base,
  cleanup,
  filePapers,
  idOf,
  makeEnv,
  reset,
  seedBooking,
  send,
  view,
  wipeFlow,
  json,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('the demo walk (AC1)', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await wipeFlow(env)
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    await wipeFlow(env)
    env.clock.now = new Date('2026-09-18T04:00:00Z')
  })

  test('four papers missing, then one, then ready to submit, then the bank drafts open', async () => {
    const n = 40
    await seedBooking(env, { n })
    await env.sql`update bookings set booking_date = '2026-09-15', financing = 'loan' where id = ${idOf(n)}`
    await filePapers(env, n, ['ic_copy', 'bank_statement'])

    let v = (await view(env, P.nurul, n)).body
    expect(v.card.id).toBe('papers_missing')
    expect(v.card.missing).toHaveLength(4)
    expect(v.progressStep).toBe('papers')
    expect(v.spaDraft).toBeUndefined()
    expect(v.espaDetails).toBeUndefined()
    expect(v.signers).toBeUndefined()

    await filePapers(env, n, ['payslip', 'epf_statement', 'employment_letter'])
    v = (await view(env, P.nurul, n)).body
    expect(v.card.id).toBe('papers_missing')
    expect(v.card.missing).toHaveLength(1)

    await filePapers(env, n, ['tax_form'])
    v = (await view(env, P.nurul, n)).body
    expect(v.card.id).toBe('ready_to_submit')
    expect(v.card.button.action).toBe('review_drafts')
    expect(v.progressStep).toBe('banks')

    const put = await send(env, P.nurul, 'PUT', `${base(n)}/drafts`, {
      banks: [{ bank: 'Apex Bank', banker: 'Kelvin Teo', bankerEmail: 'kelvin@apex.example' }]
    })
    expect(put.status).toBe(200)
    expect((await json(put)).drafts).toHaveLength(1)
    expect((await view(env, P.nurul, n)).body.card.id).toBe('drafts_saved')
    // no option, no eSPA step shows anywhere on the walk
    expect(JSON.stringify((await view(env, P.nurul, n)).body.card)).not.toMatch(/option|espa|signer/i)
  })

  test('every step of the end of the flow names a progress step the page knows', async () => {
    const steps = new Set(['papers', 'banks', 'offer', 'client_yes', 'spa_draft', 'buyer_ready', 'signing', 'signed'])
    await seedBooking(env, { n: 41 })
    expect(steps.has((await view(env, P.nurul, 41)).body.progressStep)).toBe(true)
  })
})
