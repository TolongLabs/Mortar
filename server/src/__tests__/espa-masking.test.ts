/**
 * AC6: the eSPA details are personal data. Part 1: every identifying or sensitive saved value is masked on the
 * AI paths (document reading, the note helper, the sales question), and no AI request holds one, race and
 * citizenship included. Part 2: no response (400, 409, 500) and no log line holds any typed value.
 * City, state and country are not masked (generic words); they are still checked in part 2.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { MIME, makeDocx } from '../documents/__tests__/files'
import {
  DETAILS,
  P,
  TEST_DATABASE_URL,
  approveSpa,
  base,
  bookingWithOffers,
  cleanup,
  giveAccess,
  idOf,
  keyIt,
  makeEnv,
  reset,
  saveDetails,
  sayYes,
  send,
  wipeFlow,
  type Env
} from '../flow/__tests__/flowHarness'

setDefaultTimeout(60_000)

const MASKED: [string, string][] = [
  ['address', DETAILS.buyer.address],
  ['postcode', DETAILS.buyer.postcode],
  ['citizenship', DETAILS.buyer.citizenship],
  ['race', DETAILS.buyer.race],
  ['witness name', DETAILS.witness.name],
  ['witness ic', DETAILS.witness.ic],
  ['witness mobile', DETAILS.witness.mobile],
  ['witness email', DETAILS.witness.email]
]
const ALL_VALUES = [...Object.values(DETAILS.buyer), ...Object.values(DETAILS.witness)]
/** What a model must never see: the value as typed, or the digits of a number written another way. */
const leaks = (text: string, value: string) => {
  if (text.toLowerCase().includes(value.toLowerCase())) return true
  const digits = value.replace(/\D/g, '')
  // a number written with other spaces or dashes is still the same number
  return digits.length >= 5 && new RegExp(`(?<!\\d)${[...digits].join('[\\s-]*')}(?!\\d)`).test(text)
}

