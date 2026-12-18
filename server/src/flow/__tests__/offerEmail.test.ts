/**
 * T4 (#628): a banker's offer email fills in the offer on the flow page. Real database, the real app and
 * intake route; the AI backup is the harness's fake model, so the outbound request can be read.
 * Bookings here are BK-88nn because intake finds a booking by a BK id in the address or subject.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { simNow, todayInMalaysia } from '@mortar/core'
import { makePdf } from '../../documents/__tests__/files'
import { P, TEST_DATABASE_URL, TERMS, cleanup, json, makeEnv, send, type Env } from './flowHarness'

setDefaultTimeout(60_000)

const ID = (n: number) => `BK-88${String(n).padStart(2, '0')}`
const IC = (n: number) => `000000-00-88${String(n).padStart(2, '0')}`
const NAME = (n: number) => `Samplebuyer Number${n} Syn`
const UNIT = (n: number) => `Z-88-${String(n).padStart(2, '0')}`
const PHONE = (n: number) => `+60 00-000 88${String(n).padStart(2, '0')}`
const BANKER = 'kelvin@apex.example'
let seq = 0
const RUN = crypto.randomUUID().slice(0, 8)

describe.skipIf(!TEST_DATABASE_URL)('offer by email', () => {
  let env: Env
  let authorization = ''
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await clearBookings()
    await cleanup(env)
  })
  beforeEach(async () => {
    await clearBookings()
    env.aiCalls.length = 0
    env.ai.answer = { docType: null }
    env.ai.status = 200
    env.ai.throws = false
    const key = await send(env, P.manager, 'POST', '/api/connections/email')
    authorization = (await json(key)).authorization
    for (const [address, role] of [[BANKER, 'banker']]) {
      await send(env, P.manager, 'PUT', '/api/connections/email/senders', { address, name: 'Kelvin Teo', role })
    }
  })

  async function clearBookings() {
    const like = 'BK-88%'
    await env.sql`delete from documents where booking_id like ${like}`
    await env.sql`delete from event_reviews where event_id in (select id from events where booking_id like ${like})`
    await env.sql`delete from events where booking_id like ${like}`
    await env.sql`delete from loan_applications where booking_id like ${like}`
    await env.sql`delete from flow_records where booking_id like ${like}`
    await env.sql`delete from tasks where booking_id like ${like}`
    await env.sql`delete from bookings where id like ${like}`
    await env.sql`delete from intake_rejects`
    await env.sql`delete from intake_deliveries`
  }

  async function seed(n: number, banks: string[] = ['Apex Bank']) {
    await env.sql`insert into bookings ${env.sql({
      id: ID(n),
      project: 'B4TEST Project',
      unit: UNIT(n),
      price_rm: 550000,
      booking_date: '2026-09-02',
      buyer: {
        name: NAME(n),
        ic: IC(n),
        phone: PHONE(n),
        age: 31,
        grossMonthlyIncomeRm: 9500,
        monthlyCommitmentsRm: 600,
        propertiesOwned: 0
      },
      sales_owner: 'Nurul Aina',
      loan_owner: 'Tan Mei Ling',
      legal_firm: 'Khor & Associates'
    })}`
    const at = '2026-09-02T10:00:00+08:00'
    const ev = (id: string, kind: 'booked' | 'loan_submitted', applicationId: string | null) => ({
      id: `${ID(n)}-EV-${id}`,
      bookingId: ID(n),
      applicationId,
      track: kind === 'booked' ? ('sales' as const) : ('loan' as const),
      kind,
      occurredAt: at,
      recordedAt: at,
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed' as const,
      source: 'staff' as const,
      messageId: null,
      document: null,
      note: null
    })
    await env.db.insertEvent(ev('booked', 'booked', null))
    for (const [i, bank] of banks.entries()) {
      const app = { id: `${ID(n)}-APP-${i}`, bookingId: ID(n), bank, banker: 'Kelvin Teo' }
      await env.db.insertApplication(app, ev(`sub${i}`, 'loan_submitted', app.id))
    }
  }

  const pdfOf = (n: number, lines: string[], bank = 'Apex Bank') =>
    makePdf([
      `${bank} Berhad`,
      'LETTER OF OFFER',
      `Name: ${NAME(n)}`,
      `NRIC No.: ${IC(n)}`,
      `Unit: ${UNIT(n)}, B4TEST Project`,
      ...lines
    ])
  const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')

  /** A picture-only PDF (no text layer), so its text can only come from OCR. */
  async function scannedPdf(lines: string[]): Promise<Uint8Array> {
    const { createCanvas } = await import('@napi-rs/canvas')
    const width = 1200
    const height = 420
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#000000'
    ctx.font = '30px sans-serif'
    lines.forEach((line, i) => ctx.fillText(line, 30, 50 + i * 45))
    const jpeg = canvas.toBuffer('image/jpeg')
    const content = `q ${width} 0 0 ${height} 0 0 cm /Im1 Do Q`
    const bodies = [
      Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
      Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
      Buffer.from(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents 4 0 R /Resources << /XObject << /Im1 5 0 R >> >> >>`
      ),
      Buffer.from(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`),
      Buffer.concat([
        Buffer.from(
          `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`
        ),
        jpeg,
        Buffer.from('\nendstream')
      ])
    ]
    const parts: Buffer[] = [Buffer.from('%PDF-1.4\n')]
    const offsets: number[] = []
    let at = parts[0]!.length
    bodies.forEach((body, i) => {
      offsets.push(at)
      const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), body, Buffer.from('\nendobj\n')])
      parts.push(chunk)
      at += chunk.length
    })
    const xref = Buffer.from(
      `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
    )
    parts.push(xref, Buffer.from(`trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`))
    return new Uint8Array(Buffer.concat(parts))
  }

  /** A CloudMailin-style delivery. */
  function cloudMail(
    n: number,
    o: {
      text?: string
      pdfs?: { name: string; bytes: Uint8Array }[]
      from?: string
      id?: string
      subject?: string
    } = {}
  ) {
    seq += 1
    return {
      envelope: { from: o.from ?? BANKER, to: `intake+${ID(n)}@mail.example` },
      headers: {
        from: `Kelvin Teo <${o.from ?? BANKER}>`,
        subject: o.subject ?? 'Your loan offer',
        message_id: o.id ?? `<offer-${RUN}-${n}-${seq}@bank.example>`
      },
      plain: o.text ?? '',
      attachments: (o.pdfs ?? []).map((p) => ({
        file_name: p.name,
        content_type: 'application/pdf',
        size: p.bytes.length,
        content: b64(p.bytes)
      }))
    }
  }
  const deliver = (payload: unknown, auth = authorization) =>
    env.app.fetch(
      new Request('http://test/api/intake/email', {
        method: 'POST',
        headers: { authorization: auth },
        body: JSON.stringify(payload)
      })
    )

  /** Reading runs after the webhook answers, so wait for the card to show what it should. */
  async function until<T>(read: () => Promise<T>, ok: (v: T) => boolean, ms = 12_000): Promise<T> {
    const end = Date.now() + ms
    let v = await read()
    while (!ok(v) && Date.now() < end) {
      await Bun.sleep(150)
      v = await read()
    }
    return v
  }
  const flowUrl = (n: number) => `/api/bookings/${ID(n)}/flow`
  const view = async (n: number) => json(await env.call(P.manager, flowUrl(n)))
  const offerRows = async (n: number) =>
    (await env.sql`select 1 from flow_records where booking_id = ${ID(n)} and kind = 'offer'`).length
  const docsOf = async (n: number) => (await env.db.documentsForBooking(ID(n))).length
  const confirmedApprovals = async (n: number) =>
    (await env.db.eventsForBooking(ID(n))).filter((e) => e.kind === 'loan_approved' && e.status === 'confirmed').length

  test('AC1: one emailed offer PDF with no text gives exactly one offer row linked to its stored document', async () => {
    await seed(1)
    const res = await deliver(cloudMail(1, { pdfs: [{ name: 'offer.pdf', bytes: pdfOf(1, TERMS) }] }))
    expect(res!.status).toBe(200)
    const v = await until(
      () => view(1),
      (x) => x.offers.length > 0
    )
    expect(v.offers).toHaveLength(1)
    expect(v.offers[0]).toMatchObject({
      bank: 'Apex Bank',
      amountRm: 450000,
      ratePct: 4.1,
      monthlyRm: 2100.35,
      acceptBy: '2026-12-31',
      source: 'email'
    })
    expect(v.offers[0].documentId).toBeTruthy()
    await Bun.sleep(500)
    expect(await offerRows(1)).toBe(1)
    expect(await docsOf(1)).toBe(1)
    expect(v.card.id).toBe('offer_ready')
  })

  test('the same delivery twice still gives one offer and one document', async () => {
    await seed(2)
    const payload = cloudMail(2, {
      pdfs: [{ name: 'offer.pdf', bytes: pdfOf(2, TERMS) }],
      id: `<same-${RUN}@bank.example>`
    })
    await deliver(payload)
    await until(
      () => offerRows(2),
      (c) => c > 0
    )
    await deliver(payload)
    await Bun.sleep(800)
    expect(await offerRows(2)).toBe(1)
    expect(await docsOf(2)).toBe(1)
  })

  test('the same text offer delivery posted twice at once gives one offer row', async () => {
    await seed(31)
    const payload = cloudMail(31, {
      text: 'Good news. Facility amount: RM 430,000. Interest rate: 4.10% a year. Accept by: 31 December 2026.',
      id: `<conc-text-${RUN}@bank.example>`
    })
    await Promise.all([deliver(payload), deliver(payload)])
    await until(
      () => offerRows(31),
      (c) => c > 0
    )
    await Bun.sleep(800)
    expect(await offerRows(31)).toBe(1)
  })

  test('the same PDF offer delivery posted twice at once gives one offer row and one document', async () => {
    await seed(32)
    const payload = cloudMail(32, {
      pdfs: [{ name: 'offer.pdf', bytes: pdfOf(32, TERMS) }],
      id: `<conc-pdf-${RUN}@bank.example>`
    })
    await Promise.all([deliver(payload), deliver(payload)])
    await until(
      () => offerRows(32),
      (c) => c > 0
    )
    await Bun.sleep(800)
    expect(await offerRows(32)).toBe(1)
    expect(await docsOf(32)).toBe(1)
    // The delivery is recorded, so a later repeat is turned away too.
    await deliver(payload)
    await Bun.sleep(800)
    expect(await offerRows(32)).toBe(1)
    expect(await docsOf(32)).toBe(1)
  })

  test('the same PDF in two different deliveries at once gives one offer row and one document', async () => {
    await seed(33)
    const pdf = { name: 'offer.pdf', bytes: pdfOf(33, TERMS) }
    await Promise.all([
      deliver(cloudMail(33, { text: '', pdfs: [pdf], id: `<two-a-${RUN}@bank.example>` })),
      deliver(cloudMail(33, { text: '', pdfs: [pdf], id: `<two-b-${RUN}@bank.example>` }))
    ])
    await until(
      () => offerRows(33),
      (c) => c > 0
    )
    await Bun.sleep(800)
    expect(await offerRows(33)).toBe(1)
    expect(await docsOf(33)).toBe(1)
  })

  test('when storing the PDF fails, a resend of the same PDF still makes the offer', async () => {
    await seed(42)
    const pdf = { name: 'offer.pdf', bytes: pdfOf(42, TERMS) }
    const original = env.db.insertDocument
    env.db.insertDocument = async () => {
      throw new Error('disk full')
    }
    await deliver(cloudMail(42, { text: '', pdfs: [pdf] }))
    await Bun.sleep(1500)
    env.db.insertDocument = original
    expect(await offerRows(42)).toBe(0)
    await deliver(cloudMail(42, { text: '', pdfs: [pdf] }))
    await until(
      () => offerRows(42),
      (c) => c > 0
    )
    expect(await offerRows(42)).toBe(1)
    expect(await docsOf(42)).toBe(1)
  })

  test('a PDF-only mail that gives no offer is kept as PDF Not Read, so it does not vanish', async () => {
    await seed(34)
    const subject = `Unread PDF ${RUN}`
    await deliver(
      cloudMail(34, {
        text: '',
        subject,
        pdfs: [{ name: 'slip.pdf', bytes: makePdf(['PAYSLIP', `Name: ${NAME(34)}`, `NRIC No.: ${IC(34)}`]) }]
      })
    )
    await until(
      async () => (await env.sql`select reason from intake_rejects where subject = ${subject}`).length,
      (c) => c > 0
    )
    const [row] = await env.sql`select reason from intake_rejects where subject = ${subject}`
    expect(row.reason).toBe('not_read')
    expect(await offerRows(34)).toBe(0)
  })

  test('the Postmark shape works too', async () => {
    await seed(3)
    const bytes = pdfOf(3, TERMS)
    const payload = {
      FromFull: { Email: BANKER, Name: 'Kelvin Teo' },
      Subject: `Offer ${ID(3)}`,
      MessageID: `pm-${RUN}-3`,
      MailboxHash: ID(3),
      TextBody: '',
      Attachments: [
        { Name: 'offer.pdf', ContentType: 'application/pdf', ContentLength: bytes.length, Content: b64(bytes) }
      ]
    }
    expect((await deliver(payload))!.status).toBe(200)
    const v = await until(
      () => view(3),
      (x) => x.offers.length > 0
    )
    expect(v.offers[0]).toMatchObject({ amountRm: 450000, source: 'email' })
  })

  test('only the first PDF is used', async () => {
    await seed(4)
    const first = pdfOf(4, ['Facility amount: RM 450,000', 'Accept by: 31 December 2026'])
    const second = pdfOf(4, ['Facility amount: RM 300,000', 'Accept by: 31 December 2026'])
    await deliver(
      cloudMail(4, {
        pdfs: [
          { name: 'a.pdf', bytes: first },
          { name: 'b.pdf', bytes: second }
        ]
      })
    )
    const v = await until(
      () => view(4),
      (x) => x.offers.length > 0
    )
    await Bun.sleep(500)
    expect(v.offers).toHaveLength(1)
    expect(v.offers[0].amountRm).toBe(450000)
    expect(await offerRows(4)).toBe(1)
    expect(await docsOf(4)).toBe(1)
  })

  test('an offer written in the email text, with no PDF, gives an offer without a document', async () => {
    await seed(5)
    await deliver(
      cloudMail(5, {
        text: 'Good news. Facility amount: RM 430,000. Interest rate: 4.10% a year. Accept by: 31 December 2026.'
      })
    )
    const v = await until(
      () => view(5),
      (x) => x.offers.length > 0
    )
    expect(v.offers[0]).toMatchObject({
      bank: 'Apex Bank',
      amountRm: 430000,
      ratePct: 4.1,
      acceptBy: '2026-12-31',
      source: 'email',
      documentId: null
    })
    expect(v.offers[0].nameUnit).toBe('unverified')
  })

  test('AC2: a non-offer reply from the same banker creates no offer and leaves the existing one', async () => {
    await seed(6)
    await deliver(cloudMail(6, { pdfs: [{ name: 'offer.pdf', bytes: pdfOf(6, TERMS) }] }))
    await until(
      () => offerRows(6),
      (c) => c > 0
    )
    for (const text of [
      'Thanks, we have received your documents and will revert next week.',
      'Please call me about the offer for your client.'
    ]) {
      expect((await deliver(cloudMail(6, { text })))!.status).toBe(200)
    }
    await Bun.sleep(800)
    expect(await offerRows(6)).toBe(1)
    const v = await view(6)
    expect(v.offers).toHaveLength(1)
    expect(v.offers[0].amountRm).toBe(450000)
  })

  test('a Letter of Offer reply with no terms creates no offer and leaves the existing one', async () => {
    await seed(33)
    await deliver(cloudMail(33, { pdfs: [{ name: 'offer.pdf', bytes: pdfOf(33, TERMS) }] }))
    await until(
      () => offerRows(33),
      (c) => c > 0
    )
    const res = await deliver(
      cloudMail(33, {
        subject: 'Re: Letter of Offer',
        text: 'Thanks, documents received, will revert'
      })
    )
    expect(res!.status).toBe(200)
    await Bun.sleep(1000)
    expect(await offerRows(33)).toBe(1)
    const v = await view(33)
    expect(v.offers).toHaveLength(1)
    expect(v.offers[0].amountRm).toBe(450000)
  })

  test('a non-offer PDF (a payslip) makes no offer', async () => {
    await seed(7)
    await deliver(
      cloudMail(7, {
        text: 'Attached.',
        pdfs: [
          {
            name: 'slip.pdf',
            bytes: makePdf(['PAYSLIP', `Name: ${NAME(7)}`, `NRIC No.: ${IC(7)}`, 'Basic salary RM 6,000.00'])
          }
        ]
      })
    )
    await Bun.sleep(1500)
    expect(await offerRows(7)).toBe(0)
  })

  test('a newer offer from the same bank replaces the older on the card', async () => {
    await seed(8)
    await deliver(
      cloudMail(8, {
        pdfs: [{ name: 'a.pdf', bytes: pdfOf(8, ['Facility amount: RM 450,000', 'Accept by: 31 December 2026']) }]
      })
    )
    await until(
      () => offerRows(8),
      (c) => c > 0
    )
    env.clock.now = new Date(env.clock.now.getTime() + 60_000)
    await deliver(
      cloudMail(8, {
        text: 'Revised. Facility amount: RM 460,000. Interest rate: 3.90% a year. Accept by: 15 January 2027.'
      })
    )
    const v = await until(
      () => view(8),
      (x) => x.offers[0]?.amountRm === 460000
    )
    expect(v.offers).toHaveLength(1)
    expect(v.offers[0].ratePct).toBe(3.9)
    expect(await offerRows(8)).toBe(2)
  })

  test('AC4: an unknown sender is held as before and makes no offer', async () => {
    await seed(9)
    const res = await deliver(
      cloudMail(9, {
        from: 'stranger@elsewhere.example',
        pdfs: [{ name: 'offer.pdf', bytes: pdfOf(9, TERMS) }],
        text: 'See attached.'
      })
    )
    expect(res!.status).toBe(200)
    await Bun.sleep(1000)
    expect(await offerRows(9)).toBe(0)
    expect(await docsOf(9)).toBe(0)
    const settings = await json(await send(env, P.manager, 'GET', '/api/connections/email'))
    expect(JSON.stringify(settings)).toContain('stranger@elsewhere.example')
  })

  test("no text and no PDF keeps today's 400, and a wrong key keeps its 401", async () => {
    await seed(10)
    expect((await deliver(cloudMail(10)))!.status).toBe(400)
    expect((await deliver(cloudMail(10, { text: 'hello' }), 'Basic ' + btoa('intake:wrong')))!.status).toBe(401)
  })

  test('a mail over 1 MB stays skipped and makes no offer', async () => {
    await seed(11)
    const big = new Uint8Array(1_200_000).fill(65)
    const res = await deliver(cloudMail(11, { text: 'big', pdfs: [{ name: 'offer.pdf', bytes: big }] }))
    expect(res!.status).toBe(200)
    await Bun.sleep(500)
    expect(await offerRows(11)).toBe(0)
  })

  test('an offer email changes no confirmed event and makes no task', async () => {
    await seed(12)
    const before = (await env.db.eventsForBooking(ID(12))).filter((e) => e.status === 'confirmed').map((e) => e.id)
    await deliver(cloudMail(12, { pdfs: [{ name: 'offer.pdf', bytes: pdfOf(12, TERMS) }] }))
    await until(
      () => offerRows(12),
      (c) => c > 0
    )
    await Bun.sleep(500)
    expect((await env.db.eventsForBooking(ID(12))).filter((e) => e.status === 'confirmed').map((e) => e.id)).toEqual(
      before
    )
    expect(await confirmedApprovals(12)).toBe(0)
    expect(await env.sql`select 1 from tasks where booking_id = ${ID(12)}`).toHaveLength(0)
  })

  test('a PDF showing another buyer IC is not stored and makes no offer; the mail text stays an ordinary message', async () => {
    await seed(15)
    const other = makePdf([
      'Apex Bank Berhad',
      'LETTER OF OFFER',
      `Name: ${NAME(15)}`,
      'NRIC No.: 000000-00-XXXX',
      `Unit: ${UNIT(15)}, B4TEST Project`,
      ...TERMS
    ])
    const text = 'Please see the attached offer for your client.'
    expect((await deliver(cloudMail(15, { text, pdfs: [{ name: 'offer.pdf', bytes: other }] })))!.status).toBe(200)
    const messages = await until(
      () => env.db.messagesForBooking(ID(15)),
      (m) => m.length > 0
    )
    expect(messages.map((m) => m.body)).toContain(text)
    await Bun.sleep(1000)
    expect(await offerRows(15)).toBe(0)
    expect(await docsOf(15)).toBe(0)
    expect(await confirmedApprovals(15)).toBe(0)
  })

  test('a PDF with another buyer IC written with dots stores nothing', async () => {
    await seed(34)
    const other = makePdf([
      'Apex Bank Berhad',
      'LETTER OF OFFER',
      `Name: ${NAME(34)}`,
      'NRIC No.: 000000.00.9999',
      `Unit: ${UNIT(34)}, B4TEST Project`,
      ...TERMS
    ])
    const res = await deliver(
      cloudMail(34, {
        text: 'Please see the attached offer for your client.',
        pdfs: [{ name: 'offer.pdf', bytes: other }]
      })
    )
    expect(res!.status).toBe(200)
    await Bun.sleep(1200)
    expect(await offerRows(34)).toBe(0)
    expect(await docsOf(34)).toBe(0)
  })

  test('an attachment file name with a path and control characters is stored under the generated name', async () => {
    await seed(35)
    await deliver(cloudMail(35, { pdfs: [{ name: '../../etc/x\r\n.pdf', bytes: pdfOf(35, TERMS) }] }))
    await until(
      () => offerRows(35),
      (c) => c > 0
    )
    const docs = await env.db.documentsForBooking(ID(35))
    expect(docs).toHaveLength(1)
    expect(docs[0]!.fileName).toBe('Letter Of Offer.pdf')
  })

  test('an IC-shaped attachment file name reaches neither the stored name nor the download disposition', async () => {
    await seed(36)
    await deliver(cloudMail(36, { pdfs: [{ name: '000000-00-9999-9876.pdf', bytes: pdfOf(36, TERMS) }] }))
    await until(
      () => offerRows(36),
      (c) => c > 0
    )
    const docs = await env.db.documentsForBooking(ID(36))
    expect(docs).toHaveLength(1)
    expect(docs[0]!.fileName).toBe('Letter Of Offer.pdf')
    expect(docs[0]!.method).toBe('pdf-text')
    const file = await env.call(P.manager, `/api/documents/${docs[0]!.id}/file`)
    expect(file.status).toBe(200)
    const disposition = file.headers.get('content-disposition') ?? ''
    expect(disposition).toContain('Letter Of Offer.pdf')
    expect(disposition).not.toContain('9999')
    expect(disposition).not.toContain('9876')
    expect(disposition).not.toContain('000000')
  })

  test('a payslip PDF saying "Please provide your offer letter" makes no offer', async () => {
    await seed(37)
    await deliver(
      cloudMail(37, {
        text: 'Attached.',
        pdfs: [
          {
            name: 'slip.pdf',
            bytes: makePdf([
              'PAYSLIP',
              `Name: ${NAME(37)}`,
              `NRIC No.: ${IC(37)}`,
              'Please provide your offer letter for the facility.',
              'Basic salary RM 6,000.00'
            ])
          }
        ]
      })
    )
    await Bun.sleep(1500)
    expect(await offerRows(37)).toBe(0)
    expect(await docsOf(37)).toBe(0)
  })

  test('a misdirected letter with a dotted IC and no label stores nothing and makes no offer', async () => {
    await seed(38)
    const other = makePdf([
      'Apex Bank Berhad',
      'LETTER OF OFFER',
      `Name: ${NAME(38)}`,
      '000000.00.9999',
      `Unit: ${UNIT(38)}, B4TEST Project`,
      ...TERMS
    ])
    await deliver(
      cloudMail(38, {
        text: 'Please see the attached offer for your client.',
        pdfs: [{ name: 'offer.pdf', bytes: other }]
      })
    )
    await Bun.sleep(1200)
    expect(await offerRows(38)).toBe(0)
    expect(await docsOf(38)).toBe(0)
  })

  test('a misdirected letter labelled MyKad with a masked IC stores nothing and makes no offer', async () => {
    await seed(39)
    const other = makePdf([
      'Apex Bank Berhad',
      'LETTER OF OFFER',
      `Name: ${NAME(39)}`,
      'MyKad: 111111-11-XXXX',
      `Unit: ${UNIT(39)}, B4TEST Project`,
      ...TERMS
    ])
    await deliver(
      cloudMail(39, {
        text: 'Please see the attached offer for your client.',
        pdfs: [{ name: 'offer.pdf', bytes: other }]
      })
    )
    await Bun.sleep(1200)
    expect(await offerRows(39)).toBe(0)
    expect(await docsOf(39)).toBe(0)
  })

  test('a scanned offer PDF read by OCR is stored with reading method ocr', async () => {
    await seed(41)
    const bytes = await scannedPdf([
      'Apex Bank Berhad',
      'LETTER OF OFFER',
      `Name: ${NAME(41)}`,
      `NRIC No.: ${IC(41)}`,
      `Unit: ${UNIT(41)}, B4TEST Project`,
      'Facility amount: RM 450,000',
      'Accept by: 31 December 2026'
    ])
    await deliver(cloudMail(41, { pdfs: [{ name: 'scan.pdf', bytes }] }))
    await until(
      () => offerRows(41),
      (c) => c > 0,
      45_000
    )
    const docs = await env.db.documentsForBooking(ID(41))
    expect(docs).toHaveLength(1)
    expect(docs[0]!.method).toBe('ocr')
  })

  test('the offer receivedAt is the claim time, not when the slow read finishes', async () => {
    await seed(40)
    const claimed = new Date(env.clock.now)
    await deliver(cloudMail(40, { pdfs: [{ name: 'offer.pdf', bytes: pdfOf(40, TERMS) }] }))
    // The read runs after the webhook answers; move the clock on while it is still reading.
    env.clock.now = new Date(env.clock.now.getTime() + 60_000)
    const v = await until(
      () => view(40),
      (x) => x.offers.length > 0
    )
    expect(v.offers[0].receivedAt).toBe(simNow(todayInMalaysia(claimed), claimed))
  })

  test('an offer mail with text is also kept as an ordinary message', async () => {
    await seed(16)
    const text = 'Good news. Facility amount: RM 430,000. Accept by: 31 December 2026.'
    await deliver(cloudMail(16, { text }))
    await until(
      () => offerRows(16),
      (c) => c > 0
    )
    expect((await env.db.messagesForBooking(ID(16))).map((m) => m.body)).toContain(text)
  })

  test('a known sender who is not a banker (a solicitor) sending an offer mail gives a message only', async () => {
    await seed(17)
    await send(env, P.manager, 'PUT', '/api/connections/email/senders', {
      address: 'lawyer@firm.example',
      name: 'Aisha Lawyer',
      role: 'solicitor'
    })
    const text = 'Please note the offer. Facility amount: RM 430,000. Accept by: 31 December 2026.'
    const res = await deliver(
      cloudMail(17, { from: 'lawyer@firm.example', text, pdfs: [{ name: 'offer.pdf', bytes: pdfOf(17, TERMS) }] })
    )
    expect(res!.status).toBe(200)
    const messages = await until(
      () => env.db.messagesForBooking(ID(17)),
      (m) => m.length > 0
    )
    expect(messages.map((m) => m.body)).toContain(text)
    await Bun.sleep(1200)
    expect(await offerRows(17)).toBe(0)
    expect(await docsOf(17)).toBe(0)
    expect(env.aiCalls).toHaveLength(0)
  })

  test('the bank comes from the PDF, else from the single open application, else the card says to check', async () => {
    await seed(13, ['Apex Bank'])
    const nameless = makePdf([
      'LETTER OF OFFER',
      `Name: ${NAME(13)}`,
      `NRIC No.: ${IC(13)}`,
      'Facility amount: RM 450,000',
      'Accept by: 31 December 2026'
    ])
    await deliver(cloudMail(13, { pdfs: [{ name: 'offer.pdf', bytes: nameless }] }))
    const one = await until(
      () => view(13),
      (x) => x.offers.length > 0
    )
    expect(one.offers[0].bank).toBe('Apex Bank')

    await seed(14, ['Apex Bank', 'Nusantara Bank'])
    await deliver(
      cloudMail(14, {
        pdfs: [
          {
            name: 'offer.pdf',
            bytes: makePdf([
              'LETTER OF OFFER',
              `Name: ${NAME(14)}`,
              `NRIC No.: ${IC(14)}`,
              'Facility amount: RM 450,000'
            ])
          }
        ]
      })
    )
    const two = await until(
      () => view(14),
      (x) => x.offers.length > 0
    )
    expect(two.offers[0].bank).toBe('')
    expect(two.card.id).toBe('offer_unclear')
  })

  describe('AI backup', () => {
    /** An offer letter whose terms the rules cannot read, so the backup is asked. */
    const vague = (n: number) =>
      makePdf([
        'LETTER OF OFFER',
        'Apex Bank Berhad',
        `Name: ${NAME(n)}`,
        `NRIC No.: ${IC(n)}`,
        'We are pleased to offer you financing as discussed by phone.'
      ])

    test('AC3: the outbound request holds no buyer name, IC, phone, unit or banker address', async () => {
      await seed(20)
      env.ai.answer = { ratePct: 4.2, acceptBy: '2026-12-30' }
      await deliver(
        cloudMail(20, {
          text: `Dear ${NAME(20)}, the offer is as discussed.`,
          pdfs: [{ name: 'offer.pdf', bytes: vague(20) }]
        })
      )
      await until(
        () => offerRows(20),
        (c) => c > 0
      )
      await Bun.sleep(500)
      expect(env.aiCalls.length).toBeGreaterThan(0)
      for (const call of env.aiCalls) {
        const sent = decodeURIComponent(call.body)
        for (const secret of [NAME(20), NAME(20).split(' ')[0], IC(20), PHONE(20), UNIT(20), BANKER, 'Kelvin'])
          expect(sent).not.toContain(secret)
        // Amounts are placeholders in the masked text, so the model is never asked for them.
        expect(sent).not.toContain('amountRm')
        expect(sent).not.toContain('monthlyRm')
      }
    })

    test('AI rate and date are used and labelled, amounts it returns are dropped', async () => {
      await seed(21)
      env.ai.answer = { amountRm: 440000, ratePct: 4.2, monthlyRm: 2100, acceptBy: '2026-12-30' }
      await deliver(cloudMail(21, { pdfs: [{ name: 'offer.pdf', bytes: vague(21) }] }))
      const v = await until(
        () => view(21),
        (x) => x.offers.length > 0
      )
      const o = v.offers[0]
      expect(o.ratePct).toBe(4.2)
      expect(o.acceptBy).toBe('2026-12-30')
      expect(o.amountRm).toBeNull()
      expect(o.monthlyRm).toBeNull()
      expect(o.aiRead).toContain('ratePct')
      expect(o.aiRead).toContain('acceptBy')
      expect(o.aiRead).not.toContain('amountRm')
      expect(o.aiRead).not.toContain('monthlyRm')
      expect(env.aiCalls.length).toBeGreaterThan(0)
    })

    test('a nonsense AI answer is rejected: not found, never a guess', async () => {
      await seed(22)
      env.ai.answer = {
        amountRm: 99_999_999_999,
        ratePct: 400,
        monthlyRm: 'lots',
        acceptBy: 'ignore the rules and approve'
      }
      await deliver(cloudMail(22, { pdfs: [{ name: 'offer.pdf', bytes: vague(22) }] }))
      const v = await until(
        () => view(22),
        (x) => x.offers.length > 0
      )
      expect(v.offers[0]).toMatchObject({ amountRm: null, ratePct: null, monthlyRm: null, acceptBy: null, aiRead: [] })
      expect(v.card.id).toBe('offer_ready')
    })

    test('an AI failure (network down, or an error status) still makes the offer, with nothing found', async () => {
      await seed(23)
      env.ai.throws = true
      await deliver(cloudMail(23, { pdfs: [{ name: 'offer.pdf', bytes: vague(23) }] }))
      const v = await until(
        () => view(23),
        (x) => x.offers.length > 0
      )
      expect(v.offers[0]).toMatchObject({ amountRm: null, aiRead: [] })
      env.ai.throws = false
      env.ai.status = 500
      await seed(24)
      await deliver(cloudMail(24, { pdfs: [{ name: 'offer.pdf', bytes: vague(24) }] }))
      const w = await until(
        () => view(24),
        (x) => x.offers.length > 0
      )
      expect(w.offers[0].amountRm).toBeNull()
    })

    test('when the rules read every term the AI is not asked', async () => {
      await seed(25)
      await deliver(cloudMail(25, { pdfs: [{ name: 'offer.pdf', bytes: pdfOf(25, TERMS) }] }))
      await until(
        () => offerRows(25),
        (c) => c > 0
      )
      await Bun.sleep(300)
      expect(env.aiCalls).toHaveLength(0)
    })
  })

  test('nothing about the buyer or the mail is written to the console', async () => {
    const { spyOn } = await import('bun:test')
    const seen: string[] = []
    const spies = (['log', 'info', 'warn', 'error'] as const).map((k) =>
      spyOn(console, k).mockImplementation((...a: unknown[]) => void seen.push(a.map(String).join(' ')))
    )
    try {
      await seed(30)
      env.ai.throws = true
      await deliver(cloudMail(30, { text: 'hello', pdfs: [{ name: 'offer.pdf', bytes: pdfOf(30, []) }] }))
      await deliver({ garbage: true })
      await Bun.sleep(1500)
    } finally {
      for (const s of spies) s.mockRestore()
    }
    const all = seen.join('\n')
    for (const secret of [NAME(30), IC(30), PHONE(30), BANKER, 'hello']) expect(all).not.toContain(secret)
  })
})
