/**
 * Answers the few server calls the tour's pages make, from the practice copy. A
 * call it does not know is refused, so a page added to the story shows up in the
 * tour's tests instead of quietly reaching the real server.
 */
import {
  DEFAULT_PROJECT_SETTINGS,
  FORECAST_CARD_QUESTIONS,
  analyse,
  bookingJourney,
  briefRows,
  journeySteps,
  nextCard,
  papersRequestDraft,
  shiftDates,
  startOfYesterday,
  summarizeCases,
  usualPapers,
  type BuyerSignals,
  type Snapshot,
  type Task
} from '@mortar/core'
import {
  ApiError,
  type AssistantAbout,
  type AssistantStreamEvent,
  type BookingDocument,
  type FlowView,
  type Health,
  type UploadResult
} from '@/lib/api'
import type { PracticeServer } from '@/lib/practice'
import { LIM_STAYS, STORY_BOOKING } from './practiceCopy'

export const PRACTICE_APPROVE_ID = 'ACT-practice-call-lim'
export const TOUR_REMINDER_QUESTION = 'Add a reminder to call Lim tomorrow'
export const TOUR_MESSAGE_QUESTION = 'Write a message to the buyer for the missing paper'
export const TOUR_PROGRESS_QUESTION = 'Where does Lim stand now?'

const HEALTH: Health = {
  ok: true,
  db: true,
  jev: true,
  assistant: true,
  jevAnswers: 0,
  channelSummary: false,
  mcp: false
}

/** A paper filed by itself can be undone for a while, as on the real server. */
const FILED = (): UploadResult => ({
  outcome: 'auto',
  bookingId: STORY_BOOKING,
  eventId: 'EV-9004-payslip',
  undoUntil: new Date(Date.now() + 10 * 60_000).toISOString(),
  message: 'Payslip received for Lim Wei Keat, B-15-08.',
  reasons: []
})

/** How Lim sounds in his messages: unsure until he says he is staying. */
function signals({ messages }: Snapshot): BuyerSignals {
  const stays = messages.some((message) => message.id === LIM_STAYS)
  return {
    bookingId: STORY_BOOKING,
    responsiveness: { score: stays ? 2 : 1, confidence: 0.9 },
    hesitation: { score: stays ? 0 : 1, confidence: 0.9 },
    meta: { source: 'cache', stale: false, latencyMs: null }
  }
}

/** The papers on the story's booking, read off its updates so far. */
function papers({ events }: Snapshot): BookingDocument[] {
  return events
    .filter((event) => event.bookingId === STORY_BOOKING && event.source === 'document')
    .map((event) => ({
      id: event.id,
      fileName: /from (\S+)/.exec(event.note ?? '')?.[1] ?? 'paper.pdf',
      mime: 'application/pdf',
      size: 180_000,
      docType: event.document,
      uploadedBy: event.reportedBy,
      uploadedAt: event.recordedAt,
      outcome: event.document ? 'auto' : 'proposal',
      eventId: event.id,
      undoUntil: null,
      undoneAt: null,
      canOpen: false
    }))
}

function reminderTask(snapshot: Snapshot): Task | null {
  const booking = snapshot.bookings.find((b) => b.id === STORY_BOOKING)
  if (!booking) return null
  const dueOn = shiftDates(snapshot.meta.referenceDate, 1)
  return {
    id: 'TASK-practice-call-lim',
    bookingId: STORY_BOOKING,
    action: 'call_buyer',
    title: 'Call Lim Wei Keat',
    ownerRole: 'sales',
    ownerName: booking.salesOwner,
    dueOn,
    status: 'open',
    origin: 'jev',
    createdAt: `${snapshot.meta.referenceDate}T09:00:00+08:00`,
    completedAt: null
  }
}

