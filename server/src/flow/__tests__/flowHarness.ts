/**
 * Shared helpers for the flow route tests: the Part B harness (real test database, real app, made-up
 * bookings with ICs in the 000000-00-47NN range), plus flow calls, offers dropped as letter files, and
 * the readers for the `.eml` and the stored zip the routes return.
 */
import { inflateRawSync } from 'node:zlib'
import { expect } from 'bun:test'
import {
  PROFILES,
  idOf,
  makeEnv as baseMakeEnv,
  seedBooking,
  textFor,
  icOf,
  nameOf,
  unitOf,
  type Env
} from '../../documents/__tests__/harness'
import { MIME, makeDocx } from '../../documents/__tests__/files'

export {
  PROFILES as P,
  TEST_DATABASE_URL,
  cleanup,
  reset,
  idOf,
  icOf,
  nameOf,
  unitOf,
  seedBooking,
  textFor
} from '../../documents/__tests__/harness'
export { MIME, makeDocx } from '../../documents/__tests__/files'
export type { Env }

export const TERMS = [
  'Facility amount: RM 450,000',
  'Interest rate: 4.10% a year',
  'Estimated monthly payment: RM 2,100.35',
  'Accept by: 31 December 2026'
]
export const PAST_THE_DEADLINE = ['Facility amount: RM 450,000', 'Accept by: 31 December 2026']

export const base = (n: number) => `/api/bookings/${idOf(n)}/flow`

export async function makeEnv() {
  const env = await baseMakeEnv()
  await wipeFlow(env)
  return env
}

/** Tasks and flow rows of the test bookings (the shared harness does not clear them). */
export async function wipeFlow(env: Env) {
  await env.sql`delete from flow_records where booking_id like 'B4TEST-%'`
  await env.sql`delete from tasks where booking_id like 'B4TEST-%'`
}

