/**
 * Web-only tools that return typed UI blocks rendered inside a streamed Mortar
 * AI answer. Kept outside `TOOL_DECLARATIONS` so MCP, Slack,
 * `POST /api/assistant` and the WhatsApp agent are never offered them.
 */
import {
  ANALYSIS_NAMES,
  analyse,
  assumptionValue,
  bookingJourney,
  DEFAULT_ASSUMPTIONS,
  DOCUMENT_LABELS,
  EVENT_KIND_LABELS,
  EXTRACTED_EVENT_KIND,
  forecastInsights,
  journeySteps,
  MAX_PROJECTION_MONTHS,
  monthName,
  nextAction,
  NO_DATA,
  papersRequestDraft,
  PROJECTION_MEASURES,
  projectionFigure,
  projectPace,
  scopeSnapshot,
  usualPapers,
  weeklySignings,
  type Analysis,
  type JourneyStep,
  type Projection,
  type ReadTyped,
  type ReadyEmail,
  type Snapshot,
  type StaffProfile,
  type TellAction,
  type UsualPaper,
  type WeeklySigning
} from '@mortar/core'
import type { Database } from '../../db/index'
import { factsFor, tellContext } from '../assist/context'
import type { AssistantAbout } from './guardrails'
import { DIAGRAM_DECLARATION, type DiagramBlock } from './diagram'
import { DOCUMENT_DECLARATION, type DocumentBlock } from './document'
import { FIGURES_DECLARATION, type FiguresBlock } from './figures'
import { casesFor } from './tools'
import { runWhatIf, WHAT_IF_DECLARATION, type WhatIfBlock } from './what-if'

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

/** The past pace carried on, as worked out when it was asked. Never the forecast. */
export type ProjectionBlock = { kind: 'projection'; drawnAt: string } & Projection

export type ReadingBlock = { kind: 'reading'; bookingId: string; messageId: string; eventId: string; drawnAt: string }
export type BankEmailBlock = { kind: 'bank_email'; bookingId: string; drawnAt: string }
export type NextStepBlock = {
  kind: 'next_step'
  bookingId: string
  /** The dashboard's own action for this booking (`tellAction`), as it stood when asked. */
  why: string
  whyKind: TellAction['whyKind']
  channel: TellAction['channel']
  sentence: string
  say: string | null
  /** Days since the last update, and the days the stall rule allows. `null` when no such rule is running. */
  waited: { days: number; limit: number } | null
  steps: JourneyStep[]
  closed: 'cancelled' | 'lapsed' | null
  drawnAt: string
}

/** A question Today put to a booking's thread. `waiting` is only ever streamed, never saved. */
export type ThreadAskBlock = {
  kind: 'thread_ask'
  bookingId: string
  question: string
  answer: string
  status: 'waiting' | 'answered' | 'failed'
  drawnAt: string
}

export type AssistantBlock =
  | BuyerMessageBlock
  | BookingProgressBlock
  | ForecastChartBlock
  | AnalysisBlock
  | ProjectionBlock
  | WhatIfBlock
  | FiguresBlock
  | DiagramBlock
  | DocumentBlock
  | ReadingBlock
  | BankEmailBlock
  | NextStepBlock
  | ThreadAskBlock

export const isDrawingBlock = (block: AssistantBlock): boolean =>
  block.kind !== 'buyer_message' && block.kind !== 'document' && block.kind !== 'thread_ask'

/** More than this under one answer is a report, not a reply. */
export const MAX_DRAWINGS = 3

/** What makes two blocks the same drawing. The page's `blockKey` reads them alike. */
export const blockKey = (block: AssistantBlock): string => {
  if ('bookingId' in block) return `${block.kind}:${block.bookingId}`
  if (block.kind === 'analysis') return `${block.kind}:${block.name}`
  if (block.kind === 'projection' || block.kind === 'what_if')
    return `${block.kind}:${block.measure}:${block.months.length}`
  if (block.kind === 'figures' || block.kind === 'diagram' || block.kind === 'document')
    return `${block.kind}:${block.title}`
  return block.kind
}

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
      'loans_by_bank shows how many loans each bank has yet to decide, and its longest wait. ' +
      'Mortar fills it from its own records; pass only which analysis.',
    parameters: {
      type: 'object',
      properties: { analysis: { type: 'string', enum: [...ANALYSIS_NAMES] } },
      required: ['analysis']
    }
  },
  {
    name: 'show_projection',
    description:
      'Show the past pace carried on for the next months, beside the months it rests on, with a low to high range: ' +
      'SPA signings, new bookings or the value of new bookings. Use it for any question about coming months. ' +
      'It is not the forecast. Mortar works it out from its own records; pass only the measure and how many months.',
    parameters: {
      type: 'object',
      properties: {
        measure: { type: 'string', enum: [...PROJECTION_MEASURES] },
        months: { type: 'integer', minimum: 1, maximum: MAX_PROJECTION_MONTHS }
      },
      required: ['measure', 'months']
    }
  },
  WHAT_IF_DECLARATION,
  FIGURES_DECLARATION,
  DIAGRAM_DECLARATION,
  DOCUMENT_DECLARATION
] as const

