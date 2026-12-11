import type { TourStep } from './shared'

export const loanAdminSteps: TourStep[] = [
  {
    label: 'Overview',
    route: '/chase',
    target: '[data-tour="today-header"]',
    caption:
      'Overview shows the figures and queue for Loan Admin. Choose Open My Queue to see every booking waiting on you.'
  },
  {
    label: 'Sidebar',
    route: '/chase',
    target: '[data-tour="sidebar-nav"]',
    caption:
      'The sidebar holds Overview, Bookings and Sales Chart for Loan Admin. Select a page name there to move to that page.'
  },
  {
    label: 'My Queue',
    route: '/chase',
    target: '[data-tour="today-card"]',
    caption:
      'Each row names a Booking, its Blocker and its Status. Open a row to see why the loan waits and what happens next.'
  },
  {
    label: 'Row Actions',
    route: '/chase',
    target: '[data-tour="today-actions"]',
    caption: 'Tick the row box to select that booking. Selected rows stay together for the next action you choose.'
  },
  {
    label: 'Suggested',
    route: '/chase',
    target: '[data-tour="overview-suggested"]',
    caption:
      'Suggested shows a Mortar AI Suggests card for you to check. Choose Review Reading or Confirm to act, or Dismiss to skip it.'
  },
  {
    label: 'Open Tasks',
    route: '/chase',
    target: '[data-tour="open-tasks"]',
    caption:
      'This is My Queue, the full list behind that first row. Scan every row here, then open the case you work on first.'
  },
  {
    label: 'View All',
    route: '/chase',
    target: '[data-tour="overview-view-all"]',
    caption:
      'View All opens the full action list. Use it when My Queue shows more bookings than you can work through here.'
  },
  {
    label: 'All Actions List',
    route: '/chase?view=all',
    target: '[data-tour="all-actions-list"]',
    caption:
      'Booking, Blocker and Next Step label each row in All Actions. Open a row, or select rows and choose Create Tasks.'
  },
  {
    label: 'Bookings Holder',
    route: '/bookings',
    target: '[data-tour="booking-holder"]',
    caption:
      'Who Holds Each Booking opens on Bank for Loan Admin. Click a holder to filter the bookings below to that desk.'
  },
  {
    label: 'Bookings Search',
    route: '/bookings',
    target: '[data-tour="bookings-search"]',
    caption: 'Search filters this bookings list as you type. Clear the search to show every booking again.'
  },
  {
    label: 'Next Step',
    route: '/bookings/:id',
    target: '[data-tour="case-status"]',
    caption: 'Next Step names Waiting On, the next move and who owns it. Choose Add Task to turn that move into a task.'
  },
  {
    label: 'Add Update',
    route: '/bookings/:id',
    target: '[data-tour="case-message"]',
    caption:
      'Add Update opens Paste A Message and Upload Document for this case. Paste a banker message, then check Mortar AI Suggests before anything is recorded.'
  },
  {
    label: 'Copy Message',
    route: '/bookings/:id',
    target: '[data-tour="case-copy-message"]',
    caption:
      'Copy Message prepares a message in English or Bahasa Malaysia. Open it, choose a language, then choose Copy.'
  },
  {
    label: 'Mortar AI Suggests',
    route: '/bookings/:id',
    target: '[data-tour="case-review-reading"]',
    caption:
      'Review Reading opens what Mortar AI read in a message, under Mortar AI Suggests. Confirm records it, or Dismiss throws it away.'
  },
  {
    label: 'Booking Journey',
    route: '/bookings/:id',
    target: '[data-tour="case-journey"]',
    caption:
      'Booking Journey shows Booked, Documents, Loan Submitted, Loan Approved and SPA Signed. Select a stop to see its dates.'
  },
  {
    label: 'Timeline',
    route: '/bookings/:id',
    target: '[data-tour="case-timeline"]',
    caption:
      'Timeline lists messages, updates and suggestions recorded on this case. Choose View History for the full record.'
  },
  {
    label: 'Upload Document',
    route: '/documents/upload',
    target: '[data-tour="upload-drop"]',
    caption:
      'Drop A File Here, Or Pick One accepts PDF, JPG, PNG or Word files up to 15 MB. Press Choose A File to upload a bank letter.'
  },
  {
    label: 'Add Menu',
    route: '/chase',
    target: '[data-tour="add-menu"]',
    caption:
      'Add holds Paste A Message and Upload Document for Loan Admin. Choose one to record a banker message or upload a document.'
  },
  {
    label: 'Ask Mortar AI',
    route: '/chase',
    target: '[data-tour="ask-mortar"]',
    caption:
      'Ask AI opens Ask Mortar AI for questions about bookings you can open. Ask in plain words, then check the answer against the case.'
  },
  {
    label: 'Notifications',
    route: '/chase',
    target: '[data-tour="notifications"]',
    caption:
      'Notifications shows alerts about your bookings. Open the bell, read each alert, then choose Clear All when done.'
  },
  {
    label: 'Profile Menu',
    route: '/chase',
    target: '[data-tour="profile-menu"]',
    caption:
      'Your profile menu shows Signed In As, Switch Profile and Sign Out. Use Switch Profile to change the demo profile you view as.'
  }
]
