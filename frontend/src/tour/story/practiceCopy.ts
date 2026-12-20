/**
 * The Guided Tour's practice copy: the demo project made in the browser, with one
 * booking, Lim Wei Keat's B-15-08, moved along by the story. Every screen of the
 * tour is a real page reading this copy through Mortar's own rules, so nothing here
 * says what a page should show. It is made again for each tour and never saved.
 *
 * A beat is one moment in the story. The calendar moves with the story's days,
 * the whole project with it, so a date set on one screen still holds on the next.
 * The day Lim's payslips arrive is the real today, because the upload's Undo runs
 * on the real clock.
 */
import {
  DEFAULT_PROJECT_SETTINGS,
  DEFAULT_SEED,
  PLAYBOOKS,
  STORIES,
  demoDatasetAt,
  demoPaperEvents,
  scopeSnapshot,
  seededLoanReadiness,
  shiftDates,
  shiftStoryDates,
  uniqueUnits,
  type CaseEvent,
  type DocumentKind,
  type ExtractedEvent,
  type Extraction,
  type IsoDate,
  type IsoDateTime,
  type Message,
  type Snapshot,
  type StaffProfile
} from '@mortar/core'

/** Lim Wei Keat, unit B-15-08: the one booking the tour follows. */
export const STORY_BOOKING = 'BK-9004'
const BANK_CASE = 'APP-9004-1'

export const PAYSLIP_FILE = 'lim-payslips.pdf'
/** Lim's reply after Nurul's call, saying he is staying. */
export const LIM_STAYS = 'MSG-9004-4'

const NURUL = 'Nurul Aina'
const MEI_LING = 'Tan Mei Ling'
const ARVIND = 'Arvind Raj'

/** What the story adds to, and confirms on, Lim's booking. */
type Case = { events: CaseEvent[]; messages: Message[]; extractions: Extraction[] }
/** A moment on the story's calendar, such as day 4 at 09:20. */
type At = (day: number, time: string) => IsoDateTime

function reading(messageId: string, value: ExtractedEvent, document: DocumentKind | 'none' = 'none'): Extraction {
  return {
    messageId,
    event: { value, probabilities: { [value]: 1 }, confidence: 1 },
    document: { value: document, probabilities: { [document]: 1 }, confidence: 1 },
    owner: { value: 'none', probabilities: { none: 1 }, confidence: 1 },
    withdrawalRisk: 0,
    needsAction: 0,
    meta: { source: 'cache', stale: false, latencyMs: null }
  }
}

function update(
  id: string,
  kind: CaseEvent['kind'],
  when: IsoDateTime,
  by: string | null,
  more: Partial<CaseEvent> = {}
): CaseEvent {
  return {
    id: `EV-9004-${id}`,
    bookingId: STORY_BOOKING,
    applicationId: null,
    track: 'sales',
    kind,
    occurredAt: when,
    recordedAt: when,
    reportedBy: by ?? 'Mortar AI',
    verifiedBy: by,
    status: by ? 'confirmed' : 'provisional',
    source: by ? 'staff' : 'jev',
    messageId: null,
    document: null,
    note: null,
    ...more
  }
}

/** A person says yes to a reading: the only way anything Mortar AI read becomes part of the booking. */
function confirm(story: Case, id: string, by: string) {
  story.events = story.events.map((event) =>
    event.id === `EV-9004-${id}` ? { ...event, status: 'confirmed', verifiedBy: by } : event
  )
}

