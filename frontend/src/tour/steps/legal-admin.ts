import type { TourStep } from './shared'

export const legalAdminSteps: TourStep[] = [
  {
    label: 'No Appointment Yet',
    route: '/legal',
    target: '[data-tour="legal-no-appointment"]',
    caption:
      'To enter a signing date from No Appointment Yet, select its row and choose Record Appointment on the island.'
  },
  {
    label: 'Appointment Set, Not Signed',
    route: '/legal',
    target: '[data-tour="legal-appointment-set"]',
    caption:
      'Select a booking in Appointment Set, Not Signed. Choose Record Signing to log the signing or Reschedule to enter a new appointment date.'
  },
  {
    label: 'Panel Load',
    route: '/legal',
    target: '[data-tour="legal-panel-load"]',
    caption:
      'Compare the counts in Panel Load to see how many bookings each firm is handling before assigning more work.'
  },
  {
    label: 'Next Step',
    route: '/bookings/:id',
    target: '[data-tour="case-status"]',
    caption: 'Read Waiting On to see what is holding up the booking. Choose What To Do for guidance on the Next Step.'
  },
  {
    label: 'Add Update',
    route: '/bookings/:id',
    target: '[data-tour="case-message"]',
    caption:
      'Open Add Update and choose Paste A Message to attach a solicitor’s message to this booking for Mortar AI to read.'
  },
  {
    label: 'Review Reading',
    route: '/bookings/:id',
    target: '[data-tour="case-review-reading"]',
    opens: 'timeline',
    needsReading: true,
    caption:
      'Open Review Reading to check the proposal against the solicitor’s message and enter the Appointment Date if prompted. Choose Confirm to record the update.'
  },
  {
    label: 'Copy Message',
    route: '/bookings/:id',
    target: '[data-tour="case-copy-message"]',
    caption:
      'Open Copy Message for a follow-up draft. Choose English or Bahasa Malaysia, then Copy to put it on your clipboard.'
  },
  {
    label: 'Booking Journey',
    route: '/bookings/:id',
    target: '[data-tour="case-journey"]',
    caption: 'Open Booking Journey, then choose SPA Signed to check the signing details recorded so far.'
  },
  {
    label: 'Timeline',
    route: '/bookings/:id',
    target: '[data-tour="case-timeline"]',
    caption: 'Open Timeline to scan recent messages, readings and updates. Choose View History to see the full record.'
  },
  {
    label: 'Upload Document',
    route: '/documents/upload',
    target: '[data-tour="upload-drop"]',
    caption: 'Use Choose A File to upload a signing document. Check the suggested booking before attaching the file.'
  },
  {
    label: 'Bookings Search',
    route: '/bookings',
    target: '[data-tour="bookings-search"]',
    caption: 'Type a unit, buyer name or booking ID in Search to narrow the bookings list.'
  },
  {
    label: 'Booking Filters',
    route: '/bookings',
    target: '[data-tour="booking-filters"]',
    caption: 'Open Stage and choose Loan Approved to see bookings at that stage.'
  },
  {
    label: 'Who Holds Each Booking',
    route: '/bookings',
    target: '[data-tour="booking-holder"]',
    caption: 'Choose Solicitor under Who Holds Each Booking to see bookings waiting on a solicitor.'
  },
  {
    label: 'What Works',
    route: '/what-works',
    target: '[data-tour="what-works-samples"]',
    caption: 'Choose Sample 1 or Sample 2 to see Mortar test a next step, then keep it or drop it.'
  },
  {
    label: 'Ask Mortar AI',
    route: '/chase',
    target: '[data-tour="ask-mortar"]',
    caption:
      'Open Ask Mortar AI and ask “Which bookings on this page are waiting for a signing date?” The answer uses the bookings you can open.'
  }
]