function answerStream(snapshot: Snapshot, body: unknown): AssistantStreamEvent[] | null {
  const input = (body ?? {}) as { question?: string; bookingId?: string; about?: AssistantAbout }
  const question = input.question?.trim() ?? ''
  const drawnAt = `${snapshot.meta.referenceDate}T12:00:00+08:00`
  const booking = snapshot.bookings.find((b) => b.id === STORY_BOOKING)

  if (input.about?.kind === 'reading') {
    const { bookingId, eventId } = input.about
    const messageId = snapshot.events.find((e) => e.id === eventId)?.messageId
    if (!messageId) return null
    return [
      { type: 'block', block: { kind: 'reading', bookingId, messageId, eventId, drawnAt } },
      {
        type: 'answer',
        answer: { answer: 'Here is the message, and what Mortar AI read in it.', citations: [bookingId] }
      }
    ]
  }

  if (question === TOUR_REMINDER_QUESTION && input.bookingId === STORY_BOOKING && booking) {
    const task = reminderTask(snapshot)!
    return [
      {
        type: 'action',
        action: {
          id: PRACTICE_APPROVE_ID,
          kind: 'propose_add_task',
          bookingId: STORY_BOOKING,
          title: task.title,
          owner: task.ownerName,
          dueOn: task.dueOn,
          summary: `${task.title} due ${task.dueOn}.`,
          expiresAt: new Date(Date.now() + 30 * 60_000).toISOString()
        }
      },
      {
        type: 'answer',
        answer: {
          answer: 'I prepared a reminder to call Lim tomorrow. Check it and press Approve to add it.',
          citations: [STORY_BOOKING]
        }
      }
    ]
  }

  if (question === TOUR_MESSAGE_QUESTION && input.bookingId === STORY_BOOKING && booking) {
    const [summary] = summarizeCases(
      {
        bookings: [booking],
        applications: snapshot.applications.filter((a) => a.bookingId === STORY_BOOKING),
        events: snapshot.events.filter((e) => e.bookingId === STORY_BOOKING),
        tasks: snapshot.tasks.filter((t) => t.bookingId === STORY_BOOKING)
      },
      snapshot.meta.referenceDate
    )
    const caseEvents = snapshot.events.filter((e) => e.bookingId === STORY_BOOKING)
    const needed = usualPapers(booking, summary!, caseEvents)
      .filter((p) => p.state === 'needed')
      .map((p) => p.document)
    const en = papersRequestDraft(booking, needed, 'en')
    const ms = papersRequestDraft(booking, needed, 'ms')
    if (!en || !ms) return null
    return [
      { type: 'block', block: { kind: 'buyer_message', bookingId: STORY_BOOKING, en: en.text, ms: ms.text } },
      {
        type: 'answer',
        answer: {
          answer: 'Here is a message for the missing paper in English and Bahasa Malaysia.',
          citations: [STORY_BOOKING]
        }
      }
    ]
  }

  if (question === TOUR_PROGRESS_QUESTION && input.bookingId === STORY_BOOKING && booking) {
    const caseEvents = snapshot.events.filter((e) => e.bookingId === STORY_BOOKING)
    const applications = snapshot.applications.filter((a) => a.bookingId === STORY_BOOKING)
    const [summary] = summarizeCases(
      {
        bookings: [booking],
        applications,
        events: caseEvents,
        tasks: snapshot.tasks.filter((t) => t.bookingId === STORY_BOOKING)
      },
      snapshot.meta.referenceDate
    )
    const journey = bookingJourney({
      booking,
      summary: summary!,
      events: caseEvents,
      applications,
      referenceDate: snapshot.meta.referenceDate
    })
    return [
      {
        type: 'block',
        block: {
          kind: 'booking_progress',
          bookingId: STORY_BOOKING,
          steps: journeySteps(journey),
          closed: journey.closure?.kind ?? null,
          papers: usualPapers(booking, summary!, caseEvents),
          drawnAt
        }
      },
      {
        type: 'answer',
        answer: {
          answer: 'Here is where Lim’s booking stands: every stage is done.',
          citations: [STORY_BOOKING]
        }
      }
    ]
  }

  if (question === FORECAST_CARD_QUESTIONS.nearby_projects) {
    const { analysis, bookingIds } = analyse('nearby_projects', snapshot)
    return [
      { type: 'block', block: { kind: 'analysis', ...analysis, drawnAt } },
      {
        type: 'answer',
        answer: {
          answer: 'Here is how our project compares with the nearby projects.',
          citations: bookingIds
        }
      }
    ]
  }

  return null
}

