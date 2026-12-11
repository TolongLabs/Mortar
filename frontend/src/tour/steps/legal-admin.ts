import type { TourStep } from './shared'

export const legalAdminSteps: TourStep[] = [
  {
    label: 'Overview',
    route: '/chase',
    target: '[data-tour="today-header"]',
    caption: 'Overview opens on your day. Open My Queue shows the SPA signings that need your move.'
  },
  {
    label: 'Sidebar',
    route: '/chase',
    target: '[data-tour="sidebar-nav"]',
    caption:
      'Sidebar holds Overview, Legal and Bookings for Legal Admin. Forecast and Sales Chart sit under More in the Profile Menu.'
  },
  {
    label: 'Legal',
    route: '/legal',
    target: '[data-tour="legal-header"]',
    caption:
      'Legal lists bookings between an approved loan and a signed SPA. Book An SPA Signing jumps to the first case that needs a date.'
  },
  {
    label: 'No Appointment Yet',
    route: '/legal',
    target: '[data-tour="legal-no-appointment"]',
    caption:
      'No Appointment Yet lists approved loans with no signing date. To set one, select its row and choose Record Appointment on the island.'
  },
  {
    label: 'Appointment Set',
    route: '/legal',
    target: '[data-tour="legal-appointment-set"]',
    caption:
      'Appointment Set, Not Signed lists bookings with a signing date. Select a row, then choose Record Signing or Reschedule on the island.'
  },
  {
    label: 'Panel Load',
    route: '/legal',
    target: '[data-tour="legal-panel-load"]',
    caption:
      'Panel Load groups waiting bookings by panel law firm. It shows load, not performance, so use it to spread work fairly.'
  },
  {
    label: 'Next Step',
    route: '/bookings/:id',
    target: '[data-tour="case-status"]',
    caption:
      'Next Step names the move, who owns it, and who it waits on. Add Task turns that move into a task for the owner.'
  },
  {
    label: 'Add Update',
    route: '/bookings/:id',
    target: '[data-tour="case-message"]',
    caption:
      'Add Update opens Paste A Message and Upload Document for this case. Paste a message and confirm the reading before anything is recorded.'
  },
  {
    label: 'Mortar AI Suggests',
    route: '/bookings/:id',
    target: '[data-tour="case-ai-suggests"]',
    caption:
      'Mortar AI Suggests shows what Mortar AI read from a message or document. Use Confirm, Dispute or Dismiss, as nothing changes until you confirm.'
  },
  {
    label: 'Booking Journey',
    route: '/bookings/:id',
    target: '[data-tour="case-journey"]',
    caption:
      'Booking Journey shows Booked to SPA Signed, stage by stage. Select a stage to see its dates and who recorded them.'
  },
  {
    label: 'Timeline',
    route: '/bookings/:id',
    target: '[data-tour="case-timeline"]',
    caption:
      'Timeline lists messages, updates and readings for this case in date order. View History opens the full record behind it.'
  },
  {
    label: 'Bookings',
    route: '/bookings',
    target: '[data-tour="booking-holder"]',
    caption:
      'Who Holds Each Booking shows Buyer, Bank, Solicitor, Signed and Us. Select a holder to filter the bookings below.'
  },
  {
    label: 'Upload Document',
    route: '/documents/upload',
    target: '[data-tour="upload-drop"]',
    caption:
      'Upload Document reads a PDF, JPG, PNG or Word file and matches it to a booking you can open. Use Choose A File, or drop the file in.'
  },
  {
    label: 'Add',
    route: '/chase',
    target: '[data-tour="add-menu"]',
    caption:
      'Add holds Paste A Message and Upload Document for Legal Admin. Use it to add a message or a document to a case.'
  },
  {
    label: 'Ask Mortar AI',
    route: '/chase',
    target: '[data-tour="ask-mortar"]',
    caption:
      'Ask AI opens Ask Mortar AI, which answers from bookings your profile can open. It never changes a booking.'
  },
  {
    label: 'Notifications',
    route: '/chase',
    target: '[data-tour="notifications"]',
    caption: 'Notifications opens alerts for cases in your scope. Use Clear All to remove the list.'
  },
  {
    label: 'Profile Menu',
    route: '/chase',
    target: '[data-tour="profile-menu"]',
    caption:
      'Profile Menu shows Signed In As, Switch Profile and Sign Out for this profile. Its More list holds Forecast, Sales Chart and Settings.'
  },
  {
    label: 'Sales Chart',
    route: '/sales-chart',
    target: '[data-tour="sales-chart-header"]',
    caption:
      'Sales Chart shows every unit by booking stage. Select a unit and its overview opens, with Open Case when you can open that booking.'
  }
]
