/**
 * Shared harness for the Part B route tests: a real test database
 * (`TEST_DATABASE_URL`), the real app, synthetic bookings with IC numbers in the
 * made-up `000000-00-47NN` range, and session cookies per demo profile.
 */
import { SQL } from 'bun'
import { createApp, type App } from '../../app'
import { createDatabase, type Database } from '../../../db/index'
import { applySchema } from '../../../db/reset'
import type { Booking, CaseEvent, JevService, LoanApplication } from '@mortar/core'

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
export const PREFIX = 'B4TEST'

export const PROFILES = {
  nurul: 'sales-nurul-aina', // owns the test bookings
  farah: 'sales-farah-izzati', // another sales admin: must not see them
  loan: 'loan-tan-mei-ling',
  legal: 'legal-admin',
  manager: 'manager'
} as const

export const fakeJev = (): JevService => ({
  extract: async () => {
    throw new Error('jev not used')
  },
  nextAction: async () => {
    throw new Error('jev not used')
  },
  rankPlaybooks: async () => {
    throw new Error('jev not used')
  },
  signals: async ({ bookingId }) => ({
    bookingId,
    responsiveness: { score: 2, confidence: 0.8 },
    hesitation: { score: 0, confidence: 0.7 },
    meta: { source: 'cache', stale: false, latencyMs: 1 }
  })
})

export interface Env {
  sql: SQL
  db: Database
  clock: { now: Date }
  /** Requests made by the AI backup (URL + body), newest last. */
  aiCalls: { url: string; body: string }[]
  /** What the fake AI answers next: a JSON-able object, a status code, or a throw. */
  ai: { answer: unknown; status: number; throws: boolean }
  app: App
  call: (profile: string, path: string, init?: RequestInit) => Promise<Response>
  upload: (profile: string, name: string, bytes: Uint8Array, type: string) => Promise<Response>
  createdDocumentIds: string[]
  /** Runs once, just before the next attachDocumentEvent: simulates an update landing between deciding and recording. */
  hooks: { beforeAttach: (() => Promise<void>) | null }
}

export async function makeEnv(jev: JevService = fakeJev()): Promise<Env> {
  const sql = new SQL(TEST_DATABASE_URL!)
  await applySchema(sql)
  const clock = { now: new Date('2026-09-18T04:00:00Z') }
  const db = createDatabase(sql, () => clock.now)
  const aiCalls: Env['aiCalls'] = []
  const ai: Env['ai'] = { answer: { docType: null }, status: 200, throws: false }
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    aiCalls.push({ url: String(url), body: String(init?.body ?? '') })
    if (ai.throws) throw new Error('network down')
    return new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(ai.answer) }] } }] }),
      { status: ai.status, headers: { 'content-type': 'application/json' } }
    )
  }) as typeof fetch
  const hooks: Env['hooks'] = { beforeAttach: null }
  const racing = new Proxy(db, {
    get(target, prop) {
      if (prop === 'attachDocumentEvent') {
        return async (...args: unknown[]) => {
          const hook = hooks.beforeAttach
          hooks.beforeAttach = null
          if (hook) await hook()
          return (target as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>).attachDocumentEvent!(
            ...args
          )
        }
      }
      return Reflect.get(target, prop, target)
    }
  })
  const app = createApp({
    db: racing,
    jev,
    jevAvailable: false,
    now: () => clock.now,
    assistant: { apiKey: 'test-key', fetchImpl }
  } as Parameters<typeof createApp>[0])
  const cookies = new Map<string, string>()
  const call: Env['call'] = async (profile, path, init) => {
    let cookie = cookies.get(profile)
    if (!cookie) {
      const r = await app.fetch(
        new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId: profile }) })
      )
      cookie = r?.headers.get('set-cookie')?.split(';')[0] ?? ''
      cookies.set(profile, cookie)
    }
    const headers = new Headers(init?.headers)
    headers.set('cookie', cookie)
    const res = await app.fetch(new Request(`http://test${path}`, { ...init, headers }))
    if (!res) throw new Error(`no route for ${path}`)
    return res
  }
  const createdDocumentIds: string[] = []
  const upload: Env['upload'] = async (profile, name, bytes, type) => {
    const form = new FormData()
    form.append('file', new File([bytes], name, { type }))
    const res = await call(profile, '/api/documents', { method: 'POST', body: form })
    const clone = res.clone()
    const json = (await clone.json().catch(() => null)) as { document?: { id?: string } } | null
    if (json?.document?.id) createdDocumentIds.push(json.document.id)
    return res
  }
  const env: Env = { sql, db, clock, aiCalls, ai, app, call, upload, createdDocumentIds, hooks }
  await wipe(env) // a crashed earlier run must never fail this one
  return env
}

export interface SeedBooking {
  n: number
  ic?: string
  stage?: 'open' | 'cancelled' | 'spa_signed'
  banks?: string[]
  salesOwner?: string
  /** Extra buyer name (the document will print it). */
  name?: string
}

export const icOf = (n: number) => `000000-00-47${String(n).padStart(2, '0')}`
export const idOf = (n: number) => `${PREFIX}-${n}`
export const unitOf = (n: number) => `T-${String(n).padStart(2, '0')}-0${n % 10}`
export const nameOf = (n: number) => `Testbuyer Number${n} Syn`

