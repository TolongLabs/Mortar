import type { TourStep } from './shared'

export const managerSteps: TourStep[] = [
  {
    label: 'Suggested',
    route: '/chase',
    target: '[data-tour="overview-suggested"]',
    caption:
      'In Suggested, check who owns the next move. Choose Send Follow-Up to notify that person or Dismiss to clear the suggestion.'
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
    caption: 'In Decisions For You, select overdue bookings and choose Request Follow-Up to notify their owners.'
  },
  {
    label: 'Desk By Desk',
    route: '/team',
    target: '[data-tour="team-person"]',
    caption:
      'Compare Stalled and Overdue in Desk By Desk. Choose a Person to open Bookings filtered to that follow-up owner.'
  },
  {
    label: 'What To Change',
    route: '/forecast',
    target: '[data-tour="forecast-what-to-change"]',
    caption:
      'Check Eligible Now under What To Change for bookings that could go to a second bank. Choose a listed unit to open its case.'
  },
  {
    label: 'Copy Weekly Summary',
    route: '/forecast',
    target: '[data-tour="forecast-copy-summary"]',
    caption: 'Choose Copy Weekly Summary to put the forecast on your clipboard so you can share it with your team.'
  },
  {
    label: 'Detailed Reports',
    route: '/forecast',
    target: '[data-tour="forecast-reports"]',
    caption:
      'Expand Detailed Reports to see Signing Outlook, Where Bookings Are Waiting, Conversion And Turnaround, and Lost Bookings.'
  },
  {
    label: 'Pick A Unit',
    route: '/sales-chart',
    target: '[data-tour="sales-chart-unit"]',
    caption:
      'Select a unit in Sales Chart to open its overview. Choose Open Case when available to preview the booking.'
  },
  {
    label: 'Next Step',
    route: '/bookings/:id',
    target: '[data-tour="case-status"]',
    caption: 'Check Waiting On and who owns the Next Step. Choose What To Do for guidance on moving the case forward.'
  },
  {
    label: 'Review Reading',
    route: '/bookings/:id',
    target: '[data-tour="case-review-reading"]',
    opens: 'timeline',
    needsReading: true,
    caption:
      'Open Review Reading and compare the proposal with the original message. Choose Confirm to record it, Dispute to flag it for review, or Dismiss to discard it.'
  },
  {
    label: 'No Appointment Yet',
    route: '/legal',
    target: '[data-tour="legal-no-appointment"]',
    caption: 'Select a booking in No Appointment Yet, then choose Record Appointment to enter its SPA signing date.'
  },
  {
    label: 'Add Bookings',
    route: '/import',
    target: '[data-tour="import-choose-file"]',
    caption: 'Use Choose A File to load an XLSX or CSV. Mortar shows the rows for review before you add them.'
  },
  {
    label: 'Project Name',
    route: '/settings',
    target: '[data-tour="settings-project-name"]',
    caption: 'Edit Project Name to change the name used across the project.'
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
      'Open Ask Mortar AI and ask “Which cases on this page are overdue?” The answer uses the bookings you can open.'
  }
]