/** The booking's flow card by the real rule. The tour's own buttons move the story, so no action is offered here. */
function flow(snap: Snapshot): FlowView {
  const booking = snap.bookings.find((entry) => entry.id === STORY_BOOKING)!
  const summary = summarizeCases(snap, snap.meta.referenceDate).find((entry) => entry.bookingId === STORY_BOOKING)!
  const events = snap.events.filter((entry) => entry.bookingId === STORY_BOOKING)
  const onFile = events.flatMap((e) =>
    e.kind === 'documents_received' && e.status === 'confirmed' && e.document ? [e.document] : []
  )
  const card = nextCard({
    booking,
    summary,
    events,
    tasks: snap.tasks.filter((entry) => entry.bookingId === STORY_BOOKING),
    records: [],
    papersOnFile: onFile,
    today: snap.meta.referenceDate
  })
  return { card, actions: [], progressStep: card.step, didThis: [], offers: [], banks: [], papers: [] }
}

export function createPracticeServer(snapshot: () => Snapshot, onApproveTask?: (task: Task) => void): PracticeServer {
  return async (path, init) => {
    const call = `${init?.method ?? 'GET'} ${path}`
    switch (call) {
      case 'GET /api/assistant/chats':
        return { today: null, earlierDays: [], bookings: [] }
      case 'GET /api/brief':
      case 'GET /api/brief?peek': {
        const snap = snapshot()
        const now = new Date(Date.parse(`${snap.meta.referenceDate}T23:59:59+08:00`))
        return { first: true, rows: briefRows(snap, startOfYesterday(now), now), ready: [] }
      }
      case 'GET /api/tell-context':
        return { offers: {}, bankers: {} }
      case 'GET /api/health':
        return HEALTH
      case 'GET /api/settings':
        return { settings: DEFAULT_PROJECT_SETTINGS }
      case 'GET /api/inventory':
        return { held: snapshot().units ?? [] }
      case 'GET /api/renovation-packages':
        return { packages: [] }
      case `GET /api/bookings/${STORY_BOOKING}/signals`:
        return signals(snapshot())
      case `GET /api/bookings/${STORY_BOOKING}/flow`:
        return flow(snapshot())
      case `GET /api/bookings/${STORY_BOOKING}/documents`:
        return { documents: papers(snapshot()) }
      case 'POST /api/assistant/stream': {
        const parsed = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
        const events = answerStream(snapshot(), parsed)
        if (events) return events
        // Unscripted questions fall back to the local arithmetic answers, matching no live model.
        throw new ApiError('Mortar AI is not used in the Guided Tour.', 503)
      }
      case `POST /api/assistant/actions/${PRACTICE_APPROVE_ID}/approve`: {
        const task = reminderTask(snapshot())
        if (task) onApproveTask?.(task)
        return { ok: true }
      }
      case 'POST /api/documents': {
        const file = init?.body instanceof FormData ? init.body.get('file') : null
        const result = FILED()
        const event = snapshot().events.find((entry) => entry.id === result.eventId)
        return {
          document: {
            id: 'DOC-practice',
            fileName: file instanceof File ? file.name : 'paper.pdf',
            mime: 'application/pdf',
            size: file instanceof File ? file.size : 0,
            bookingId: STORY_BOOKING,
            uploadedBy: event?.reportedBy ?? '',
            uploadedAt: event?.recordedAt ?? '',
            docType: 'payslip'
          },
          result
        }
      }
    }
    // The plain next action and the update read: no AI in practice, so the rule wording stands and a note is saved as typed.
    if (/^POST \/api\/bookings\/[^/]+\/say$/.test(call)) return { say: null, source: 'rules' }
    if (/^POST \/api\/bookings\/[^/]+\/update-assist$/.test(call))
      return { rewrite: null, followUp: null, nextSentence: null, source: 'rules' }
    if (/^GET \/api\/layouts\/unit\//.test(call)) return { layout: null, source: null, plan: null }
    // Said out loud, so the tour's walk and tests catch a page that asks for something new.
    console.error(`The Guided Tour has no practice answer for ${call}`)
    throw new ApiError('This is a practice copy, so nothing is saved.', 403)
  }
}
