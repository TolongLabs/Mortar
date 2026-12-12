import type { TourStep } from './shared'

export const loanAdminSteps: TourStep[] = [
  {
    label: 'My Queue',
    route: '/chase',
    target: '[data-tour="today-card"]',
    caption:
      'This is the first booking in My Queue, with what blocks it. Choose it to preview what is holding up the loan.'
  },
  {
    label: 'Row Actions',
    route: '/chase',
    target: '[data-tour="today-actions"]',
    caption: 'Tick one row, then choose Open Case to preview it. Use Clear Selection to reset the selection.'
  },
  {
    label: 'Quick View',
    route: '/chase',
    target: '[data-tour="today-quick-view"]',
    caption: 'Choose a booking row to open Quick View. Choose Open Full Case to see the loan history and updates.'
  },
  {
    label: 'All Actions Filters',
    route: '/chase?view=all',
    target: '[data-tour="all-actions-filters"]',
    caption: 'Choose a Risk level or Desk to narrow the queue. Choose All Risk or All Desks to widen it again.'
  },
  {
    label: 'All Actions List',
    route: '/chase?view=all',
    target: '[data-tour="all-actions-list"]',
    caption:
      'Open a row to preview its booking, or select rows and choose Create Tasks to put the follow-ups on your task list.'
  },
  {
    label: 'Next Step',
    route: '/bookings/:id',
    target: '[data-tour="case-status"]',
    caption: 'Read Waiting On to see what is holding up the loan. Choose What To Do for guidance on the Next Step.'
  },
  {
    label: 'Add Update',
    route: '/bookings/:id',
    target: '[data-tour="case-message"]',
    caption:
      'Open Add Update and choose Paste A Message to attach a banker’s message to this booking for Mortar AI to read.'
  },
  {
    label: 'Review Reading',
    route: '/bookings/:id',
    target: '[data-tour="case-review-reading"]',
    needsReading: true,
    caption:
      'Open Review Reading and check the proposal against the banker’s message. Choose Confirm to record it, Dispute to flag it for review, or Dismiss to discard it.'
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
    caption:
      'In Booking Journey, choose Loan Submitted or Loan Approved to check which banks the booking went to and what they decided.'
  },
  {
    label: 'Timeline',
    route: '/bookings/:id',
    target: '[data-tour="case-timeline"]',
    caption: 'Scan Timeline for recent messages, readings and updates. Choose View History to see the full record.'
  },
  {
    label: 'Record A Second Bank',
    route: '/bookings/:id',
    target: '[data-tour="case-record-update"]',
    caption:
      'After sending the loan to a second bank, open Record An Update and choose Submitted To A Bank. Enter Bank and Banker, then choose Record Update to log the new application.'
  },
  {
    label: 'Upload Document',
    route: '/documents/upload',
    target: '[data-tour="upload-drop"]',
    caption: 'Use Choose A File to upload a bank letter. Check the suggested booking before attaching the file.'
  },
  {
    label: 'Bookings Search',
    route: '/bookings',
    target: '[data-tour="bookings-search"]',
    caption:
      'Enter a unit, buyer name or booking ID in Search. Use Stage, Risk or Waiting On to narrow the results further.'
  },
  {
    label: 'Who Holds Each Booking',
    route: '/bookings',
    target: '[data-tour="booking-holder"]',
    caption: 'Choose Bank under Who Holds Each Booking to see bookings waiting on a bank.'
  },
  {
    label: 'Pick A Unit',
    route: '/sales-chart',
    target: '[data-tour="sales-chart-unit"]',
    caption:
      'Select a unit in Sales Chart to open its overview. Choose Open Case when available to preview the booking.'
  },
  {
    label: 'Building Or Grid',
    route: '/sales-chart',
    target: '[data-tour="sales-chart-view"]',
    caption:
      'Choose Building to see units in 3D or Grid to scan by floor. Select a unit in either view to open its overview.'
  },
  {
    label: 'Ask Mortar AI',
    route: '/chase',
    target: '[data-tour="ask-mortar"]',
    caption:
      'Open Ask Mortar AI and ask “Which loans on this page are waiting for documents?” The answer uses the bookings you can open.'
  }
]