/** Inserts a booking plus its `booked` event (and bank applications, cancellation) as the app would see them. */
export async function seedBooking(
  env: Env,
  s: SeedBooking
): Promise<{ booking: Booking; applications: LoanApplication[] }> {
  const booking: Booking = {
    id: idOf(s.n),
    project: `${PREFIX} Project`,
    unit: unitOf(s.n),
    priceRm: 550000,
    bookingDate: '2026-09-02',
    buyer: {
      name: s.name ?? nameOf(s.n),
      ic: s.ic ?? icOf(s.n),
      phone: `+60 00-000 47${String(s.n).padStart(2, '0')}`,
      age: 31,
      grossMonthlyIncomeRm: 9500,
      monthlyCommitmentsRm: 600,
      propertiesOwned: 0
    },
    salesOwner: s.salesOwner ?? 'Nurul Aina',
    loanOwner: 'Tan Mei Ling',
    legalFirm: 'Khor & Associates'
  }
  await env.sql`insert into bookings ${env.sql({
    id: booking.id,
    project: booking.project,
    unit: booking.unit,
    price_rm: booking.priceRm,
    booking_date: booking.bookingDate,
    buyer: booking.buyer,
    sales_owner: booking.salesOwner,
    loan_owner: booking.loanOwner,
    legal_firm: booking.legalFirm
  })}`
  const ev = (
    id: string,
    kind: CaseEvent['kind'],
    track: CaseEvent['track'],
    at: string,
    applicationId: string | null = null
  ): CaseEvent => ({
    id: `${PREFIX}-EV-${s.n}-${id}`,
    bookingId: booking.id,
    applicationId,
    track,
    kind,
    occurredAt: at,
    recordedAt: at,
    reportedBy: 'Nurul Aina',
    verifiedBy: 'Nurul Aina',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null
  })
  await env.db.insertEvent(ev('booked', 'booked', 'sales', '2026-09-02T10:00:00+08:00'))
  const applications: LoanApplication[] = []
  for (const [i, bank] of (s.banks ?? []).entries()) {
    const application = { id: `${PREFIX}-APP-${s.n}-${i + 1}`, bookingId: booking.id, bank, banker: 'Kelvin Teo' }
    applications.push(application)
    await env.db.insertApplication(
      application,
      ev(`sub${i}`, 'loan_submitted', 'loan', '2026-09-05T10:00:00+08:00', application.id)
    )
  }
  if (s.stage === 'spa_signed') await env.db.insertEvent(ev('spa', 'spa_signed', 'legal', '2026-09-12T10:00:00+08:00'))
  if (s.stage === 'cancelled') await env.db.insertEvent(ev('cancel', 'cancelled', 'sales', '2026-09-10T10:00:00+08:00'))
  return { booking, applications }
}

/**
 * Removes everything the Part B tests create, whatever an earlier crashed run left behind: test bookings
 * with their events, reviews, applications, removal traces and documents (linked to them, or unlinked
 * uploads by the demo profiles, which only these tests make in the test database).
 */
async function wipe(env: Env) {
  const like = `${PREFIX}-%`
  await env.sql`delete from event_reviews where event_id like ${like}`
  await env.sql`delete from event_reviews where event_id in (select id from events where booking_id like ${like})`
  await env.sql`delete from documents where booking_id like ${like}`.catch(() => {})
  await env.sql`delete from documents where uploaded_by_id in ${env.sql(Object.values(PROFILES))}`.catch(() => {})
  await env.sql`delete from events where booking_id like ${like}`
  await env.sql`delete from loan_applications where booking_id like ${like}`
  await env.sql`delete from booking_removals where booking_id like ${like}`.catch(() => {})
  await env.sql`delete from bookings where id like ${like}`
}

export async function cleanup(env: Env) {
  await wipe(env)
  await env.sql.end()
}

/** Wipes the test bookings and documents between tests (and at the start of every file's first test). */
export async function reset(env: Env) {
  env.createdDocumentIds.length = 0
  await wipe(env)
}

/** A typed text for a document of `kind` about buyer n (the made-up IC and unit are printed). */
export function textFor(
  kind: 'signed_spa' | 'letter_of_offer' | 'payslip' | 'loan_agreement_signed' | 'spa_appointment_letter',
  n: number,
  extra: { bank?: string; date?: string } = {}
): string[] {
  const id = [`Name: ${nameOf(n)}`, `NRIC No.: ${icOf(n)}`, `Unit: ${unitOf(n)}, ${PREFIX} Project`]
  switch (kind) {
    case 'signed_spa':
      return ['SALE AND PURCHASE AGREEMENT', 'Signed by the Purchaser and the Vendor', ...id]
    case 'letter_of_offer':
      return [`${extra.bank ?? 'Apex Bank'} Berhad`, 'LETTER OF OFFER', 'Date: 04 September 2026', ...id]
    case 'payslip':
      return ['PAYSLIP', 'Month: August 2026', 'Basic salary RM 6,000.00', ...id]
    case 'loan_agreement_signed':
      return ['LOAN AGREEMENT', 'Signed by the Borrower and the Bank', ...id]
    case 'spa_appointment_letter':
      return [
        'Messrs Khor & Associates',
        `We write to inform you the signing of the Sale and Purchase Agreement is fixed on ${extra.date ?? '25 September 2026'} at 10.00 am`,
        ...id
      ]
  }
}
