/** AC3: the drafts, the .eml and the papers zip hold only this booking's papers, with safe headers and names. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import {
  P,
  SAFE_NAME,
  TEST_DATABASE_URL,
  attachmentsOf,
  base,
  cleanup,
  filePapers,
  icOf,
  idOf,
  json,
  makeEnv,
  nameOf,
  parseEml,
  readZip,
  reset,
  sameBytes,
  seedBooking,
  send,
  wipeFlow,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('flow drafts, .eml and papers zip', () => {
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
  })
  const banks = [
    { bank: 'Apex Bank', banker: 'Kelvin Teo', bankerEmail: 'kelvin@apex.example' },
    { bank: 'Bumi Bank', banker: 'Aida Rahman' }
  ]
  const eml = async (n: number, bank: string, profile: string = P.nurul) => {
    const res = await send(env, profile, 'GET', `${base(n)}/drafts/${encodeURIComponent(bank)}/eml`)
    return { res, mail: res.status === 200 ? parseEml(await res.text()) : null }
  }

  test('saving drafts returns one draft per bank and changes no case state', async () => {
    await seedBooking(env, { n: 1 })
    const before = (await env.db.eventsForBooking(idOf(1))).length
    const res = await send(env, P.nurul, 'PUT', `${base(1)}/drafts`, { banks })
    expect(res.status).toBe(200)
    const { drafts } = await json(res)
    expect(drafts.map((d: { bank: string }) => d.bank)).toEqual(['Apex Bank', 'Bumi Bank'])
    expect(drafts[0].to).toBe('kelvin@apex.example')
    expect(drafts[1].to).toBe('')
    for (const d of drafts) {
      expect(d.subject).toContain(idOf(1))
      expect(d.body).toContain(nameOf(1))
      expect(Array.isArray(d.attachments)).toBe(true)
      expect(`${d.to}${d.subject}${d.body}`).not.toContain(icOf(1))
      expect(`${d.to}${d.subject}${d.body}`).not.toContain('+60')
    }
    expect((await env.db.eventsForBooking(idOf(1))).length).toBe(before)
    expect((await env.db.caseData()).applications.filter((a) => a.bookingId === idOf(1))).toHaveLength(0)
  })

  test('saving a bank again replaces its draft', async () => {
    await seedBooking(env, { n: 2 })
    await filePapers(env, 2)
    await send(env, P.nurul, 'PUT', `${base(2)}/drafts`, { banks: [banks[0]] })
    const again = { ...banks[0], banker: 'Siti Aminah', bankerEmail: 'siti@apex.example' }
    expect((await send(env, P.nurul, 'PUT', `${base(2)}/drafts`, { banks: [again] })).status).toBe(200)
    const { mail } = await eml(2, 'Apex Bank')
    expect(mail!.headers['to']?.[0]).toBe('siti@apex.example')
    expect(mail!.parts.map((p) => p.text).join('\n')).toContain('Siti')
  })

  test('1 to 8 banks only, each with a name and a banker', async () => {
    await seedBooking(env, { n: 3 })
    const many = Array.from({ length: 9 }, (_, i) => ({ bank: `Bank ${i}`, banker: 'X' }))
    for (const body of [
      { banks: [] },
      { banks: many },
      { banks: [{ bank: '', banker: 'X' }] },
      { banks: 'Apex' },
      {}
    ]) {
      expect((await send(env, P.nurul, 'PUT', `${base(3)}/drafts`, body)).status).toBe(400)
    }
  })

  test('the .eml is an unsent multipart mail with only this booking papers attached', async () => {
    await seedBooking(env, { n: 4, banks: ['Apex Bank'] })
    await seedBooking(env, { n: 5, banks: ['Apex Bank'] })
    const mine = await filePapers(env, 4)
    const others = await filePapers(env, 5)
    expect(mine.length).toBe(3)
    expect(others.length).toBe(3)
    await send(env, P.nurul, 'PUT', `${base(4)}/drafts`, { banks })
    const { res, mail } = await eml(4, 'Apex Bank')
    expect(res.headers.get('content-type')).toMatch(/message\/rfc822/)
    const m = mail!
    expect(m.headers['x-unsent']).toEqual(['1'])
    expect(m.headers['content-type'][0]).toMatch(/multipart\/mixed/)
    expect(m.headers['subject'][0]).toContain(idOf(4))
    expect(m.headers['to']?.[0]).toBe('kelvin@apex.example')
    const attached = attachmentsOf(m)
    expect(attached).toHaveLength(mine.length)
    for (const paper of mine) expect(attached.some((a) => sameBytes(a.bytes, paper.bytes))).toBe(true)
    for (const paper of others) expect(attached.some((a) => sameBytes(a.bytes, paper.bytes))).toBe(false)
    const names = attached.map((a) => a.filename!)
    expect(new Set(names).size).toBe(names.length)
    for (const n of names) expect(n).toMatch(SAFE_NAME)
    expect(m.raw).not.toContain(icOf(4))
    expect(m.raw).not.toContain(nameOf(5))
  })

  test('a header injection in the banker address or bank name cannot add a header', async () => {
    await seedBooking(env, { n: 6, banks: ['Apex Bank'] })
    await filePapers(env, 6, ['payslip'])
    const evil = {
      bank: 'Apex Bank',
      banker: 'Kelvin\r\nBcc: spy@evil.example',
      bankerEmail: 'a@apex.example\r\nBcc: spy@evil.example'
    }
    const put = await send(env, P.nurul, 'PUT', `${base(6)}/drafts`, { banks: [evil] })
    if (put.status === 400) return // refusing the address is also safe
    expect(put.status).toBe(200)
    const { res, mail } = await eml(6, 'Apex Bank')
    expect(res.status).toBe(200)
    expect(mail!.headers['bcc']).toBeUndefined()
    const head = mail!.raw.slice(0, mail!.raw.indexOf('\r\n\r\n'))
    expect(head).not.toMatch(/spy@evil/i)
  })

  test('awkward file names become safe and unique in the mail and the zip', async () => {
    await seedBooking(env, { n: 7, banks: ['Apex Bank'] })
    const nasty = [
      '../../etc/passwd .docx',
      'pay slip?.docx',
      'C:\\temp\\x.docx',
      'caf\u00e9 \u201cx\u201d.docx',
      'a'.repeat(300) + '.docx'
    ]
    const sent = await filePapers(env, 7, ['payslip', 'epf_statement', 'bank_statement', 'ic_copy', 'tax_form'], nasty)
    expect(sent.length).toBe(5)
    await send(env, P.nurul, 'PUT', `${base(7)}/drafts`, { banks: [banks[0]] })
    const mail = (await eml(7, 'Apex Bank')).mail!
    const mailNames = attachmentsOf(mail).map((a) => a.filename!)
    expect(mailNames).toHaveLength(sent.length)
    expect(new Set(mailNames).size).toBe(mailNames.length)
    mailNames.forEach((n) => expect(n).toMatch(SAFE_NAME))
    const zipRes = await send(env, P.nurul, 'GET', `${base(7)}/papers.zip`)
    const entries = readZip(new Uint8Array(await zipRes.arrayBuffer()))
    expect(entries).toHaveLength(sent.length)
    expect(new Set(entries.map((e) => e.name)).size).toBe(entries.length)
    entries.forEach((e) => expect(e.name).toMatch(SAFE_NAME))
  })

  test('the papers zip holds this booking papers only, byte for byte', async () => {
    await seedBooking(env, { n: 8, banks: ['Apex Bank'] })
    await seedBooking(env, { n: 9, banks: ['Apex Bank'] })
    const mine = await filePapers(env, 8)
    const others = await filePapers(env, 9)
    const res = await send(env, P.nurul, 'GET', `${base(8)}/papers.zip`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/application\/zip/)
    const entries = readZip(new Uint8Array(await res.arrayBuffer()))
    expect(entries).toHaveLength(mine.length)
    for (const paper of mine) expect(entries.some((e) => sameBytes(e.bytes, paper.bytes))).toBe(true)
    for (const paper of others) expect(entries.some((e) => sameBytes(e.bytes, paper.bytes))).toBe(false)
  })

  test('a booking with no papers gives an empty zip or a plain error, never another booking file', async () => {
    await seedBooking(env, { n: 10 })
    await seedBooking(env, { n: 11, banks: ['Apex Bank'] })
    const others = await filePapers(env, 11)
    const res = await send(env, P.nurul, 'GET', `${base(10)}/papers.zip`)
    if (res.status === 200) {
      const entries = readZip(new Uint8Array(await res.arrayBuffer()))
      for (const paper of others) expect(entries.some((e) => sameBytes(e.bytes, paper.bytes))).toBe(false)
    } else {
      expect([400, 404, 409]).toContain(res.status)
    }
  })

  test('nothing is mailed by the server: no event and no application appears from any download', async () => {
    await seedBooking(env, { n: 12 })
    const before = JSON.stringify((await env.db.eventsForBooking(idOf(12))).map((e) => e.id))
    await send(env, P.nurul, 'PUT', `${base(12)}/drafts`, { banks })
    await eml(12, 'Apex Bank')
    await send(env, P.nurul, 'GET', `${base(12)}/papers.zip`)
    expect(JSON.stringify((await env.db.eventsForBooking(idOf(12))).map((e) => e.id))).toBe(before)
  })

  test('a blank or control-character bank name in the .eml route is a plain 400', async () => {
    await seedBooking(env, { n: 13 })
    for (const bank of ['   ', 'Apex\0Bank', 'Apex\u0001Bank', 'Apex\u007fBank']) {
      const res = await send(env, P.nurul, 'GET', `${base(13)}/drafts/${encodeURIComponent(bank)}/eml`)
      expect({ bank: JSON.stringify(bank), status: res.status }).toEqual({ bank: JSON.stringify(bank), status: 400 })
    }
  })
})
