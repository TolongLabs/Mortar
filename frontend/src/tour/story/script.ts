/**
 * The Guided Tour's script: one booking, Lim Wei Keat's B-15-08, followed from a
 * quiet morning to a signed SPA across all four desks, told for someone who has
 * never seen Mortar or bought a home.
 *
 * Rules the tests hold: a title and at most 45 words a step, no jargon before it
 * is explained, and no figure in the text, because the page beside it shows the
 * real one.
 */
import { DEMO_PROFILES, FORECAST_CARD_QUESTIONS, type StaffProfile } from '@mortar/core'
import type { AssistantAbout } from '@/lib/api'
import { PAYSLIP_FILE, STORY_BOOKING, type Beat } from './practiceCopy'
import { TOUR_MESSAGE_QUESTION, TOUR_PROGRESS_QUESTION, TOUR_REMINDER_QUESTION } from './practiceServer'

export const CHAPTERS = ['The Booking', 'Sales', 'Loans', 'Legal', 'Manager', 'The End'] as const
export type Chapter = (typeof CHAPTERS)[number]

/** Something the tour does on the page for the person, so a step opens on what it talks about. */
export type StageAction = { click: string } | { ask: string; about?: AssistantAbout }

export type TourStep = {
  chapter: Chapter
  /** Whose screen this is. */
  who: StaffProfile
  beat: Beat
  route: string
  /** Booking thread opened on Mortar AI (`/ai`), when the step lives in a booking's conversation. */
  thread?: string
  /** What the step lights. Without one, the card stands in the middle of the screen. */
  target?: string
  /** The part of `target` the words are about, brought into sight when the whole does not fit. */
  show?: string
  title: string
  body: string
  /**
   * The button a person would press here. Pressing it, or the card's own button named `does`,
   * moves the story on, or runs it on the page first when `inPlace` is true.
   */
  press?: { target: string; does: string; inPlace?: boolean }
  /** The person may point at what the step lights, to see its details. */
  explore?: boolean
  /** Done in order when the step opens. */
  stage?: readonly StageAction[]
  /** Files handed to the page, as if dropped on it. */
  drops?: string
  /** A card that opens a chapter by introducing its person, or that opens and closes the story. */
  card?: 'story' | 'person' | 'end'
}

const person = (id: string) => DEMO_PROFILES.find((profile) => profile.id === id)!
const NURUL = person('sales-nurul-aina')
const MEI_LING = person('loan-tan-mei-ling')
const ARVIND = person('legal-admin')
const ROBERT = person('manager')

const tour = (name: string) => `[data-tour="${name}"]`
const LIMS_ROW = `tr[aria-label="Open Booking ${STORY_BOOKING}"]`
const CASE = `/bookings/${STORY_BOOKING}`
/** Asks about a message that waits, as pressing its row does. */
const review = (ask: string, eventId: string): StageAction => ({
  ask,
  about: { kind: 'reading', bookingId: STORY_BOOKING, eventId }
})
const CONFIRM = { target: tour('case-confirm'), does: 'Confirm' }