const BEATS = [
  {
    id: 'quiet',
    day: 1,
    tell(story: Case, at: At) {
      story.extractions.push(reading('MSG-9004-3', 'buyer_hesitant'))
      story.events.push(update('doubt', 'buyer_hesitant', at(0, '11:20'), null, { messageId: 'MSG-9004-3' }))
    }
  },
  { id: 'doubt-confirmed', day: 1, tell: (story: Case) => confirm(story, 'doubt', NURUL) },
  {
    id: 'lim-stays',
    day: 2,
    tell(story: Case, at: At) {
      story.messages.push({
        id: LIM_STAYS,
        bookingId: STORY_BOOKING,
        senderRole: 'buyer',
        senderName: 'Lim Wei Keat',
        language: 'en',
        sentAt: at(1, '17:40'),
        body: 'Thanks for the honest comparison, Nurul. Waiting two more years does not work for us. I am staying with B-15-08.',
        origin: 'live'
      })
      story.extractions.push(reading(LIM_STAYS, 'no_update'))
      story.events.push(
        update('called', 'buyer_contacted', at(1, '17:45'), NURUL, {
          messageId: LIM_STAYS,
          note: 'Compared the projects together. He is staying.'
        })
      )
    }
  },
  {
    id: 'bank-asks',
    day: 4,
    tell(story: Case, at: At) {
      story.messages.push({
        id: 'MSG-9004-5',
        bookingId: STORY_BOOKING,
        senderRole: 'banker',
        senderName: 'Kelvin Teo',
        channel: 'email',
        language: 'en',
        sentAt: at(4, '08:50'),
        body: 'Hi Mei Ling, for Lim Wei Keat, B-15-08: Apex Bank still needs his latest 3 months of payslips before we can decide.',
        origin: 'live'
      })
      story.extractions.push(reading('MSG-9004-5', 'documents_requested', 'payslip'))
      story.events.push(
        update('asked', 'documents_requested', at(4, '08:50'), null, {
          applicationId: BANK_CASE,
          track: 'loan',
          messageId: 'MSG-9004-5',
          document: 'payslip'
        })
      )
    }
  },
  { id: 'ask-confirmed', day: 4, tell: (story: Case) => confirm(story, 'asked', MEI_LING) },
  {
    id: 'payslip-in',
    day: 5,
    tell(story: Case, at: At) {
      story.events.push(
        update('payslip', 'documents_received', at(5, '10:05'), MEI_LING, {
          track: 'loan',
          source: 'document',
          document: 'payslip',
          verifiedBy: `Mortar (from ${PAYSLIP_FILE})`,
          note: `Updated automatically from ${PAYSLIP_FILE}`
        })
      )
    }
  },
  {
    id: 'bank-approves',
    day: 9,
    tell(story: Case, at: At) {
      story.events.push(
        update('approved', 'loan_approved', at(9, '09:15'), null, {
          applicationId: BANK_CASE,
          track: 'loan',
          source: 'document',
          reportedBy: MEI_LING,
          note: 'Read from apex-bank-approval-letter.pdf'
        })
      )
    }
  },
  { id: 'approval-confirmed', day: 9, tell: (story: Case) => confirm(story, 'approved', MEI_LING) },
  { id: 'at-legal', day: 10, tell: () => {} },
  {
    id: 'date-set',
    day: 10,
    tell(story: Case, at: At) {
      story.events.push(
        update('date', 'spa_appointment_set', at(10, '11:30'), ARVIND, {
          track: 'legal',
          note: `Sent For Signing On ${at(15, '10:00').slice(0, 10)}`
        })
      )
    }
  },
  {
    id: 'spa-read',
    day: 15,
    tell(story: Case, at: At) {
      story.events.push(
        update('signed', 'spa_signed', at(15, '10:00'), null, {
          track: 'legal',
          source: 'document',
          reportedBy: ARVIND,
          recordedAt: at(15, '11:10'),
          note: 'Read from lim-signed-spa.pdf'
        })
      )
    }
  },
  { id: 'signed', day: 15, tell: (story: Case) => confirm(story, 'signed', ARVIND) },
  { id: 'next-morning', day: 16, tell: () => {} }
] as const satisfies readonly { id: string; day: number; tell: (story: Case, at: At) => void }[]

export type Beat = (typeof BEATS)[number]['id']

/** The story's day that is the real today. */
const TODAY_IN_STORY = BEATS.find((entry) => entry.id === 'payslip-in')!.day

export const dayOf = (beat: Beat): number => BEATS.find((entry) => entry.id === beat)!.day

/** Lim's first two messages were written in Chinese. The tour tells them in English, so everyone can follow. */
const IN_ENGLISH: Record<string, string> = {
  'MSG-9004-1': 'Hi Nurul, I have transferred the booking fee for B-15-08. The receipt is attached.',
  'MSG-9004-2': 'Hi Mr Lim, your home loan application is with Apex Bank now. Everything is going smoothly.'
}

