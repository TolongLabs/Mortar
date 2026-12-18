/**
 * The Guided Tour's script: one booking, Lim Wei Keat's B-15-08, followed from a
 * quiet morning to a signed SPA across all four desks, told for someone who has
 * never seen Mortar or bought a home.
 *
 * Rules the tests hold: a title and at most 45 words a step, no jargon before it
 * is explained, and no figure in the text, because the page beside it shows the
 * real one.
 */
import { DEMO_PROFILES, type StaffProfile } from '@mortar/core'
import { PAYSLIP_FILE, STORY_BOOKING, type Beat } from './practiceCopy'

export const CHAPTERS = ['The Booking', 'Sales', 'Loans', 'Legal', 'Manager', 'The End'] as const
export type Chapter = (typeof CHAPTERS)[number]

/** Something the tour does on the page for the person, so a step opens on what it talks about. */
export type StageAction = { click: string } | { ask: string }

export type TourStep = {
  chapter: Chapter
  /** Whose screen this is. */
  who: StaffProfile
  beat: Beat
  route: string
  /** What the step lights. Without one, the card stands in the middle of the screen. */
  target?: string
  title: string
  body: string
  /** The button a person would press here. Pressing it, or the card's own button named `does`, moves the story on. */
  press?: { target: string; does: string }
  /** Done in order when the step opens. */
  stage?: readonly StageAction[]
  /** The page can stay as the step before left it, with what that step opened still open. */
  keepsPage?: boolean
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
const CASE = `/bookings/${STORY_BOOKING}`
/** The case with its waiting reading already open, as Review Reading leaves it. */
const READING = `${CASE}?view=messages`
const CONFIRM = { target: tour('case-confirm'), does: 'Confirm' }

export const TOUR_STEPS: readonly TourStep[] = [
  {
    chapter: 'The Booking',
    card: 'story',
    who: NURUL,
    beat: 'quiet',
    route: '/chase',
    title: 'Booked Is Not Sold',
    body: 'Lim Wei Keat has paid the booking fee for a new home, unit B-15-08. It feels like a sale. It is only a promise, and he can still walk away.'
  },
  {
    chapter: 'The Booking',
    card: 'story',
    who: NURUL,
    beat: 'quiet',
    route: '/chase',
    title: 'One Signature Makes It Real',
    body: 'It becomes a sale when Lim signs the SPA, the Sale and Purchase Agreement. Before that, his papers must be ready, a bank must lend him the money, and lawyers must set a date. Bookings get lost in between.'
  },
  {
    chapter: 'The Booking',
    card: 'story',
    who: NURUL,
    beat: 'quiet',
    route: '/chase',
    title: 'Follow Lim Through Four Desks',
    body: 'You will sit with each person who helps him get there. Press Next. When a button on the page has a ring, press it, or the same button on the card. This is a practice copy with made-up people, so nothing is saved.'
  },

  {
    chapter: 'Sales',
    card: 'person',
    who: NURUL,
    beat: 'quiet',
    route: '/chase',
    title: 'Meet Nurul, Sales',
    body: 'Nurul looks after buyers from the day they book. Every morning she asks one question: who do I call first?'
  },
  {
    chapter: 'Sales',
    who: NURUL,
    beat: 'quiet',
    route: '/chase',
    target: tour('overview-suggested'),
    title: 'The Quiet One Comes First',
    body: 'Lim’s booking, BK-9004, has not moved for days, and he has just sent a worried message. In a spreadsheet, that is easy to miss. Here it is the first thing Mortar asks Nurul to look at.',
    press: { target: tour('overview-review-reading'), does: 'Review Reading' }
  },
  {
    chapter: 'Sales',
    who: NURUL,
    beat: 'quiet',
    route: READING,
    target: tour('case-ai-suggests'),
    title: 'AI Reads, A Person Decides',
    body: 'Lim wrote that a friend found a cheaper home next door. Mortar AI read his message as a buyer having doubts. That is only a suggestion. Nothing changes until Nurul presses Confirm.',
    press: CONFIRM
  },
  {
    chapter: 'Sales',
    who: NURUL,
    beat: 'doubt-confirmed',
    route: CASE,
    target: tour('case-status'),
    title: 'The Plan Changes With It',
    body: 'A minute ago everyone was waiting for the bank. Now the booking says what matters more: call Lim, and it names Nurul to do it. Every desk sees the same plan.',
    press: { target: tour('case-compare'), does: 'Compare Nearby Projects' }
  },
  {
    chapter: 'Sales',
    who: NURUL,
    beat: 'doubt-confirmed',
    route: CASE,
    stage: [{ click: tour('case-compare') }],
    target: tour('compare-nearby'),
    title: 'An Honest Answer',
    body: 'Before she calls, Nurul compares the two homes. The other one is cheaper, and Mortar says so. But it will be ready two years later. Now she has something true to tell Lim.'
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
    route: '/chase',
    title: 'Meet Mei Ling, Loans',
    body: 'Mei Ling gets each buyer’s home loan approved. When a bank goes quiet, she has to find out why before the buyer loses patience.'
  },
  {
    chapter: 'Loans',
    who: MEI_LING,
    beat: 'bank-asks',
    route: '/chase',
    target: tour('overview-suggested'),
    title: 'An Email Finds Its Booking',
    body: 'Lim’s banker sent an email, the way he always does. Mortar matched it to Lim’s booking and read it. Mei Ling did not copy, paste or file anything.',
    press: { target: tour('overview-review-reading'), does: 'Review Reading' }
  },
  {
    chapter: 'Loans',
    who: MEI_LING,
    beat: 'bank-asks',
    route: READING,
    target: tour('case-ai-suggests'),
    title: 'Slow Bank, Or Missing Paper?',
    body: 'From outside, both look the same: silence. The email settles it. The bank cannot decide until it sees Lim’s payslips. Mei Ling checks the suggestion and confirms it.',
    press: CONFIRM
  },
  {
    chapter: 'Loans',
    who: MEI_LING,
    beat: 'ask-confirmed',
    route: CASE,
    target: tour('case-status'),
    title: 'Now Everyone Knows Who To Chase',
    body: 'The booking no longer waits for the bank. It waits for Lim’s payslips, and Mortar names who asks him for them. Chasing the bank would have wasted a week.'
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
    beat: 'payslip-in',
    route: '/bookings',
    stage: [{ click: `${tour('booking-holder')} button[aria-expanded="false"]` }],
    target: tour('booking-holder'),
    title: 'Every Booking, By Who Holds It',
    body: 'Lim is one of many. This page shows who holds every booking now: the buyer, a bank, a lawyer, or us, the developer. Mei Ling’s page opens on the banks, since those are hers to chase.'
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
    target: `${tour('legal-no-appointment')} tr[aria-label="Open Booking ${STORY_BOOKING}"]`,
    title: 'Nobody Had To Tell Him',
    body: 'The moment the loan was confirmed, Lim’s booking moved to Arvind’s list by itself. It needs a signing date, and Mortar is already counting the days.'
  },
  {
    chapter: 'Legal',
    who: ARVIND,
    beat: 'date-set',
    route: '/legal',
    target: `${tour('legal-appointment-set')} tr[aria-label="Open Booking ${STORY_BOOKING}"]`,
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
    route: CASE,
    target: tour('case-journey'),
    title: 'Now It Is Sold',
    body: 'Back at her own desk, Nurul opens Lim’s booking and sees every stage done. Two weeks ago it was going cold. She did not have to ring anyone to find out.'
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
    body: 'The last card shows what Mortar expects to be signed within each booking’s first month: the value, how many homes, and the likely range. It is arithmetic, not an AI guess, and it counts only what a person confirmed.'
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/team',
    target: tour('team-person'),
    title: 'Who Needs A Hand',
    body: 'Each row is a person, with how many of their bookings are stuck and the longest wait. Robert can see who is carrying too much, and help before buyers leave.'
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/sales-chart?state=signed',
    target: tour('sales-chart-unit'),
    title: 'The Whole Building',
    body: 'Every home in the project, coloured by how far it has come. Here only the signed homes stand out. Each one is a buyer like Lim, carried all the way to the signature.'
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/what-works',
    stage: [{ click: `${tour('what-works-samples')} button:nth-of-type(1)` }],
    target: `${tour('what-works-result')}[data-outcome="dropped"]`,
    title: 'Does Comparing Homes Really Help?',
    body: 'Comparing seemed to work for Lim. Was it luck? Mortar tries a step on some buyers, leaves others as they were, and counts who signs. In this sample it made no difference, so Mortar drops it.'
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/what-works',
    stage: [{ click: `${tour('what-works-samples')} button:nth-of-type(2)` }],
    keepsPage: true,
    target: `${tour('what-works-result')}[data-outcome="kept"]`,
    title: 'Keep What Works',
    body: 'In this second sample, buyers who got the comparison clearly signed more. Mortar keeps the step and suggests it first from now on. Both samples are made up, but the test is real.'
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/chase',
    stage: [{ ask: 'Who has gone quiet?' }],
    target: tour('ask-answer'),
    title: 'Just Ask',
    body: 'Robert does not build a report. He asks in plain words, and Mortar answers from the bookings. It can look things up, but it cannot change a booking by itself.'
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/import',
    target: tour('import-drop'),
    title: 'Start With The Sheet You Have',
    body: 'No need to type everything again. Mortar reads the Excel sheet the team already keeps, points out rows that look wrong, and adds them only when a person agrees.'
  },
  {
    chapter: 'Manager',
    who: ROBERT,
    beat: 'next-morning',
    route: '/settings',
    target: tour('settings-connections'),
    title: 'It Joins The Tools You Use',
    body: 'The team can ask Mortar questions in Slack, and other AI tools can read from it, but never write. Further down, bank emails can reach it by themselves, as Lim’s did.'
  },

  {
    chapter: 'The End',
    card: 'end',
    who: ROBERT,
    beat: 'next-morning',
    route: '/chase',
    title: 'Signed Is Sold',
    body: 'Four desks, one booking, and nobody had to ask who has it. Mortar read the messages and papers, filed the clear ones, and always named who moves next. People made every big decision.'
  }
]

/** Where each chapter starts. */
export const chapterStart = (chapter: Chapter): number => TOUR_STEPS.findIndex((step) => step.chapter === chapter)

/** Whether going from one step to another can keep the page, or needs it opened fresh. */
export function flowsOn(from: number, to: number): boolean {
  const before = TOUR_STEPS[from]
  const after = TOUR_STEPS[to]
  // Whatever the step before opened on the page, such as a dialog, closes with a fresh page.
  if (to !== from + 1 || before.who !== after.who) return false
  return !before.stage || after.keepsPage === true
}
