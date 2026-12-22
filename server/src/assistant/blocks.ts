/**
 * Web-only tools that return typed UI blocks rendered inside a streamed Mortar
 * AI answer. Kept outside `TOOL_DECLARATIONS` so MCP, Slack,
 * `POST /api/assistant` and the WhatsApp agent are never offered them.
 */
import {
  forecastInsights,
  papersRequestDraft,
  progressFromKinds,
  scopeSnapshot,
  STAGE_PROGRESS,
  STAGE_SEGMENTS,
  usualPapers,
  weeklySignings,
  type EventKind,
  type StaffProfile,
  type Stage,
  type UsualPaper,
  type WeeklySigning
} from '@mortar/core'
import type { Database } from '../../db/index'
import { casesFor } from './tools'

export type BuyerMessageBlock = {
  kind: 'buyer_message'
  bookingId: string
  en: string
  ms: string
}

export type BookingProgressBlock = {
  kind: 'booking_progress'
  bookingId: string
  stage: Stage
  confirmedKinds: EventKind[]
  stalled: boolean
  papers: UsualPaper[]
  drawnAt: string
}

export type ForecastChartBlock =
  | {
      kind: 'forecast_chart'
      supported: true
      expectedSignings: number
      rangeLow: number
      rangeHigh: number
      weekly: WeeklySigning[]
      drawnAt: string
    }
  | {
      kind: 'forecast_chart'
      supported: false
      drawnAt: string
    }

export type AssistantBlock = BuyerMessageBlock | BookingProgressBlock | ForecastChartBlock

export const isDrawingBlock = (block: AssistantBlock): boolean =>
  block.kind === 'booking_progress' || block.kind === 'forecast_chart'

export const blockKey = (block: AssistantBlock): string =>
  block.kind === 'forecast_chart' ? block.kind : `${block.kind}:${block.bookingId}`

export const WEB_BLOCK_DECLARATIONS = [
  {
    name: 'show_buyer_message',
    description:
      'Show a ready-to-copy message asking the buyer for the papers this booking still needs. ' +
      'Mortar builds the message itself; never write or repeat the message text.',
    parameters: {
      type: 'object',
      properties: { bookingId: { type: 'string', description: 'The booking id, e.g. BK-0042' } },
      required: ['bookingId']
    }
  },
  {
    name: 'show_booking_progress',
    description:
      'Show where a booking stands as a step line with its usual papers. Mortar fills it from its own records; ' +
      'pass only the booking id.',
    parameters: {
      type: 'object',
      properties: { bookingId: { type: 'string', description: 'The booking id, e.g. BK-0042' } },
      required: ['bookingId']
    }
  },
  {
    name: 'show_forecast_chart',
    description:
      'Show the day-30 SPA signing forecast figures and weekly deadline bars. Mortar fills it from its own records; ' +
      'pass no arguments.',
    parameters: { type: 'object', properties: {} }
  }
] as const

const WEB_BLOCK_NAMES: ReadonlySet<string> = new Set(WEB_BLOCK_DECLARATIONS.map((d) => d.name))

export const isWebBlockTool = (name: string): boolean => WEB_BLOCK_NAMES.has(name)

/**
 * Builds one block from current scoped records and returns a short plain line
 * for the model without the block's message text or extra arguments.
 */