const said = (label: string, value: string) => `${label.toLowerCase()} ${value === NO_DATA ? 'not known' : value}`

const WEB_BLOCK_NAMES: ReadonlySet<string> = new Set(WEB_BLOCK_DECLARATIONS.map((d) => d.name))

export const isWebBlockTool = (name: string): boolean => WEB_BLOCK_NAMES.has(name)

export interface WebBlockResult {
  block: AssistantBlock | null
  text: string
  bookingIds?: string[]
  redraw?: (read: ReadTyped) => AnalysisBlock
}

/** Why no further drawing fits this answer, or null while one does. */
export function drawingsFull(existing: readonly AssistantBlock[], maxDrawings: number): string | null {
  if (existing.filter(isDrawingBlock).length < maxDrawings) return null
  return maxDrawings === 1
    ? 'Only one drawing can be shown in an answer. No second drawing was shown.'
    : `An answer shows at most ${maxDrawings} drawings, and it has them. This one was not shown.`
}

/**
 * Builds one block from current scoped records and returns a short plain line
 * for the model without the block's message text or extra arguments.
 * `bookingIds` are the bookings behind an analysis, which the block does not name one by one, and `redraw` makes the
 * same analysis for a saved turn.
 */
export async function runWebBlockTool(
  name: string,
  args: { bookingId?: unknown; analysis?: unknown; measure?: unknown; months?: unknown; change?: unknown },
  profile: StaffProfile,
  db: Database,
  existing: readonly AssistantBlock[] = [],
  now: Date = new Date(),
  maxDrawings = MAX_DRAWINGS
): Promise<WebBlockResult> {
  if (!isWebBlockTool(name)) {
    return { block: null, text: `There is no block tool called ${name}.` }
  }
  const full = name === 'show_buyer_message' ? null : drawingsFull(existing, maxDrawings)
  if (full) return { block: null, text: full }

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

  if (name === 'show_what_if') return runWhatIf(args, scoped, drawnAt)

  if (name === 'show_projection') {
    const measure = PROJECTION_MEASURES.find((known) => known === args.measure)
    if (!measure) return { block: null, text: 'There is no such measure. Nothing was shown.' }
    const { months } = args
    if (typeof months !== 'number' || !Number.isInteger(months) || months < 1 || months > MAX_PROJECTION_MONTHS) {
      return {
        block: null,
        text: `months is a whole number from 1 to ${MAX_PROJECTION_MONTHS}. Nothing was shown. For longer, show ${MAX_PROJECTION_MONTHS} and say so.`
      }
    }
    const worked = projectPace(scoped, measure, months)
    const { projection, bookingIds } = worked
    if (!projection) return { block: null, bookingIds, text: `${worked.reason} Nothing was shown.` }
    const say = (value: number) => projectionFigure(measure, value)
    const { past, total } = projection
    return {
      block: { kind: 'projection', ...projection, drawnAt },
      bookingIds,
      // A line a month, so a figure the model takes further is read with its own month.
      text: [
        `Shown under your words, with this takeaway: ${projection.takeaway}`,
        ...past.map((m) => `${monthName(m.month)}${m.soFar ? ' so far' : ''}: ${say(m.value)} recorded`),
        ...projection.months.map(
          (m) => `${monthName(m.month)}: about ${say(m.expected)} projected, low ${say(m.low)}, high ${say(m.high)}`
        ),
        `all ${months} months: about ${say(total.expected)}, low ${say(total.low)}, high ${say(total.high)}`,
        projection.basis,
        'Say in one to three sentences what it means and what it assumes. Call it a projection of the past pace, never the forecast. ' +
          'The person reads the months there, so do not list them.'
      ].join('\n')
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

export interface AboutBlockResult {
  block: ReadingBlock | BankEmailBlock | NextStepBlock
  /** Plain facts sent to the model (masked by the caller). Never holds a message body, email text or event note. */
  text: string
  /** One plain sentence from the records used when the model fails or none is configured. */
  fallback: string
}

/**
 * Resolves a first-view row (`about`) against the session profile's scoped records.
 * Returns `null` when the booking, reading or ready bank email does not exist or is out of reach,
 * so callers return one identical 404 for both cases.
 */
export async function runAboutBlock(
  about: AssistantAbout,
  profile: StaffProfile,
  db: Database,
  now: Date = new Date(),
  readyEmails?: (snapshot: Snapshot, profile: StaffProfile) => Promise<ReadyEmail[]>
): Promise<AboutBlockResult | null> {
  const scoped = scopeSnapshot(await db.snapshot(), profile)
  const booking = scoped.bookings.find((b) => b.id === about.bookingId)
  if (!booking) return null
  const drawnAt = now.toISOString()

  if (about.kind === 'reading') {
    const event = scoped.events.find((e) => e.id === about.eventId && e.bookingId === booking.id)
    if (!event || !event.messageId) return null
    const extraction = scoped.extractions.find((x) => x.messageId === event.messageId)
    if (!extraction) return null
    const expectedKind = EXTRACTED_EVENT_KIND[extraction.event.value]
    const expectedDoc = extraction.document.value === 'none' ? null : extraction.document.value
    if (!expectedKind || event.kind !== expectedKind || event.document !== expectedDoc) return null
    const message = scoped.messages.find((m) => m.id === event.messageId && m.bookingId === booking.id)
    const waiting = event.status === 'provisional' || event.status === 'disputed'
    const docPart = event.document ? ` (${DOCUMENT_LABELS[event.document].toLowerCase()})` : ''
    const app = event.applicationId ? scoped.applications.find((a) => a.id === event.applicationId) : undefined
    const bankPart = app ? ` for ${app.bank}` : ''
    const fromPart = message
      ? ` from ${message.senderName ? message.senderName : 'a sender'} via ${message.channel}`
      : ''
    const stateText = waiting
      ? event.status === 'provisional'
        ? 'waiting for a person to confirm or dismiss'
        : 'disputed and waiting for review'
      : `already decided (${event.status})`
    return {
      block: { kind: 'reading', bookingId: booking.id, messageId: event.messageId, eventId: event.id, drawnAt },
      text:
        `A reading card is shown under your words for ${booking.id}: ${stateText}, ` +
        `about ${EVENT_KIND_LABELS[event.kind].toLowerCase()}${docPart}${bankPart}${fromPart}. ` +
        'Write one short sentence to go above it. Do not invent or quote any message text.',
      fallback: waiting
        ? 'Here is the reading waiting for your check.'
        : 'Here is the reading that was already decided.'
    }
  }

  if (about.kind === 'bank_email') {
    const ready = readyEmails ? await readyEmails(scoped, profile) : []
    const row = ready.find((r) => r.bookingId === booking.id)
    if (!row) return null
    const bankPart = row.bank ? `first bank ${row.bank}, ` : ''
    const banksWord = row.banks === 1 ? 'bank' : 'banks'
    const missingPart =
      row.notAttached.length > 0
        ? `, ${row.notAttached.length} ${row.notAttached.length === 1 ? 'paper' : 'papers'} without a file`
        : ''
    return {
      block: { kind: 'bank_email', bookingId: booking.id, drawnAt },
      text:
        `A bank email card is shown under your words for ${booking.id}: ${bankPart}${row.banks} ${banksWord} ready${missingPart}. ` +
        'Write one short sentence to go above it. Do not write or quote the email.',
      fallback: 'Here is the bank email ready to check and send.'
    }
  }

  const summary = casesFor(scoped).find((c) => c.bookingId === booking.id)
  if (!summary) return null
  const today = scoped.meta.referenceDate
  const tell = await tellContext({ caseData: async () => scoped, flow: db.flow }, profile, today)
  const action = nextAction(summary, booking, today, factsFor(tell, booking.id, today))
  const caseEvents = scoped.events.filter((e) => e.bookingId === booking.id)
  const journey = bookingJourney({
    booking,
    summary,
    events: caseEvents,
    applications: scoped.applications,
    referenceDate: today
  })
  const staleLimit = assumptionValue(DEFAULT_ASSUMPTIONS, 'staleEvidenceDays')
  const waited =
    journey.resolution === 'open' && staleLimit > 0 ? { days: summary.daysSinceEvidence, limit: staleLimit } : null
  return {
    block: {
      kind: 'next_step',
      bookingId: booking.id,
      why: action.why,
      whyKind: action.whyKind,
      channel: action.channel,
      sentence: action.sentence,
      say: action.say,
      waited,
      steps: journeySteps(journey),
      closed: journey.closure?.kind ?? null,
      drawnAt
    },
    text:
      `The next step card is shown under your words for ${booking.id}: ${action.why.toLowerCase()}, ${action.sentence}` +
      `${waited ? ` Last update ${waited.days} days ago (stall rule ${waited.limit} days).` : ''} ` +
      'Write one short sentence to go above it. The card already shows the reason, action and steps, so repeat none of them.',
    fallback: action.sentence
  }
}