let caller = 0
export async function send(env: Env, profile: string, method: string, path: string, body?: unknown) {
  // The test clock stands still; a second passes per change so "newest record wins" is never a tie.
  if (method !== 'GET') env.clock.now = new Date(env.clock.now.getTime() + 1000)
  // A new caller each time: the Mortar AI per-minute limit is not under test here.
  const from = { 'x-forwarded-for': `10.1.${Math.floor(++caller / 250) % 250}.${caller % 250}` }
  return env.call(profile, path, {
    method,
    headers: body === undefined ? from : { ...from, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
}
/** A parsed JSON body, read loosely by the tests. */
export type Loose = ReturnType<typeof JSON.parse>
export const json = async (res: Response) => (await res.json()) as Loose

export async function view(env: Env, profile: string, n: number) {
  const res = await send(env, profile, 'GET', base(n))
  return { status: res.status, body: await json(res) }
}
export async function cardId(env: Env, profile: string, n: number): Promise<string> {
  return (await view(env, profile, n)).body.card.id
}

/** Gives a loan or legal admin an open task on the booking, which is what lets them open it. */
export async function giveAccess(env: Env, n: number, who: 'loan' | 'legal') {
  const task =
    who === 'loan'
      ? { ownerRole: 'loan_admin' as const, ownerName: 'Tan Mei Ling' }
      : { ownerRole: 'legal' as const, ownerName: 'Arvind Raj' }
  await env.db.insertTask({
    id: `B4TEST-TASK-${n}-${who}`,
    bookingId: idOf(n),
    action: 'chase_banker',
    title: 'Check the case',
    ...task,
    dueOn: '2026-09-30',
    status: 'open',
    origin: 'staff',
    createdAt: '2026-09-18T12:00:00+08:00',
    completedAt: null
  })
}

/** Drops a letter of offer from `bank` for buyer n on the flow page's upload route; returns the parsed answer. */
export async function dropOffer(
  env: Env,
  n: number,
  bank: string,
  terms: string[] = TERMS,
  opts: { name?: string; file?: string } = {}
) {
  const lines = textFor('letter_of_offer', n, { bank })
  if (opts.name) lines[lines.findIndex((l) => l.startsWith('Name:'))] = `Name: ${opts.name}`
  const res = await env.upload(
    PROFILES.nurul,
    opts.file ?? `offer-${n}-${bank.replace(/\W/g, '')}.docx`,
    makeDocx([...lines, ...terms]),
    MIME.docx
  )
  return { status: res.status, ...(await json(res)) }
}

export async function offers(env: Env, n: number, profile: string = PROFILES.nurul): Promise<Loose[]> {
  return (await view(env, profile, n)).body.offers
}

/** Says yes to the offer of `bank` and returns the response. */
export async function sayYes(env: Env, n: number, offerId: string, profile: string = PROFILES.nurul) {
  return send(env, profile, 'POST', `${base(n)}/decision`, { offerId, choice: 'says_yes' })
}

/** Seeds buyer n with an application at each bank, one offer dropped per bank; returns the offers by bank. */
export async function bookingWithOffers(env: Env, n: number, banks: string[], terms: string[] = TERMS) {
  await seedBooking(env, { n, banks })
  const out: Record<string, Loose> = {}
  for (const bank of banks) {
    const up = await dropOffer(env, n, bank, terms)
    if (up.status >= 300) throw new Error(`offer upload failed: ${up.status}`)
  }
  for (const o of await offers(env, n)) out[o.bank] = o
  return out
}

export async function confirmed(env: Env, n: number, kind: string) {
  return (await env.db.eventsForBooking(idOf(n))).filter((e) => e.kind === kind && e.status === 'confirmed')
}
export async function tasksOf(env: Env, n: number) {
  return (await env.sql`select action, title, due_on::text as due_on, status, owner_name, owner_role from tasks where booking_id = ${idOf(n)} order by created_at`) as {
    action: string
    title: string
    due_on: string
    status: string
    owner_name: string
    owner_role: string
  }[]
}
export async function setCash(env: Env, n: number) {
  await env.sql`update bookings set financing = 'cash' where id = ${idOf(n)}`
}

// ----- readers for what the routes return -----

export interface MimePart {
  headers: Record<string, string>
  filename: string | null
  bytes: Uint8Array
  text: string
}
export interface ParsedEml {
  headers: Record<string, string[]>
  raw: string
  parts: MimePart[]
}
function parseHeaders(block: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of block.replace(/\r\n[ \t]+/g, ' ').split('\r\n')) {
    const at = line.indexOf(':')
    if (at > 0) out[line.slice(0, at).toLowerCase()] = line.slice(at + 1).trim()
  }
  return out
}
export function parseEml(raw: string): ParsedEml {
  const cut = raw.indexOf('\r\n\r\n')
  const headBlock = raw.slice(0, cut)
  const headers: Record<string, string[]> = {}
  for (const line of headBlock.replace(/\r\n[ \t]+/g, ' ').split('\r\n')) {
    const at = line.indexOf(':')
    if (at > 0) (headers[line.slice(0, at).toLowerCase()] ??= []).push(line.slice(at + 1).trim())
  }
  const body = raw.slice(cut + 4)
  const boundary = /boundary="?([^";\r\n]+)"?/i.exec(headers['content-type']?.[0] ?? '')?.[1]
  const parts: MimePart[] = []
  if (boundary) {
    for (const chunk of body.split(`--${boundary}`).slice(1)) {
      if (chunk.startsWith('--')) break
      const trimmed = chunk.replace(/^\r\n/, '')
      const at = trimmed.indexOf('\r\n\r\n')
      const h = parseHeaders(trimmed.slice(0, at))
      const data = trimmed.slice(at + 4).replace(/\r\n$/, '')
      const b64 = (h['content-transfer-encoding'] ?? '').toLowerCase() === 'base64'
      const bytes = b64
        ? Uint8Array.from(Buffer.from(data.replace(/\s+/g, ''), 'base64'))
        : new TextEncoder().encode(data)
      const name =
        /filename\*?="?([^";\r\n]+)"?/i.exec(h['content-disposition'] ?? '')?.[1] ??
        /name="?([^";\r\n]+)"?/i.exec(h['content-type'] ?? '')?.[1] ??
        null
      parts.push({
        headers: h,
        filename: /attachment/i.test(h['content-disposition'] ?? '') || name ? name : null,
        bytes,
        text: new TextDecoder().decode(bytes)
      })
    }
  }
  return { headers, raw, parts }
}
export const attachmentsOf = (m: ParsedEml) => m.parts.filter((p) => p.filename !== null)