export async function runWebBlockTool(
  name: string,
  args: { bookingId?: unknown },
  profile: StaffProfile,
  db: Database,
  existing: readonly AssistantBlock[] = [],
  now: Date = new Date()
): Promise<{ block: AssistantBlock | null; text: string }> {
  if (!isWebBlockTool(name)) {
    return { block: null, text: `There is no block tool called ${name}.` }
  }
  const hasDrawing = existing.some(isDrawingBlock)
  if ((name === 'show_booking_progress' || name === 'show_forecast_chart') && hasDrawing) {
    return { block: null, text: 'Only one drawing can be shown in an answer. No second drawing was shown.' }
  }

  const scoped = scopeSnapshot(await db.snapshot(), profile)
  const drawnAt = now.toISOString()

  if (name === 'show_forecast_chart') {
    const insights = forecastInsights(scoped, scoped.meta.referenceDate, { model: scoped.forecastModel })
    if (insights.forecast.support !== 'supported') {
      return {
        block: { kind: 'forecast_chart', supported: false, drawnAt },
        text: 'Shown the forecast note: the signing estimate needs more resolved booking history. No figure or chart is shown.'
      }
    }
    const expectedSignings = Math.round(insights.forecast.expectedSignings)
    const { rangeLow, rangeHigh, liveBookings } = insights.forecast
    return {
      block: {
        kind: 'forecast_chart',
        supported: true,
        expectedSignings,
        rangeLow,
        rangeHigh,
        weekly: weeklySignings(insights),
        drawnAt
      },
      text: `Shown the forecast chart: ${expectedSignings} expected SPA signings by day 30 (range ${rangeLow} to ${rangeHigh}) across ${liveBookings} eligible bookings.`
    }
  }

  const bookingId = typeof args.bookingId === 'string' ? args.bookingId.trim().toUpperCase() : ''
  const booking = bookingId ? scoped.bookings.find((b) => b.id === bookingId) : undefined
  const summary = booking ? casesFor(scoped).find((c) => c.bookingId === booking.id) : undefined
  if (!booking || !summary) {
    return {
      block: null,
      text:
        name === 'show_booking_progress'
          ? 'That booking is not available. No drawing was shown.'
          : 'That booking is not available. No message was shown.'
    }
  }

  const caseEvents = scoped.events.filter((e) => e.bookingId === booking.id)
  const papers = usualPapers(booking, summary, caseEvents)

  if (name === 'show_booking_progress') {
    if (existing.some((b) => b.kind === 'buyer_message' && b.bookingId === booking.id)) {
      return { block: null, text: `A buyer message is already shown for ${booking.id}. No drawing was shown.` }
    }
    const confirmedKinds = [...new Set(caseEvents.filter((e) => e.status === 'confirmed').map((e) => e.kind))]
    const stalled = summary.stallReasons.length > 0
    const progress =
      confirmedKinds.length > 0 ? progressFromKinds(new Set(confirmedKinds)) : STAGE_PROGRESS[summary.stage]
    const stepName = progress > 0 ? STAGE_SEGMENTS[progress - 1]!.toLowerCase() : 'no step recorded'
    const closed = summary.stage === 'cancelled' || summary.stage === 'lapsed'
    const stepText = closed
      ? progress > 0
        ? `${summary.stage}, stopped at step ${progress} of 5 (${stepName})`
        : `${summary.stage}, no step recorded`
      : `step ${progress} of 5 (${stepName})`
    const have = papers.filter((p) => p.state !== 'needed').length
    const needed = papers.length - have
    const papersText =
      papers.length > 0
        ? `, ${have} of ${papers.length} usual papers on file${needed > 0 ? `, ${needed} needed` : ''}`
        : ''
    return {
      block: {
        kind: 'booking_progress',
        bookingId: booking.id,
        stage: summary.stage,
        confirmedKinds,
        stalled,
        papers,
        drawnAt
      },
      text: `Shown the progress for ${booking.id}: ${stepText}${papersText}.`
    }
  }

  if (existing.some((b) => b.kind === 'booking_progress' && b.bookingId === booking.id)) {
    return { block: null, text: `A progress drawing is already shown for ${booking.id}. No message was shown.` }
  }
  const needed = papers.filter((p) => p.state === 'needed').map((p) => p.document)
  const en = papersRequestDraft(booking, needed, 'en')
  const ms = papersRequestDraft(booking, needed, 'ms')
  if (!en || !ms) {
    return { block: null, text: 'No paper is missing for this booking. No message was shown.' }
  }
  return {
    block: { kind: 'buyer_message', bookingId: booking.id, en: en.text, ms: ms.text },
    text: `Shown a ready-to-copy message for ${booking.id} (${needed.length} paper${needed.length === 1 ? '' : 's'} missing). Do not write or repeat the message text.`
  }
}
