/**
 * Answers the few server calls the tour's pages make, from the practice copy. A
 * call it does not know is refused, so a page added to the story shows up in the
 * tour's tests instead of quietly reaching the real server.
 */
import { DEFAULT_PROJECT_SETTINGS, type BuyerSignals, type Snapshot } from '@mortar/core'
import {
  ApiError,
  type AnalyseAnswer,
  type BookingDocument,
  type Connections,
  type EmailSettings,
  type Health,
  type UploadResult
} from '@/lib/api'
import type { PracticeServer } from '@/lib/practice'
import { LIM_STAYS, STORY_BOOKING } from './practiceCopy'

const HEALTH: Health = {
  ok: true,
  db: true,
  jev: true,
  assistant: true,
  jevAnswers: 0,
  channelSummary: false,
  mcp: false
}

/** The fixed answer to any question typed into Ask Mortar AI during the tour. Made-up numbers, labelled sample data. */
const ANALYSIS: AnalyseAnswer = {
  takeaway: 'This is a practice answer: it compares our Bumiputera share with the nearby projects.',
  table: {
    columns: ['Project', 'Distance', 'Bumiputera units sold', 'All units sold', 'Bumiputera share'],
    rows: [
      ['Aster Heights', '0 km', 42, 99, '42%'],
      ['Meranti Row', '0.4 km', 118, 260, '45%']
    ]
  },
  chart: [
    { label: 'Aster Heights', value: 42 },
    { label: 'Meranti Row', value: 45 }
  ],
  dataUsed: 'Practice figures only. Sample data, not real figures.',
  sample: true,
  source: 'ai'
}

const CONNECTIONS: Connections = {
  channel: { status: 'off', source: null, hint: null, updatedAt: null, lastTest: null },
  mcp: {
    signIn: { status: 'off', available: false, url: null },
    status: 'off',
    source: null,
    profileId: null,
    keyHint: null,
    updatedAt: null
  },
  slack: { status: 'off', source: null, profileId: null, tokenHint: null, updatedAt: null, requestUrl: '' }
}

const EMAIL: EmailSettings = { enabled: false, locked: false, senders: [], rejects: [] }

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

export function createPracticeServer(snapshot: () => Snapshot): PracticeServer {
  return async (path, init) => {
    const call = `${init?.method ?? 'GET'} ${path}`
    switch (call) {
      case 'POST /api/assistant/analyse':
        return ANALYSIS
      case 'GET /api/assistant/chats':
        return { today: null, earlierDays: [], bookings: [] }
      case 'GET /api/brief':
      case 'GET /api/brief?peek':
        return { ready: [], first: false, rows: [] }
      case 'GET /api/tell-context':
        return { offers: {}, bankers: {} }
      case 'GET /api/health':
        return HEALTH
      case 'GET /api/settings':
        return { settings: DEFAULT_PROJECT_SETTINGS }
      case 'GET /api/inventory':
        return { held: snapshot().units ?? [] }
      case 'GET /api/connections':
        return CONNECTIONS
      case 'GET /api/connections/email':
        return EMAIL
      case 'GET /api/oauth/apps':
        return { apps: [] }
      case 'GET /api/layouts':
        return { plans: [], rules: [], siteUnits: 0 }
      case 'GET /api/renovation-packages':
        return { packages: [] }
      case `GET /api/bookings/${STORY_BOOKING}/signals`:
        return signals(snapshot())
      case `GET /api/bookings/${STORY_BOOKING}/documents`:
        return { documents: papers(snapshot()) }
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
