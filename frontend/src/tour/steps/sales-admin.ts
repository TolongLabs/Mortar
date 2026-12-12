import type { TourStep } from './shared'

export const salesAdminSteps: TourStep[] = [
  {
    label: 'Overview',
    route: '/chase',
    target: '[data-tour="today-header"]',
    caption: 'Overview shows your day at a glance. Open My Queue jumps to the bookings waiting on you.'
  },
  {
    label: 'Sidebar',
    route: '/chase',
    target: '[data-tour="sidebar-nav"]',
    caption: 'Sidebar links to Overview, Bookings and Sales Chart. Pick a page to move there.'
  },
  {
    label: 'My Queue',
    route: '/chase',
    target: '[data-tour="today-card"]',
    caption: 'This row in My Queue is the first booking waiting on you. Open a row to view its case.'
  },
  {
    label: 'Row Actions',
    route: '/chase',
    target: '[data-tour="today-actions"]',
    caption: 'Tick the checkbox on a row to select it. Then use Open Case or Clear Selection below.'
  },
  {
    label: 'Suggested',
    route: '/chase',
    target: '[data-tour="overview-suggested"]',
    caption:
      'Suggested shows Mortar AI Suggests ideas for your bookings. Review Reading opens a reading, and Confirm or Dismiss decides it.'
  },
  {
    label: 'Full Queue',
    route: '/chase',
    target: '[data-tour="open-tasks"]',
    caption: 'My Queue holds the full list behind that first row. Work through every row here, then open a case.'
  },
  {
    label: 'View All',
    route: '/chase',
    target: '[data-tour="overview-view-all"]',
    caption: 'View All opens All Actions, the full list beyond My Queue. Use it when the queue is not enough.'
  },
  {
    label: 'All Actions List',
    route: '/chase?view=all',
    target: '[data-tour="all-actions-list"]',
    caption: 'Booking, Blocker and Next Step label each row in All Actions. Open a row for its details.'
  },
  {
    label: 'All Actions Filters',
    route: '/chase?view=all',
    target: '[data-tour="all-actions-filters"]',
    caption: 'Filter by Risk or Desk to narrow All Actions. Clear Filters resets the view.'
  },
  {
    label: 'Next Step',
    route: '/bookings/:id',
    target: '[data-tour="case-status"]',
    caption: 'Next Step names the next move and who makes it. Add Task creates that task for the owner.'
  },
  {
    label: 'Add Update',
    route: '/bookings/:id',
    target: '[data-tour="case-message"]',
    caption:
      'Add Update opens Paste A Message, Upload Document, New Booking and Import A Sheet. Nothing records until you confirm it.'
  },
  {
    label: 'Copy Message',
    route: '/bookings/:id',
    target: '[data-tour="case-copy-message"]',
    caption: 'Copy Message drafts a follow-up to the buyer or banker. Pick English or Bahasa Malaysia, then Copy.'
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
    caption: 'Booking Journey tracks Booked through SPA Signed. Select a stop to see its date and who recorded it.'
  },
  {
    label: 'Timeline',
    route: '/bookings/:id',
    target: '[data-tour="case-timeline"]',
    caption: 'Timeline lists every message, suggestion and Update on this case. Open View History for the full record.'
  },
  {
    label: 'Case Facts',
    route: '/bookings/:id',
    target: '[data-tour="case-facts"]',
    caption:
      'Case Facts holds Bank Applications, Documents, Financing Risk and Tasks. Expand a section to read its detail.'
  },
  {
    label: 'Who Holds Each Booking',
    route: '/bookings',
    target: '[data-tour="booking-holder"]',
    caption: 'Who Holds Each Booking filters by Buyer, Bank, Solicitor, Signed or Us. Select a holder card to filter.'
  },
  {
    label: 'Search',
    route: '/bookings',
    target: '[data-tour="bookings-search"]',
    caption: 'Search narrows the bookings list. Type a unit, buyer name or booking ID to filter rows.'
  },
  {
    label: 'Sales Chart',
    route: '/sales-chart',
    target: '[data-tour="sales-chart-header"]',
    caption: 'Sales Chart shows every unit and how far its booking has got. Select a unit to open its overview.'
  },
  {
    label: 'Building Or Grid',
    route: '/sales-chart',
    target: '[data-tour="sales-chart-view"]',
    caption: 'Switch between Building and Grid to view units. Select a unit in either view to open its overview.'
  },
  {
    label: 'Add',
    route: '/chase',
    target: '[data-tour="add-menu"]',
    caption: 'Add holds Paste A Message, Upload Document, New Booking and Import A Sheet. Pick one to start that job.'
  },
  {
    label: 'Ask Mortar AI',
    route: '/chase',
    target: '[data-tour="ask-mortar"]',
    caption: 'Ask AI opens Ask Mortar AI. Ask a question about the bookings you can open.'
  },
  {
    label: 'Notifications',
    route: '/chase',
    target: '[data-tour="notifications"]',
    caption: 'Notifications opens the bell list. Clear All removes every notification when the list is not empty.'
  },
  {
    label: 'Profile Menu',
    route: '/chase',
    target: '[data-tour="profile-menu"]',
    caption:
      'Profile menu holds Settings, Switch Profile and Sign Out. Light and Dark sit below the profile menu in the sidebar.'
  }
]
