/**
 * POST /api/intake/whatsapp. Real app and test database. Made-up data only: Gin Tan Jia Yi is booking B4TEST-9
 * (IC 000000-00-9019), the buyer the typed PDFs in server/fixtures/whatsapp/ are about.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import { createApp } from '../app'
import { EXE_BYTES, makePdf } from '../documents/__tests__/files'
import {
  PROFILES as P,
  TEST_DATABASE_URL,
  cleanup,
  fakeJev,
  icOf,
  idOf,
  makeEnv,
  nameOf,
  reset,
  seedBooking,
  textFor,
  type Env
} from '../documents/__tests__/harness'

setDefaultTimeout(60_000)

const KEY = 'whatsapp-test-key-0123456789abcdef0123456789'
const GIN = idOf(9)
const OTHER = idOf(2)
const sha = (s: string) => new Bun.CryptoHasher('sha256').update(s).digest('hex')
const paper = (kind: string) => Bun.file(new URL(`../../fixtures/whatsapp/${kind}.typed.pdf`, import.meta.url)).bytes()
const SENT = '2026-09-18T03:59:00Z'
/** A payslip with Gin's IC and unit and a different name: it matches the booking but needs a person's check. */
const GIN_PAYSLIP_OTHER_NAME = [
  'PAYSLIP',
  'Month: July 2026',
  'Name: Someone Else',
  'NRIC No.: 000000-00-9019',
  'Unit: A-09-06'
]

type Msg = { id: string; role?: 'buyer' | 'agent'; file?: string; text?: string; mention?: boolean }
type Answer = { reply: string | null; facts: Record<string, unknown> }