/** The project around Lim, the same at every beat, so it is made once per tour. */
export function practiceProject(today: IsoDate) {
  const dataset = demoDatasetAt(today)
  const stories = shiftStoryDates(STORIES, today)
  const others = stories.filter((story) => story.booking.id !== STORY_BOOKING)
  const storyBookings = stories.map((story) => ({
    ...story.booking,
    ...seededLoanReadiness(story.booking.id, story.applications)
  }))
  const placed = uniqueUnits(
    dataset.bookings,
    DEFAULT_PROJECT_SETTINGS,
    storyBookings.map((booking) => booking.unit)
  )
  // The papers buyers handed over, as Add Demo Data seeds them (server/db/reset.ts). Lim's payslip is held back for one stretch of the story, below.
  const generatedEvents = [...dataset.events, ...stories.flatMap((story) => story.events)]
  const papers = demoPaperEvents(
    {
      bookings: [...dataset.bookings, ...storyBookings],
      applications: [...dataset.applications, ...stories.flatMap((story) => story.applications)],
      events: generatedEvents
    },
    today
  )
  return {
    today,
    dataset: { ...dataset, bookings: placed },
    papers,
    others,
    storyBookings,
    lim: stories.find((s) => s.booking.id === STORY_BOOKING)!
  }
}
export type PracticeProject = ReturnType<typeof practiceProject>

/** The whole project as it stands at `beat`, on that day, as the Manager sees it. */
export function practiceSnapshot(project: PracticeProject, beat: Beat): Snapshot {
  const { today, dataset, papers, others, storyBookings, lim } = project
  const upTo = BEATS.findIndex((entry) => entry.id === beat)
  const now = BEATS[upTo].day
  const at: At = (day, time) => `${shiftDates(today, day - now)}T${time}:00+08:00`
  // Day 1 is the day the fixture is written for, so its history moves back by the days that have passed since.
  const past = shiftDates(lim, 1 - now)
  const story: Case = {
    events: [...past.events],
    messages: past.messages.map((message) => ({ ...message, body: IN_ENGLISH[message.id] ?? message.body })),
    extractions: [reading('MSG-9004-1', 'no_update'), reading('MSG-9004-2', 'no_update')]
  }
  for (const entry of BEATS.slice(0, upTo + 1)) entry.tell(story, at)
  // Lim's six papers come from the demo seed like every booking at the bank. The bank then wants a newer
  // payslip, so the old one stops counting until the new one arrives (day 5).
  const wantsNewPayslip =
    upTo >= BEATS.findIndex((entry) => entry.id === 'ask-confirmed') &&
    upTo < BEATS.findIndex((entry) => entry.id === 'payslip-in')
  // Lim's seeded papers move with his own history, so they stay before his submission at every beat.
  const limPapers = shiftDates(
    papers.filter((event) => event.bookingId === STORY_BOOKING),
    1 - now
  ).filter((event) => !(wantsNewPayslip && event.document === 'payslip'))
  const shownPapers = [...papers.filter((event) => event.bookingId !== STORY_BOOKING), ...limPapers]
  const snapshot: Snapshot = {
    meta: { seed: DEFAULT_SEED, referenceDate: today, demoDatedTo: today, resetAt: null },
    projectSettings: DEFAULT_PROJECT_SETTINGS,
    bookings: [
      ...dataset.bookings,
      ...storyBookings.map((booking) =>
        booking.id === STORY_BOOKING ? { ...booking, bookingDate: past.booking.bookingDate } : booking
      )
    ],
    applications: [...dataset.applications, ...others.flatMap((s) => s.applications), ...lim.applications],
    events: [...dataset.events, ...shownPapers, ...others.flatMap((s) => s.events), ...story.events],
    messages: [...others.flatMap((s) => s.messages), ...story.messages],
    extractions: story.extractions,
    playbooks: PLAYBOOKS,
    tasks: [],
    signals: [],
    nextActions: []
  }
  // Built with this beat as today; the whole project then moves to the beat's own day.
  return shiftDates(snapshot, now - TODAY_IN_STORY)
}

/** What one person sees at `beat`: the same scoping the server applies to a real session. */
export const practiceSnapshotFor = (project: PracticeProject, beat: Beat, profile: StaffProfile): Snapshot =>
  scopeSnapshot(practiceSnapshot(project, beat), profile)