describe.skipIf(!TEST_DATABASE_URL)('eSPA details stay out of AI input, errors and logs (AC6)', () => {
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
    env.aiCalls.length = 0
    env.clock.now = new Date('2026-09-18T04:00:00Z')
  })

  const booking = async (n: number) => {
    const o = (await bookingWithOffers(env, n, ['Apex Bank']))['Apex Bank']
    expect((await sayYes(env, n, o.id)).status).toBe(200)
    await giveAccess(env, n, 'legal')
    expect((await saveDetails(env, n)).status).toBe(200)
  }
  const aiText = () => env.aiCalls.map((c) => c.body).join('\n')

  test('a paper that holds every value is masked before the document AI sees it', async () => {
    await booking(1)
    const lines = [
      'Synletterword reference note',
      ...MASKED.map(([label, v]) => `${label}: ${v}`),
      `Written as plain prose: the witness ${DETAILS.witness.name} lives near ${DETAILS.buyer.address}, ${DETAILS.buyer.postcode}.`
    ]
    const res = await env.upload(P.nurul, 'note.docx', makeDocx(lines), MIME.docx)
    expect(res.status).toBeLessThan(500)
    expect(env.aiCalls.length).toBeGreaterThan(0)
    expect(aiText()).toContain('Synletterword') // the text did reach the model, so the check below can fail
    for (const [label, v] of MASKED) expect({ label, leaked: leaks(aiText(), v) }).toEqual({ label, leaked: false })
  })

  test('a note typed with a value is masked before the note helper sees it', async () => {
    await booking(2)
    let asked = 0
    for (const [label, v] of MASKED) {
      env.aiCalls.length = 0
      const res = await send(env, P.nurul, 'POST', `/api/bookings/${idOf(2)}/update-assist`, {
        note: `Synnote call ${label} gave ${v}`
      })
      expect(res.status).toBe(200)
      asked += env.aiCalls.length
      expect(aiText()).toContain('Synnote')
      expect({ label, leaked: leaks(aiText(), v) }).toEqual({ label, leaked: false })
    }
    expect(asked).toBeGreaterThan(0)
  })

  test('a sales question typed with a value is masked before the analysis model sees it', async () => {
    await booking(3)
    for (const [label, v] of MASKED) {
      env.aiCalls.length = 0
      await send(env, P.manager, 'POST', '/api/assistant/analyse', { question: `Synquestion how many units near ${v}` })
      expect(env.aiCalls.length).toBeGreaterThan(0)
      expect(aiText()).toContain('Synquestion')
      expect({ label, leaked: leaks(aiText(), v) }).toEqual({ label, leaked: false })
    }
  })

  test('an older saved version is masked too, not only the latest', async () => {
    await booking(4)
    await saveDetails(env, 4, { ...DETAILS, buyer: { ...DETAILS.buyer, address: '99 Lorong Oldsyn 1' } })
    env.aiCalls.length = 0
    await send(env, P.nurul, 'POST', `/api/bookings/${idOf(4)}/update-assist`, {
      note: `Synnote old address ${DETAILS.buyer.address}`
    })
    expect(aiText()).toContain('Synnote')
    expect(leaks(aiText(), DETAILS.buyer.address)).toBe(false)
  })

  test('no AI request holds race or citizenship when the page, the helper or Ask Mortar run on this booking', async () => {
    await booking(5)
    await approveSpa(env, 5)
    await keyIt(env, 5)
    await send(env, P.nurul, 'GET', base(5))
    await send(env, P.nurul, 'POST', `/api/bookings/${idOf(5)}/say`, {})
    await send(env, P.nurul, 'POST', `/api/bookings/${idOf(5)}/update-assist`, {
      note: 'Synnote called the buyer about signing'
    })
    await send(env, P.manager, 'POST', '/api/assistant/analyse', { question: 'Synquestion units by project' })
    expect(leaks(aiText(), DETAILS.buyer.race)).toBe(false)
    expect(leaks(aiText(), DETAILS.buyer.citizenship)).toBe(false)
  })

  test('a witness passport number is masked in a document and in a typed note', async () => {
    await booking(7)
    for (const passport of ['AB1234', 'XYZABC12']) {
      expect((await saveDetails(env, 7, { ...DETAILS, witness: { ...DETAILS.witness, ic: passport } })).status).toBe(
        200
      )
      env.aiCalls.length = 0
      await env.upload(
        P.nurul,
        'p.docx',
        makeDocx(['Synletterword passport note', `Passport: ${passport}`, `witness ${passport} signs`]),
        MIME.docx
      )
      await send(env, P.nurul, 'POST', `/api/bookings/${idOf(7)}/update-assist`, {
        note: `Synnote passport ${passport}`
      })
      expect(aiText()).toContain('Synnote')
      expect({ passport, leaked: leaks(aiText(), passport) }).toEqual({ passport, leaked: false })
    }
  })

  test('the saved values reach the mask as known values on every path that builds them (offer reading in email intake included)', async () => {
    const { espaKnownValues } = await import('../flow/espaKnown')
    await booking(8)
    const rows = (await env.db.flow!.listEspaDetails([idOf(8)])) as Parameters<typeof espaKnownValues>[0]
    const known = espaKnownValues(rows).map((k) => k.value)
    for (const [label, v] of MASKED) expect({ label, known: known.includes(v) }).toEqual({ label, known: true })
    for (const generic of [DETAILS.buyer.city, DETAILS.buyer.state, DETAILS.buyer.country])
      expect(known).not.toContain(generic)
    // every place that builds known values asks espaKnownValues: the document reader, the note helper, the sales question, the offer reader
    const { readFileSync } = await import('node:fs')
    for (const file of ['documents/pipeline.ts', 'assist/routes.ts', 'assistant/analyse.ts', 'intake.ts']) {
      expect({
        file,
        uses: readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').includes('espaKnownValues')
      }).toEqual({ file, uses: true })
    }
  })

  // ----- part 2: errors and logs -----

  test('no response and no log line holds a typed value: 400, 409 and 500', async () => {
    const lines: string[] = []
    const real = { log: console.log, error: console.error, warn: console.warn, info: console.info }
    const keep = (...a: unknown[]) =>
      void lines.push(
        a
          .map((x) => (x instanceof Error ? `${x.message}\n${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x)))
          .join(' ')
      )
    console.log = console.error = console.warn = console.info = keep
    const answers: string[] = []
    const flow = env.db.flow as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>
    const saved = flow.saveEspaDetails
    try {
      await booking(6)
      // 400: every value typed inside a body that fails a rule
      for (const v of ALL_VALUES) {
        const bad = { buyer: { ...DETAILS.buyer, postcode: 'x' }, witness: { ...DETAILS.witness, name: v } }
        const r = await saveDetails(env, 6, bad)
        expect(r.status).toBe(400)
        answers.push(await r.text())
      }
      // 500: the store fails after the values were read
      expect(typeof saved).toBe('function')
      flow.saveEspaDetails = async () => {
        throw new Error('database down')
      }
      const r500 = await saveDetails(env, 6)
      expect(r500.status).toBe(500)
      answers.push(await r500.text())
      flow.saveEspaDetails = saved!
      // 409: details after approval, then approving or keying again
      expect((await approveSpa(env, 6)).status).toBe(200)
      for (const r of [
        await saveDetails(env, 6),
        await send(env, P.legal, 'POST', `${base(6)}/spa-review`, { decision: 'approve' })
      ]) {
        expect(r.status).toBe(409)
        answers.push(await r.text())
      }
    } finally {
      flow.saveEspaDetails = saved!
      Object.assign(console, real)
    }
    const everything = [...answers, ...lines].join('\n')
    for (const v of ALL_VALUES)
      expect({ v, leaked: everything.toLowerCase().includes(v.toLowerCase()) }).toEqual({ v, leaked: false })
  })
})