describe.skipIf(!TEST_DATABASE_URL)('POST /api/intake/whatsapp', () => {
  let env: Env
  let app: ReturnType<typeof createApp>
  let n = 0
  const salt = () => `${Date.now()}-${Math.random()}`
  const fresh = () => sha(`m${++n}-${salt()}`)

  const makeApp = (options: { key?: string; bookings?: string } = { key: KEY, bookings: `${GIN},${OTHER}` }) =>
    createApp({
      db: env.db,
      jev: fakeJev(),
      jevAvailable: false,
      now: () => env.clock.now,
      whatsappIntakeKey: options.key,
      whatsappBookings: options.bookings
    })

  function form(booking: string, messages: Msg[], files: Record<string, { bytes: Uint8Array; name: string }> = {}) {
    const body = new FormData()
    body.append(
      'payload',
      JSON.stringify({
        bookingId: booking,
        messages: messages.map((m) => ({ role: 'buyer', sentAt: SENT, ...m }))
      })
    )
    for (const [part, f] of Object.entries(files)) body.append(part, new File([f.bytes], f.name))
    return body
  }

  async function post(body: FormData | string, headers: Record<string, string> = { authorization: `Bearer ${KEY}` }) {
    const res = await app.fetch(new Request('http://test/api/intake/whatsapp', { method: 'POST', body, headers }))
    if (!res) throw new Error('no route')
    return res
  }

  async function send(
    messages: Msg[],
    files: Record<string, { bytes: Uint8Array; name: string }> = {},
    booking = GIN
  ): Promise<Answer> {
    const res = await post(form(booking, messages, files))
    expect(res.status).toBe(200)
    return (await res.json()) as Answer
  }

  const file = (id: string, name: string, bytes: Uint8Array) =>
    [{ id, file: 'file0' }, { file0: { bytes, name } }] as [Msg, Record<string, { bytes: Uint8Array; name: string }>]

  async function seedGin() {
    await seedBooking(env, { n: 9, ic: '000000-00-9019', name: 'Gin Tan Jia Yi' })
    await env.sql`update bookings set unit = 'A-09-06' where id = ${GIN}`
  }
  const documents = (booking = GIN) =>
    env.sql`select id, uploaded_by, uploaded_by_id, booking_id, doc_type from documents
      where uploaded_by_id = ${P.nurul} and (booking_id = ${booking} or booking_id is null)`
  const messagesOf = (booking = GIN) => env.sql`select * from messages where booking_id = ${booking}`
  const events = async (booking = GIN) =>
    (await env.db.eventsForBooking(booking)).filter((e) => e.kind === 'documents_received')

  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await env.sql`delete from messages where booking_id like 'B4TEST-%'`
    await env.sql`delete from intake_deliveries where message_id like 'wa:%'`
    await cleanup(env)
  })
  beforeEach(async () => {
    await env.sql`delete from messages where booking_id like 'B4TEST-%'`
    await env.sql`delete from intake_deliveries where message_id like 'wa:%'`
    await reset(env)
    env.clock.now = new Date('2026-09-18T04:00:00Z')
    app = makeApp()
  })
  afterEach(() => {
    spyOn(console, 'error').mockRestore()
  })

  describe('who may call it', () => {
    test('answers 404 while no key is set, and for a key under 32 characters', async () => {
      for (const key of [undefined, 'short-key']) {
        app = makeApp({ key, bookings: GIN })
        const res = await post(form(GIN, []), { authorization: `Bearer ${key ?? KEY}` })
        expect(res.status).toBe(404)
      }
    })

    test('answers 401 for a missing, wrong or non-bearer key', async () => {
      await seedGin()
      for (const authorization of [undefined, `Bearer ${KEY}x`, `Basic ${KEY}`, 'Bearer ']) {
        const headers: Record<string, string> = authorization ? { authorization } : {}
        const res = await post(form(GIN, [{ id: fresh() }]), headers)
        expect(res.status).toBe(401)
      }
    })

    test('answers 404 for a booking that is not listed or does not exist', async () => {
      await seedGin()
      app = makeApp({ key: KEY, bookings: OTHER })
      expect((await post(form(GIN, [{ id: fresh(), text: 'hi' }]))).status).toBe(404)
      app = makeApp({ key: KEY, bookings: 'BK-0000' })
      expect((await post(form('BK-0000', [{ id: fresh(), text: 'hi' }]))).status).toBe(404)
    })

    test('answers 404 when the booking has no sales owner profile', async () => {
      await seedBooking(env, { n: 3, salesOwner: 'Someone Else' })
      app = makeApp({ key: KEY, bookings: idOf(3) })
      expect((await post(form(idOf(3), [{ id: fresh(), text: 'hi' }]))).status).toBe(404)
    })

    test('answers 429 after 60 requests a minute, and again allows one in the next minute', async () => {
      for (let i = 0; i < 60; i++) expect((await post('not a form')).status).toBe(400)
      expect((await post('not a form')).status).toBe(429)
      env.clock.now = new Date(env.clock.now.getTime() + 61_000)
      expect((await post('not a form')).status).toBe(400)
    })
  })

  describe('what it refuses', () => {
    test('answers 400 for a body that is not a form, a bad payload, a bad ID or a missing file part', async () => {
      await seedGin()
      expect(
        (await post('{"bookingId":"x"}', { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' })).status
      ).toBe(400)
      const noPayload = new FormData()
      noPayload.append('other', 'x')
      expect((await post(noPayload)).status).toBe(400)
      const broken = new FormData()
      broken.append('payload', '{not json')
      expect((await post(broken)).status).toBe(400)
      expect((await post(form(GIN, []))).status).toBe(400)
      expect((await post(form(GIN, [{ id: 'not-a-digest', text: 'hi' }]))).status).toBe(400)
      expect((await post(form(GIN, [{ id: fresh(), file: 'file0' }]))).status).toBe(400)
      const twice = fresh()
      expect(
        (
          await post(
            form(GIN, [
              { id: twice, text: 'a' },
              { id: twice, text: 'b' }
            ])
          )
        ).status
      ).toBe(400)
      const seven = Object.fromEntries(
        Array.from({ length: 7 }, (_, i) => [`file${i}`, { bytes: EXE_BYTES, name: 'a.bin' }])
      )
      expect((await post(form(GIN, [{ id: fresh(), file: 'file0' }], seven))).status).toBe(400)
    })

    test('answers 413 for a file over 5 MB, a request over 15 MB and more than 20 messages', async () => {
      await seedGin()
      const big = { bytes: new Uint8Array(5 * 1024 * 1024 + 1), name: 'big.pdf' }
      const [m1, f1] = file(fresh(), 'big.pdf', big.bytes)
      expect((await post(form(GIN, [m1], f1))).status).toBe(413)
      const parts = Object.fromEntries(
        Array.from({ length: 4 }, (_, i) => [
          `file${i}`,
          { bytes: new Uint8Array(4 * 1024 * 1024 + 1), name: `p${i}.pdf` }
        ])
      )
      const four = Array.from({ length: 4 }, (_, i) => ({ id: fresh(), file: `file${i}` }))
      expect((await post(form(GIN, four, parts))).status).toBe(413)
      const many = Array.from({ length: 21 }, () => ({ id: fresh(), text: 'hi' }))
      expect((await post(form(GIN, many))).status).toBe(413)
      const declared = await post(form(GIN, [{ id: fresh(), text: 'hi' }]), {
        authorization: `Bearer ${KEY}`,
        'content-length': String(16 * 1024 * 1024)
      })
      expect(declared.status).toBe(413)
    })
  })

  describe('papers', () => {
    test('one usual paper from the group records itself with no click, shown as sent by the buyer', async () => {
      await seedGin()
      const [m, f] = file(fresh(), 'IMG-0001.pdf', await paper('payslip'))
      const answer = await send([m], f)
      expect(answer.reply).toBe(
        'Received: Payslip\nStill needed: EPF Statement, Bank Statement, IC Copy, Employment Letter, Tax Form'
      )
      expect(answer.facts).toEqual({
        filed: ['Payslip'],
        alreadyOnFile: [],
        held: 0,
        refused: 0,
        needed: ['EPF Statement', 'Bank Statement', 'IC Copy', 'Employment Letter', 'Tax Form']
      })
      const [doc] = await documents()
      expect(doc.uploaded_by).toBe('Gin Tan Jia Yi through WhatsApp')
      expect(doc.uploaded_by_id).toBe(P.nurul)
      expect(doc.booking_id).toBe(GIN)
      const [event] = await events()
      expect(event.status).toBe('confirmed')
      expect(event.document).toBe('payslip')
    })

    test('several papers in one batch get one reply that names each', async () => {
      await seedGin()
      const files = {
        file0: { bytes: await paper('payslip'), name: 'a.pdf' },
        file1: { bytes: await paper('epf_statement'), name: 'b.pdf' },
        file2: { bytes: await paper('employment_letter'), name: 'c.pdf' }
      }
      const answer = await send(
        [
          { id: fresh(), file: 'file0' },
          { id: fresh(), file: 'file1' },
          { id: fresh(), file: 'file2' }
        ],
        files
      )
      expect(answer.reply).toBe(
        'Received: Payslip, EPF Statement, Employment Letter\nStill needed: Bank Statement, IC Copy, Tax Form'
      )
    })

    test('the last paper says that is all 6, and a mention with no file repeats it', async () => {
      await seedGin()
      const kinds = ['payslip', 'epf_statement', 'bank_statement', 'ic_copy', 'employment_letter', 'tax_form']
      const files = Object.fromEntries(
        await Promise.all(kinds.map(async (k, i) => [`file${i}`, { bytes: await paper(k), name: `${k}.pdf` }]))
      )
      const first = await send(
        kinds.map((_, i) => ({ id: fresh(), file: `file${i}` })),
        files
      )
      expect(first.reply).toBe(
        'Received: Payslip, EPF Statement, Bank Statement, IC Copy, Employment Letter, Tax Form\nAll 6 on file: IC Copy, Bank Statement, Payslip, EPF Statement, Employment Letter, Tax Form'
      )
      const ask = await send([{ id: fresh(), role: 'agent', mention: true }])
      expect(ask.reply).toBe(
        'All 6 on file: IC Copy, Bank Statement, Payslip, EPF Statement, Employment Letter, Tax Form'
      )
    })

    test("another buyer's IC is held for staff, and the reply says nothing of why or who", async () => {
      await seedGin()
      await seedBooking(env, { n: 2 })
      const [m, f] = file(fresh(), 'theirs.pdf', makePdf(textFor('payslip', 2)))
      const answer = await send([m], f)
      expect(answer.reply).toBe(
        'Our team will check 1 file.\nStill needed: Payslip, EPF Statement, Bank Statement, IC Copy, Employment Letter, Tax Form'
      )
      expect(JSON.stringify(answer)).not.toMatch(/Testbuyer|000000-00|B4TEST|IMG|theirs/)
      expect(await events(OTHER)).toHaveLength(0)
      expect(await events(GIN)).toHaveLength(0)
      const held = await documents()
      expect(held).toHaveLength(1)
      expect(held[0].booking_id).toBeNull()
    })

    test('a paper that waits for a check is not asked for again', async () => {
      await seedGin()
      const files = {
        file0: { bytes: await paper('epf_statement'), name: 'a.pdf' },
        file1: { bytes: makePdf(GIN_PAYSLIP_OTHER_NAME), name: 'b.pdf' }
      }
      const answer = await send(
        [
          { id: fresh(), file: 'file0' },
          { id: fresh(), file: 'file1' }
        ],
        files
      )
      expect(answer.reply).toBe(
        'Received: EPF Statement\nOur team will check 1 file.\nStill needed: Bank Statement, IC Copy, Employment Letter, Tax Form'
      )
    })

    test('a bank offer or a signed SPA sent as a file waits for a person and records nothing', async () => {
      await seedBooking(env, { n: 9, ic: '000000-00-9019', name: 'Gin Tan Jia Yi', banks: ['Apex Bank'] })
      await env.sql`update bookings set unit = ${'T-09-09'} where id = ${GIN}`
      for (const kind of ['letter_of_offer', 'signed_spa'] as const) {
        // The booking's own IC and name, so only the six-papers rule can hold these files.
        const lines = textFor(kind, 9).map((l) =>
          l.replace(icOf(9), '000000-00-9019').replace(nameOf(9), 'Gin Tan Jia Yi')
        )
        const [m, f] = file(fresh(), `${kind}.pdf`, makePdf(lines))
        const answer = await send([m], f)
        expect(answer.facts.held).toBe(1)
        expect(answer.reply).toMatch(/^Our team will check 1 file\./)
      }
      const kinds = (await env.db.eventsForBooking(GIN)).map((e) => e.kind)
      expect(kinds).not.toContain('loan_approved')
      expect(kinds).not.toContain('spa_signed')
      expect((await documents()).every((d: { booking_id: string | null }) => d.booking_id === null)).toBe(true)
    })

    test('a file that is not a PDF, photo or Word file is refused kindly and stored nowhere', async () => {
      await seedGin()
      const [m, f] = file(fresh(), 'run.exe', EXE_BYTES)
      const answer = await send([m], f)
      expect(answer.reply).toBe(
        "I can't open 1 file. Please send a PDF or a photo.\nStill needed: Payslip, EPF Statement, Bank Statement, IC Copy, Employment Letter, Tax Form"
      )
      expect(await documents()).toHaveLength(0)
    })

    test('a PDF with no readable text is held', async () => {
      await seedGin()
      const [m, f] = file(fresh(), 'blank.pdf', makePdf([]))
      const answer = await send([m], f)
      expect(answer.facts.held).toBe(1)
      expect(answer.reply).toMatch(/^Our team will check 1 file\./)
    })

    test('a paper already on file is acknowledged, never filed twice', async () => {
      await seedGin()
      const bytes = await paper('payslip')
      const [m1, f1] = file(fresh(), 'a.pdf', bytes)
      await send([m1], f1)
      const [m2, f2] = file(fresh(), 'again.pdf', bytes)
      const same = await send([m2], f2)
      expect(same.reply).toBe(
        'I already have your Payslip.\nStill needed: EPF Statement, Bank Statement, IC Copy, Employment Letter, Tax Form'
      )
      expect(same.facts.alreadyOnFile).toEqual(['Payslip'])
      const edited = [...GIN_PAYSLIP_OTHER_NAME.slice(0, 2), ...GIN_PAYSLIP_OTHER_NAME.slice(3)]
      const [m3, f3] = file(fresh(), 'b.pdf', makePdf(edited))
      const other = await send([m3], f3)
      expect(other.facts.alreadyOnFile).toEqual(['Payslip'])
      expect(await events()).toHaveLength(1)
    })
  })

  describe('messages', () => {
    test('the buyer text is kept with the WhatsApp channel and the buyer name, and the reply is silent without a mention', async () => {
      await seedGin()
      const answer = await send([{ id: fresh(), text: 'Is the monthly too high for me?' }])
      expect(answer.reply).toBeNull()
      const rows = await messagesOf()
      expect(rows).toHaveLength(1)
      expect(rows[0].channel).toBe('whatsapp')
      expect(rows[0].sender_name).toBe('Gin Tan Jia Yi')
      expect(rows[0].sender_role).toBe('buyer')
      expect(rows[0].body).toBe('Is the monthly too high for me?')
    })

    test('a mention beside a buyer question says only papers are helped, and stores the question', async () => {
      await seedGin()
      const answer = await send([
        { id: fresh(), text: 'Is the monthly too high for me?' },
        { id: fresh(), role: 'agent', mention: true }
      ])
      expect(answer.reply).toBe("I can only help with this booking's papers.")
      expect(await messagesOf()).toHaveLength(1)
    })

    test('a mention alone says what is still needed; an agent text is not stored', async () => {
      await seedGin()
      const answer = await send([{ id: fresh(), role: 'agent', mention: true, text: 'internal note from staff' }])
      expect(answer.reply).toBe(
        'Still needed: Payslip, EPF Statement, Bank Statement, IC Copy, Employment Letter, Tax Form'
      )
      expect(await messagesOf()).toHaveLength(0)
    })

    test('a caption on a file is kept as the buyer text', async () => {
      await seedGin()
      const [m, files] = file(fresh(), 'payslip.pdf', await paper('payslip'))
      await send([{ ...m, text: 'Here is my payslip' }], files)
      const rows = await messagesOf()
      expect(rows).toHaveLength(1)
      expect(rows[0].body).toBe('Here is my payslip')
      expect((await events()).map((e) => e.document)).toContain('payslip')
    })

    test('a retry that arrives while its batch is read gets the same answer', async () => {
      await seedGin()
      const id = fresh()
      const bytes = await paper('payslip')
      const twice = () =>
        post(form(GIN, [{ id, file: 'file0' }], { file0: { bytes, name: 'payslip.pdf' } })).then(
          async (r) => (await r.json()) as Answer
        )
      const [first, second] = await Promise.all([twice(), twice()])
      expect(first.reply).toContain('Received: Payslip')
      expect(second).toEqual(first)
      expect((await events()).filter((e) => e.document === 'payslip')).toHaveLength(1)
    })

    test("a reading of the buyer's chat text never stops a paper being asked for", async () => {
      await seedGin()
      await env.db.insertEvent({
        id: `EV-B4TEST-JEV-${salt()}`,
        bookingId: GIN,
        applicationId: null,
        track: 'loan',
        kind: 'documents_received',
        occurredAt: SENT,
        recordedAt: SENT,
        reportedBy: 'Jev',
        verifiedBy: null,
        status: 'provisional',
        source: 'jev',
        messageId: null,
        document: 'payslip',
        note: null
      })
      const answer = await send([{ id: fresh(), role: 'agent', mention: true }])
      expect(answer.reply).toContain('Payslip')
    })

    test('a mention already answered is not answered again beside new text', async () => {
      await seedGin()
      const mention = { id: fresh(), role: 'agent' as const, mention: true }
      expect((await send([mention])).reply).not.toBeNull()
      expect((await send([mention, { id: fresh(), text: 'Thanks, sending soon.' }])).reply).toBeNull()
    })

    test('the signals route leaves WhatsApp messages out', async () => {
      await seedGin()
      await send([{ id: fresh(), text: 'Thank you, sending the rest tomorrow.' }])
      const res = await env.call(P.nurul, `/api/bookings/${GIN}/signals`)
      expect(res.status).toBe(404)
    })

    test('an older database gets its channel check widened', async () => {
      await env.sql`alter table messages drop constraint messages_channel_check`
      await env.sql`alter table messages add constraint messages_channel_check check (channel in ('manual', 'email'))`
      const { applySchema } = await import('../../db/reset')
      await applySchema(env.sql)
      await seedGin()
      expect((await send([{ id: fresh(), text: 'hello' }])).reply).toBeNull()
      expect(await messagesOf()).toHaveLength(1)
    })
  })

  describe('repeats and closed bookings', () => {
    test('the same batch twice is recorded once and answered once', async () => {
      await seedGin()
      const batch = fresh()
      const make = async () =>
        send(
          [
            { id: batch, file: 'file0' },
            { id: fresh2(batch), text: 'here you go' }
          ],
          {
            file0: { bytes: await paper('payslip'), name: 'a.pdf' }
          }
        )
      const fresh2 = (s: string) => sha(`${s}-text`)
      const first = await make()
      const second = await make()
      expect(second).toEqual(first)
      expect(first.reply).toMatch(/^Received: Payslip\n/)
      expect(await events()).toHaveLength(1)
      expect(await documents()).toHaveLength(1)
      expect(await messagesOf()).toHaveLength(1)
    })

    test('a batch of only known IDs after 5 minutes gets no reply', async () => {
      await seedGin()
      const id = fresh()
      const [m, f] = file(id, 'a.pdf', await paper('payslip'))
      const first = await send([m], f)
      expect(first.reply).not.toBeNull()
      env.clock.now = new Date(env.clock.now.getTime() + 5 * 60_000 + 1000)
      const late = await send([m], f)
      expect(late.reply).toBeNull()
      expect(await events()).toHaveLength(1)
    })

    test('a failed write gives the message ID back so a resend is read', async () => {
      await seedGin()
      const id = fresh()
      const [m, f] = file(id, 'a.pdf', await paper('payslip'))
      const spy = spyOn(env.db, 'insertDocument').mockRejectedValueOnce(new Error('db down'))
      const failed = await post(form(GIN, [m], f))
      spy.mockRestore()
      expect(failed.status).toBe(500)
      expect(await env.db.intake!.delivered(`wa:${id}`)).toBe(false)
      expect((await send([m], f)).reply).toMatch(/^Received: Payslip\n/)
    })

    test('a closed booking gets no reply and nothing is stored', async () => {
      await seedBooking(env, { n: 9, ic: '000000-00-9019', name: 'Gin Tan Jia Yi', stage: 'cancelled' })
      const [m, f] = file(fresh(), 'a.pdf', await paper('payslip'))
      const answer = await send([m, { id: fresh(), role: 'agent', mention: true }], f)
      expect(answer.reply).toBeNull()
      expect(await documents()).toHaveLength(0)
      expect(await messagesOf()).toHaveLength(0)
    })
  })

  describe('what never leaks', () => {
    test('no key, file name or message text reaches an error or a log', async () => {
      await seedGin()
      const logged: string[] = []
      for (const method of ['error', 'log', 'warn'] as const)
        spyOn(console, method).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(' ')))
      const secret = 'Payslip-of-Gin-SECRET-name.pdf'
      const wrong = await post(
        form(GIN, [{ id: fresh(), file: 'file0' }], { file0: { bytes: EXE_BYTES, name: secret } }),
        {
          authorization: `Bearer ${KEY}wrong`
        }
      )
      const bad = await post(
        form(GIN, [{ id: 'bad', file: 'file0', text: 'private words' }], { file0: { bytes: EXE_BYTES, name: secret } })
      )
      const spy = spyOn(env.db, 'insertDocument').mockRejectedValue(new Error(`boom ${secret} ${KEY}`))
      const [m, f] = file(fresh(), secret, await paper('payslip'))
      const broken = await post(form(GIN, [m], f))
      spy.mockRestore()
      expect(broken.status).toBe(500)
      for (const text of [await wrong.text(), await bad.text(), await broken.text(), ...logged]) {
        expect(text).not.toContain(KEY)
        expect(text).not.toContain(secret)
        expect(text).not.toContain('private words')
      }
      expect(logged.length).toBeGreaterThan(0)
    })
  })
})
