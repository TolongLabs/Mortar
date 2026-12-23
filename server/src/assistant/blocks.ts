/**
 * Web-only tools that return typed UI blocks rendered inside a streamed Mortar
 * AI answer. Kept outside `TOOL_DECLARATIONS` so MCP, Slack,
 * `POST /api/assistant` and the WhatsApp agent are never offered them.
 */
import {
  ANALYSIS_NAMES,
  analyse,
  bookingJourney,
  forecastInsights,
  journeySteps,
  NO_DATA,
  papersRequestDraft,
  scopeSnapshot,
  usualPapers,
  weeklySignings,
  type Analysis,
  type JourneyStep,
  type ReadTyped,
  type StaffProfile,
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
  /** The five stages as the booking page's tracker shows them. */
  steps: JourneyStep[]
  closed: 'cancelled' | 'lapsed' | null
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

/** The takeaway, table, bars and basis as Mortar worked them out when it was asked. */
export type AnalysisBlock = { kind: 'analysis'; drawnAt: string } & Analysis

export type AssistantBlock = BuyerMessageBlock | BookingProgressBlock | ForecastChartBlock | AnalysisBlock

export const isDrawingBlock = (block: AssistantBlock): boolean => block.kind !== 'buyer_message'

export const blockKey = (block: AssistantBlock): string =>
  'bookingId' in block ? `${block.kind}:${block.bookingId}` : block.kind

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
  },
  {
    name: 'show_analysis',
    description:
      'Show an analysis as a takeaway, a table and bars. nearby_projects compares our project with the nearby ones on ' +
      'price, share sold and time to SPA. second_bank shows the rejected bookings not sent to a second bank yet and how ' +
      'the ones that were ended. nearby_bumiputera compares Bumiputera units sold, ours with the nearby projects. ' +
      'nearby_unit_types shows which unit type sells fastest at each nearby project and at ours. ' +
      'Mortar fills it from its own records; pass only which analysis.',
    parameters: {
      type: 'object',
      properties: { analysis: { type: 'string', enum: [...ANALYSIS_NAMES] } },
      required: ['analysis']
    }
  }
] as const

const said = (label: string, value: string) => `${label.toLowerCase()} ${value === NO_DATA ? 'not known' : value}`

const WEB_BLOCK_NAMES: ReadonlySet<string> = new Set(WEB_BLOCK_DECLARATIONS.map((d) => d.name))

export const isWebBlockTool = (name: string): boolean => WEB_BLOCK_NAMES.has(name)

/**
 * Builds one block from current scoped records and returns a short plain line
 * for the model without the block's message text or extra arguments.
 * `bookingIds` are the bookings behind an analysis, which the block does not name one by one, and `redraw` makes the
 * same analysis for a saved turn.
 */
export async function runWebBlockTool(
  name: string,
  args: { bookingId?: unknown; analysis?: unknown },
  profile: StaffProfile,
  db: Database,
  existing: readonly AssistantBlock[] = [],
  now: Date = new Date()
): Promise<{
  block: AssistantBlock | null
  text: string
  bookingIds?: string[]
  redraw?: (read: ReadTyped) => AnalysisBlock
}> {
  if (!isWebBlockTool(name)) {
    return { block: null, text: `There is no block tool called ${name}.` }
  }
  const hasDrawing = existing.some(isDrawingBlock)
  if (name !== 'show_buyer_message' && hasDrawing) {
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

  if (name === 'show_analysis') {
    const asked = ANALYSIS_NAMES.find((known) => known === args.analysis)
    if (!asked) return { block: null, text: 'There is no such analysis. Nothing was shown.' }
    const { analysis, bookingIds } = analyse(asked, scoped)
    const { columns, rows } = analysis.table
    // Labels in lower case, because the masker reads capitals as a person's name. A bar the table repeats is left out.
    const facts = [
      ...rows.map((row) => `${row.name}: ${row.values.map((v, i) => said(columns[i + 1]!, v)).join(', ')}`),
      ...analysis.bars.rows
        .filter((bar) => !rows.some((row) => row.name === bar.label))
        .map((bar) => said(`${analysis.bars.title}, ${bar.label}`, bar.display))
    ]
    return {
      block: { kind: 'analysis', ...analysis, drawnAt },
      redraw: (read) => ({ kind: 'analysis', ...analyse(asked, scoped, read).analysis, drawnAt }),
      bookingIds,
      text:
        `Shown under your words, with this takeaway: ${analysis.takeaway}\n${facts.join('\n')}\n${analysis.basis}\n` +
        'Write one short sentence to go above it. The person reads the takeaway and the figures there, so repeat none of them.'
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
    const journey = bookingJourney({
      booking,
      summary,
      events: caseEvents,
      applications: scoped.applications,
      referenceDate: scoped.meta.referenceDate
    })
    const steps = journeySteps(journey)
    const closed = journey.closure?.kind ?? null
    const done = steps.filter((s) => s.state === 'done').map((s) => s.label.toLowerCase())
    const current = steps.find((s) => s.state === 'current')
    const stepText = [
      closed ?? (current ? `now at ${current.label.toLowerCase()}` : journey.resolution),
      `done: ${done.join(', ') || 'none recorded'}`
    ].join('; ')
    const have = papers.filter((p) => p.state !== 'needed').length
    const needed = papers.length - have
    const papersText =
      papers.length > 0
        ? `; ${have} of ${papers.length} usual papers on file${needed > 0 ? `, ${needed} needed` : ''}`
        : ''
    return {
      block: {
        kind: 'booking_progress',
        bookingId: booking.id,
        steps,
        closed,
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