export function readZip(bytes: Uint8Array): { name: string; bytes: Uint8Array }[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let i = bytes.length - 22; i >= 0; i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  if (eocd < 0) throw new Error('not a zip')
  const count = dv.getUint16(eocd + 10, true)
  let at = dv.getUint32(eocd + 16, true)
  const out: { name: string; bytes: Uint8Array }[] = []
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(at, true) !== 0x02014b50) throw new Error('bad central directory')
    const method = dv.getUint16(at + 10, true)
    const crc = dv.getUint32(at + 16, true)
    const size = dv.getUint32(at + 20, true)
    const nameLen = dv.getUint16(at + 28, true)
    const extraLen = dv.getUint16(at + 30, true)
    const commentLen = dv.getUint16(at + 32, true)
    const local = dv.getUint32(at + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen))
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true)
    const raw = bytes.subarray(start, start + size)
    const data = method === 8 ? new Uint8Array(inflateRawSync(raw)) : raw
    if (Bun.hash.crc32(data) >>> 0 !== crc) throw new Error(`bad crc for ${name}`)
    out.push({ name, bytes: data })
    at += 46 + nameLen + extraLen + commentLen
  }
  return out
}
export const sameBytes = (a: Uint8Array, b: Uint8Array) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0
export const SAFE_NAME = /^[A-Za-z0-9 ._-]+$/

const HEADER: Record<string, string> = {
  payslip: 'PAYSLIP',
  epf_statement: 'EPF STATEMENT',
  bank_statement: 'BANK STATEMENT',
  ic_copy: 'MYKAD IDENTITY CARD',
  employment_letter: 'EMPLOYMENT CONFIRMATION LETTER',
  tax_form: 'BORANG BE INCOME TAX'
}
export type PaperKind = keyof typeof HEADER

/** Uploads one paper per kind for buyer n (file names optional); returns the bytes that were filed to that booking. */
export async function filePapers(
  env: Env,
  n: number,
  kinds: PaperKind[] = ['payslip', 'epf_statement', 'bank_statement'],
  names: string[] = []
) {
  const filed: { name: string; bytes: Uint8Array }[] = []
  for (const [i, kind] of kinds.entries()) {
    const lines = [
      HEADER[kind],
      `Name: ${nameOf(n)}`,
      `NRIC No.: ${icOf(n)}`,
      `Unit: ${unitOf(n)}, B4TEST Project`,
      `Reference ${kind} ${n}`
    ]
    const bytes = makeDocx(lines)
    const name = names[i] ?? `${kind}-${n}.docx`
    const res = await env.upload(PROFILES.nurul, name, bytes, MIME.docx)
    const body = await json(res)
    if (body.result?.bookingId === idOf(n)) filed.push({ name, bytes })
  }
  return filed
}

// ----- eSPA details and the signing steps (made-up values only) -----

/** Every eSPA detail, made up. Words are invented so no real name, address or country is implied. */
export const DETAILS = {
  buyer: {
    address: '12 Lorong Syntest 99',
    postcode: '00123',
    city: 'Synville',
    state: 'Synstate',
    country: 'Synland',
    citizenship: 'Syncitizen',
    race: 'Synrace'
  },
  witness: {
    name: 'Testwitness Number Syn',
    ic: '000000-00-4901',
    mobile: '+60 00-000 4902',
    email: 'witness4903@example.com'
  }
}
export const saveDetails = (env: Env, n: number, body: unknown = DETAILS, profile: string = PROFILES.nurul) =>
  send(env, profile, 'POST', `${base(n)}/espa-details`, body)
/** Saves every detail, then Legal approves. Returns the review answer. */
export async function approveSpa(env: Env, n: number) {
  await saveDetails(env, n)
  return send(env, PROFILES.legal, 'POST', `${base(n)}/spa-review`, { decision: 'approve' })
}
export const keyIt = (env: Env, n: number, profile: string = PROFILES.nurul) =>
  send(env, profile, 'POST', `${base(n)}/keyed-into-hims`)
export const readyIt = (env: Env, n: number, profile: string = PROFILES.nurul) =>
  send(env, profile, 'POST', `${base(n)}/buyer-ready`)
export const tick = (env: Env, n: number, who: string, on?: string, profile: string = PROFILES.nurul) =>
  send(env, profile, 'POST', `${base(n)}/signers`, on ? { who, on } : { who })
export const untick = (env: Env, n: number, who: string, profile: string = PROFILES.nurul) =>
  send(env, profile, 'POST', `${base(n)}/signers/untick`, { who })
/** A loan booking whose buyer said yes, Legal has access, details saved and approved. */
export async function approvedBooking(env: Env, n: number) {
  const o = (await bookingWithOffers(env, n, ['Apex Bank']))['Apex Bank']
  expect((await sayYes(env, n, o.id)).status).toBe(200)
  await giveAccess(env, n, 'legal')
  return o
}
