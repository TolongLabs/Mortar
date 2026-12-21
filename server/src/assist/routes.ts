/**
 * `/api/bookings/:id/update-assist`: reads a staff note and proposes a clearer rewrite and a follow-up. Same access as the
 * other booking routes (a booking this person cannot open is a 404). It only reads: no note, task or event is written;
 * the page's Keep does that through the existing routes.
 */
import type { Booking, CaseSummary, IsoDate, StaffProfile } from '@mortar/core'
import type { Database } from '../../db/index'
import type { AiSettings } from '../assistant/model'
import { clientIp, RateLimiter } from '../assistant/guardrails'
import { body, error, json } from '../util'
import { buyerDigits } from './phone'
import { espaKnownValues } from '../flow/espaKnown'
import { say, updateAssist } from './assist'
import { factsFor, tellContext } from './context'

type Handler = (ctx: { req: Request; params: Record<string, string>; profile: StaffProfile }) => Promise<Response>

export interface AssistDeps {
  db: Database
  assistant: AiSettings | undefined
  /** The shared Mortar AI limiter; a fresh one when the caller does not pass one. */
  limiter?: RateLimiter
  today(): IsoDate
  canAccess(booking: Booking, profile: StaffProfile): Promise<boolean>
  summaryFor(bookingId: string): Promise<CaseSummary | null>
}

const MAX_NOTE = 1000

export function assistRoutes(deps: AssistDeps): [string, string, Handler][] {
  const limiter = deps.limiter ?? new RateLimiter()
  const espaKnown = async (bookingId: string) =>
    espaKnownValues((await deps.db.flow?.listEspaDetails([bookingId])) ?? [])
  return [
    [
      'GET',
      '/api/bookings/:id/call',
      async ({ req, params, profile }) => {
        const booking = await deps.db.getBooking(params.id)
        const wantsPage = (req.headers.get('accept') ?? '').includes('text/html')
        // Opened in a new tab, so a refusal reads as a short page; elsewhere it is the usual JSON error.
        // The page holds fixed words only (never the id from the address) and is escaped all the same.
        const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
        const refuse = (status: number, message: string, page = message) =>
          wantsPage
            ? new Response(
                `<!doctype html><html lang="en"><meta charset="utf-8"><title>Call Link</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem"><p>${escape(page)}</p></body></html>`,
                { status, headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'private, no-store' } }
              )
            : error(status, message)
        if (!booking || !(await deps.canAccess(booking, profile)))
          return refuse(404, `booking ${params.id} not found`, 'This booking could not be found.')
        // The raw phone stays in this handler; it is never logged or put in an error.
        const digits = buyerDigits(booking.buyer.phone)
        if (!digits) return refuse(400, 'the buyer phone number cannot be used for a call')
        return new Response(null, {
          status: 302,
          headers: {
            location: `tel:+${digits}`,
            'cache-control': 'private, no-store',
            'referrer-policy': 'no-referrer'
          }
        })
      }
    ],
    ['GET', '/api/tell-context', async ({ profile }) => json(await tellContext(deps.db, profile, deps.today()))],
    [
      'POST',
      '/api/bookings/:id/update-assist',
      async ({ req, params, profile }) => {
        const booking = await deps.db.getBooking(params.id)
        if (!booking || !(await deps.canAccess(booking, profile))) return error(404, `booking ${params.id} not found`)
        const b = await body(req)
        const note = b && typeof b.note === 'string' ? b.note.trim() : ''
        if (!note || note.includes('\0')) return error(400, 'Write the note first.')
        if (note.length > MAX_NOTE) return error(400, `A note can be up to ${MAX_NOTE} characters.`)
        const summary = await deps.summaryFor(booking.id)
        if (!summary) return error(404, `booking ${params.id} not found`)
        // Over the limit the model is skipped and the rules answer, exactly as with no model configured.
        const limited = limiter.check(clientIp(req))
        return json(
          await updateAssist({
            note,
            booking,
            summary,
            today: deps.today(),
            assistant: limited ? undefined : deps.assistant,
            extraKnown: await espaKnown(booking.id)
          })
        )
      }
    ],
    [
      'POST',
      '/api/bookings/:id/say',
      async ({ req, params, profile }) => {
        const booking = await deps.db.getBooking(params.id)
        if (!booking || !(await deps.canAccess(booking, profile))) return error(404, `booking ${params.id} not found`)
        const summary = await deps.summaryFor(booking.id)
        if (!summary) return error(404, `booking ${params.id} not found`)
        // What the summary does not hold: this booking's earliest open offer and the bankers.
        const facts = factsFor(await tellContext(deps.db, profile, deps.today()), booking.id, deps.today())
        // Over the limit the model is skipped and the rules answer, exactly as with no model configured.
        const limited = limiter.check(clientIp(req))
        return json(
          await say({
            booking,
            summary,
            today: deps.today(),
            facts,
            assistant: limited ? undefined : deps.assistant,
            extraKnown: await espaKnown(booking.id)
          })
        )
      }
    ]
  ]
}