export const TOUR_STEPS: readonly TourStep[] = [
  {
    chapter: 'The Booking',
    card: 'story',
    who: NURUL,
    beat: 'quiet',
    route: '/ai',
    title: 'Booked Is Not Sold',
    body: 'Lim Wei Keat has paid the booking fee for a new home, unit B-15-08. It feels like a sale. It is only a promise, and he can still walk away.'
  },
  {
    chapter: 'The Booking',
    card: 'story',
    who: NURUL,
    beat: 'quiet',
    route: '/ai',
    title: 'One Signature Makes It Real',
    body: 'It becomes a sale when Lim signs the SPA, the Sale and Purchase Agreement. Before that, his papers must be ready, a bank must lend him the money, and lawyers must set a date. Bookings get lost in between.'
  },
  {
    chapter: 'The Booking',
    card: 'story',
    who: NURUL,
    beat: 'quiet',
    route: '/ai',
    title: 'Follow Lim Through Four Desks',
    body: 'You will sit with each person who helps him get there. Press Next. When a button on the page has a ring, press it, or the same button on the card. This is a practice copy, so nothing is saved.'
  },

  {
    chapter: 'Sales',
    card: 'person',
    who: NURUL,
    beat: 'quiet',
    route: '/ai',
    title: 'Meet Nurul, Sales',
    body: 'Nurul looks after buyers from the day they book. Every morning she opens Mortar AI with one question: who do I call first?'
  },
  {
    chapter: 'Sales',
    who: NURUL,
    beat: 'quiet',
    route: '/ai',
    target: tour('ai-today-cards'),
    title: 'It Has Already Looked',
    body: "Nurul has not typed a word. Mortar AI shows what changed and who needs her today. Lim's booking has not moved for days, and he has just sent a worried message. She opens it."
  },
  {
    chapter: 'Sales',
    who: NURUL,
    beat: 'quiet',
    route: '/ai',
    thread: STORY_BOOKING,
    target: tour('ai-thread-opening'),
    title: 'Lim Has His Own Thread',
    body: "Every booking can have its own conversation. Lim's opens on where he stands, with the things Nurul is most likely to need next. Whatever she asks here stays here, so tomorrow she carries on."
  },
  {
    chapter: 'Sales',
    who: NURUL,
    beat: 'quiet',
    route: '/ai',
    thread: STORY_BOOKING,
    stage: [review('What did Lim Wei Keat send us?', 'EV-9004-doubt')],
    target: tour('ai-reading'),
    title: 'AI Reads, A Person Decides',
    body: 'Lim wrote that a friend found a cheaper home next door. Mortar AI read his message as a buyer having doubts. That is only a suggestion. Nothing changes until Nurul presses Confirm.',
    press: CONFIRM
  },
  {
    chapter: 'Sales',
    who: NURUL,
    beat: 'doubt-confirmed',
    route: '/ai',
    thread: STORY_BOOKING,
    stage: [{ ask: TOUR_REMINDER_QUESTION }],
    target: tour('proposal-card'),
    title: 'Ask, Then Approve',
    body: 'Nurul asks for a reminder to call Lim tomorrow. Mortar AI writes the task and stops there. It cannot add it by itself. She checks it and presses Approve.',
    press: { target: tour('proposal-approve'), does: 'Approve', inPlace: true }
  },
  {
    chapter: 'Sales',
    who: NURUL,
    beat: 'lim-stays',
    route: CASE,
    // Key Events lists only the steps that moved the case, so the call and the reply are in Case History.
    stage: [{ click: tour('case-see-all') }],
    target: `${tour('case-messages')} li:first-child`,
    title: 'Lim Stays',
    body: 'Nurul called, and Lim does not want to wait two more years. The call and his reply stay on the booking, so nobody has to ask her what happened.'
  },

  {
    chapter: 'Loans',
    card: 'person',
    who: MEI_LING,
    beat: 'bank-asks',
    route: '/ai',
    title: 'Meet Mei Ling, Loans',
    body: "Mei Ling gets each buyer's home loan approved. When a bank goes quiet, she has to find out why before the buyer loses patience."
  },
  {
    chapter: 'Loans',
    who: MEI_LING,
    beat: 'bank-asks',
    route: '/ai',
    target: tour('ai-readings'),
    title: 'An Email Finds Its Booking',
    body: "Lim's banker sent an email, the way he always does. Mortar matched it to Lim's booking, read it, and put it in front of Mei Ling. She did not copy, paste or file anything.",
    press: { target: tour('ai-review-reading'), does: 'Review Reading' }
  },
  {
    chapter: 'Loans',
    who: MEI_LING,
    beat: 'bank-asks',
    route: '/ai',
    thread: STORY_BOOKING,
    stage: [review('What did Kelvin Teo send us about Lim Wei Keat?', 'EV-9004-asked')],
    target: tour('ai-reading'),
    title: 'Slow Bank, Or Missing Paper?',
    body: "From outside, both look the same: silence. The email settles it. The bank cannot decide until it sees Lim's payslips. Mei Ling checks the suggestion and confirms it.",
    press: CONFIRM
  },
  {
    chapter: 'Loans',
    who: MEI_LING,
    beat: 'ask-confirmed',
    route: '/ai',
    thread: STORY_BOOKING,
    stage: [{ ask: TOUR_MESSAGE_QUESTION }],
    target: tour('ask-answer'),
    title: 'The Message Is Already Written',
    body: 'She asks for a message to Lim. Mortar AI lists only the paper still missing and writes it in English or Bahasa Malaysia. Mei Ling copies it and sends it herself.'
  },
  {
    chapter: 'Loans',
    who: MEI_LING,
    beat: 'payslip-in',
    route: '/documents/upload',
    drops: PAYSLIP_FILE,
    target: tour('upload-result'),
    title: 'Drop The File In',
    body: 'The next day Lim sent his payslips, and Mei Ling dropped the file on this page. Mortar read it, found his booking and filed it. Clear papers file themselves. Big decisions wait for a person.'
  },
  {
    chapter: 'Loans',
    who: MEI_LING,
    beat: 'bank-approves',
    route: CASE,
    target: tour('case-paper'),
    title: 'The Bank Says Yes',
    body: 'Four days later the approval letter arrives. Mortar can read it, but a home loan is too important to record by itself. A person confirms every approval.',
    press: CONFIRM
  },

  {
    chapter: 'Legal',
    card: 'person',
    who: ARVIND,
    beat: 'at-legal',
    route: '/legal',
    title: 'Meet Arvind, Legal',
    body: 'Arvind gets buyers and lawyers into one room to sign. He can only start once he knows the loan is approved, and people forget to tell him.'
  },
  {
    chapter: 'Legal',
    who: ARVIND,
    beat: 'at-legal',
    route: '/legal',
    target: `${tour('legal-no-appointment')} ${LIMS_ROW}`,
    show: `${tour('legal-no-appointment')} ${LIMS_ROW} ${tour('legal-days')}`,
    title: 'Nobody Had To Tell Him',
    body: "The moment the loan was confirmed, Lim's booking moved to Arvind's list by itself. It needs a signing date, and Mortar is already counting the days."
  },
  {
    chapter: 'Legal',
    who: ARVIND,
    beat: 'date-set',
    route: '/legal',
    target: `${tour('legal-appointment-set')} ${LIMS_ROW}`,
    show: `${tour('legal-appointment-set')} ${LIMS_ROW} ${tour('legal-date')}`,
    title: 'A Date For The Signing',
    body: 'Arvind agrees a date with the law firm and records it. If that day passes with no signature, Lim comes back to the top of this list, marked as missed.'
  },
  {
    chapter: 'Legal',
    who: ARVIND,
    beat: 'spa-read',
    route: CASE,
    target: tour('case-paper'),
    title: 'The Signature',
    body: 'Lim has signed, and the lawyers send the SPA back. This is the moment a booking becomes a sale, so a person checks the paper first and presses Confirm.',
    press: CONFIRM
  },
  {
    chapter: 'Legal',
    who: NURUL,
    beat: 'signed',
    route: '/ai',
    thread: STORY_BOOKING,
    stage: [{ ask: TOUR_PROGRESS_QUESTION }],
    target: tour('ask-answer'),
    title: 'Now It Is Sold',
    body: 'Back at her own desk, Nurul asks where Lim stands. Mortar AI draws it for her: every stage done. Two weeks ago he was going cold, and she did not have to ring anyone to find out.'
  },

  {
    chapter: 'Manager',
    card: 'person',
    who: ROBERT,
    beat: 'next-morning',
    route: '/forecast',
    title: 'Meet Robert, Manager',
    body: 'Robert answers for every booking in the project. Finance asks him one thing: how many of these will really be signed, and when?'
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/forecast',
    target: tour('forecast-rate'),
    title: 'A Number He Can Defend',
    body: "The last card shows what Mortar expects to be signed within each booking's first month: the value, how many homes, and the likely range. It is arithmetic, not an AI guess, and it counts only what a person confirmed."
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/forecast',
    target: tour('forecast-map'),
    explore: true,
    title: 'What Lim Was Looking At',
    body: 'Buyers compare, as Lim did. The map puts our project in the middle and the others at their true distance. Point at one for its price, how much has sold, and how long its buyers take to sign.'
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/forecast',
    stage: [{ ask: FORECAST_CARD_QUESTIONS.nearby_projects }],
    target: tour('ask-answer'),
    show: tour('analysis-bars'),
    title: 'Just Ask',
    body: 'Robert does not build a report. He asks how we compare, and gets the answer, a table and a chart. Mortar works out every figure from its records. The AI only picks which comparison to show.'
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/what-works',
    stage: [{ click: `${tour('what-works-samples')} button:nth-of-type(1)` }],
    target: `${tour('what-works-result')}[data-outcome="dropped"]`,
    show: tour('what-works-verdict'),
    title: 'Does Comparing Homes Really Help?',
    body: 'Comparing seemed to work for Lim. Was it luck? Mortar tries a step on some buyers, leaves others as they were, and counts who signs. In this scenario it made no clear difference, so Mortar drops it.'
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/what-works',
    stage: [{ click: `${tour('what-works-samples')} button:nth-of-type(2)` }],
    target: `${tour('what-works-result')}[data-outcome="kept"]`,
    show: tour('what-works-verdict'),
    title: 'Keep What Works',
    body: 'In this second scenario, the buyers staff were asked to compare for clearly signed more. Mortar keeps the step and suggests it first from now on. A person can undo it.'
  },

  {
    chapter: 'The End',
    card: 'end',
    who: ROBERT,
    beat: 'next-morning',
    route: '/ai',
    title: 'Signed Is Sold',
    body: 'Four desks, one booking, and nobody had to ask who has it. Mortar read the messages and papers, filed the clear ones, and always named who moves next. People made every big decision.'
  }
]

/** Where each chapter starts. */
export const chapterStart = (chapter: Chapter): number => TOUR_STEPS.findIndex((step) => step.chapter === chapter)
