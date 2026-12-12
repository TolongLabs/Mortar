import type { TourStep } from './shared'

export const salesAdminSteps: TourStep[] = [
  {
    label: 'My Queue',
    route: '/chase',
    target: '[data-tour="today-card"]',
    caption: 'Scan My Queue for the unit, buyer and blocker. Choose a row to preview the booking.'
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
    caption: 'Choose a booking row to open Quick View. Choose Open Full Case for its updates and history.'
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
    caption: 'Scan Booking, Blocker and Next Step to choose a case. Open its row to preview the details.'
  },
  {
    label: 'Next Step',
    route: '/bookings/:id',
    target: '[data-tour="case-status"]',
    caption: 'Read Waiting On to see the blocker. Choose Add Task, when available, to assign the Next Step.'
  },
  {
    label: 'Add Update',
    route: '/bookings/:id',
    target: '[data-tour="case-message"]',
    caption: 'Open Add Update and choose Paste A Message to attach a message to this booking for Mortar AI to read.'
  },
  {
    label: 'Review Reading',
    route: '/bookings/:id',
    target: '[data-tour="case-review-reading"]',
    needsReading: true,
    caption:
      'Open Review Reading and compare the proposal with the original message. Choose Confirm to record it, Dispute to flag it for review, or Dismiss to discard it.'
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
      'Check Booking Journey to see which stages are complete. Choose a stage to see the details recorded for it.'
  },
  {
    label: 'Timeline',
    route: '/bookings/:id',
    target: '[data-tour="case-timeline"]',
    caption: 'Scan Timeline for recent messages, readings and updates. Choose View History to see the full record.'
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
    caption: 'Choose Stage, Risk or Waiting On to show only bookings that match your filters.'
  },
  {
    label: 'Who Holds Each Booking',
    route: '/bookings',
    target: '[data-tour="booking-holder"]',
    caption:
      'Choose a holder under Who Holds Each Booking, such as Bank or Solicitor, to filter the list to that holder.'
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
    label: 'Add',
    route: '/chase',
    target: '[data-tour="add-menu"]',
    caption: 'Open Add and choose New Booking for a single booking or Import A Sheet to review several at once.'
  },
  {
    label: 'Ask Mortar AI',
    route: '/chase',
    target: '[data-tour="ask-mortar"]',
    caption:
      'Open Ask Mortar AI and ask “Which bookings need attention on this page?” The answer uses the bookings you can open.'
  }
]
