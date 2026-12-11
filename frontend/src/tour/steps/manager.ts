import type { TourStep } from './shared'

export const managerSteps: TourStep[] = [
  {
    label: 'Overview',
    route: '/chase',
    target: '[data-tour="today-header"]',
    caption:
      'Overview opens on Decisions For You, the cases across every desk that wait on you. Select cases, then choose Request Follow-Up.'
  },
  {
    label: 'Sidebar',
    route: '/chase',
    target: '[data-tour="sidebar-nav"]',
    caption: 'Sidebar holds Overview, Team, Forecast, Sales Chart, Bookings and Legal. Click a page name to open it.'
  },
  {
    label: 'Suggested',
    route: '/chase',
    target: '[data-tour="overview-suggested"]',
    caption:
      'Suggested asks a named person to make the next move on a case. Choose Send Follow-Up to send it, or Dismiss to skip it.'
  },
  {
    label: 'View All',
    route: '/chase',
    target: '[data-tour="overview-view-all"]',
    caption: 'View All opens the full list behind Decisions For You. Use it when the short queue is not enough.'
  },
  {
    label: 'All Actions List',
    route: '/chase?view=all',
    target: '[data-tour="all-actions-list"]',
    caption:
      'All Actions lists every Decisions For You case beyond its expected wait. Select cases, then choose Request Follow-Up.'
  },
  {
    label: 'All Actions Filters',
    route: '/chase?view=all',
    target: '[data-tour="all-actions-filters"]',
    caption:
      'Risk and Desk narrow the list by risk level or desk. Set either back to All Risk or All Desks to widen it again.'
  },
  {
    label: 'Team',
    route: '/team',
    target: '[data-tour="team-header"]',
    caption:
      'Team shows who owns each follow-up, desk by desk, with Stalled and Overdue counts. Use Request Follow-Up for stalled bookings.'
  },
  {
    label: 'Forecast',
    route: '/forecast',
    target: '[data-tour="forecast-hero"]',
    caption:
      'Forecast shows the 30-Day SPA Rate and the value expected by day 30. Read it before you share the weekly summary.'
  },
  {
    label: 'What To Change',
    route: '/forecast',
    target: '[data-tour="forecast-what-to-change"]',
    caption:
      'What To Change shows where one more action could turn a stalled booking into a signing. Open a listed unit to inspect it.'
  },
  {
    label: 'Copy Weekly Summary',
    route: '/forecast',
    target: '[data-tour="forecast-copy-summary"]',
    caption:
      'Copy Weekly Summary copies the forecast summary to the clipboard. Paste it for your team where they read updates.'
  },
  {
    label: 'Send Weekly Summary',
    route: '/forecast',
    target: '[data-tour="forecast-send-summary"]',
    caption: 'Send Weekly Summary sends the summary to the team channel. It appears only when a team channel is set up.'
  },
  {
    label: 'Detailed Reports',
    route: '/forecast',
    target: '[data-tour="forecast-reports"]',
    caption:
      'Detailed Reports expands to Signing Outlook, Where Bookings Are Waiting, Conversion And Turnaround and Lost Bookings. Pick a report to open it.'
  },
  {
    label: 'Sales Chart',
    route: '/sales-chart',
    target: '[data-tour="sales-chart-header"]',
    caption:
      'Sales Chart shows every unit by how far its booking has got. Click a unit to see its overview, then Open Case.'
  },
  {
    label: 'Building Or Grid',
    route: '/sales-chart',
    target: '[data-tour="sales-chart-view"]',
    caption:
      'Building shows units in 3D and Grid lists them as cells. Switch views here; clicking a unit still opens its overview.'
  },
  {
    label: 'Who Holds Each Booking',
    route: '/bookings',
    target: '[data-tour="booking-holder"]',
    caption:
      'Who Holds Each Booking shows whether Buyer, Bank, Solicitor, Signed or Us holds each case. Click a holder to filter the list.'
  },
  {
    label: 'Next Step',
    route: '/bookings/:id',
    target: '[data-tour="case-status"]',
    caption:
      'Next Step shows Waiting On, the next move and its owner. As Manager, use Request Follow-Up to chase that owner.'
  },
  {
    label: 'Legal',
    route: '/legal',
    target: '[data-tour="legal-header"]',
    caption:
      'Legal lists No Appointment Yet and Appointment Set, Not Signed bookings. Use Book An SPA Signing to jump to the first booking to book.'
  },
  {
    label: 'Add Bookings',
    route: '/import',
    target: '[data-tour="import-header"]',
    caption:
      'Add Bookings brings bookings in by Upload A Sheet or Demo Entry typing. Choose a tab, then follow its steps to add them.'
  },
  {
    label: 'Settings',
    route: '/settings',
    target: '[data-tour="settings-header"]',
    caption:
      'Settings holds the project layout and saves. As Manager, use Save Settings, Add Demo Data and Delete Demo Data here.'
  },
  {
    label: 'Add Menu',
    route: '/chase',
    target: '[data-tour="add-menu"]',
    caption:
      'Add holds Paste A Message, Upload Document, New Booking and Import A Sheet. Open Add, then pick the entry you need.'
  },
  {
    label: 'Ask Mortar AI',
    route: '/chase',
    target: '[data-tour="ask-mortar"]',
    caption:
      'Ask Mortar AI answers questions from Mortar bookings and never changes a booking. Open Ask AI, then type your question.'
  },
  {
    label: 'Notifications',
    route: '/chase',
    target: '[data-tour="notifications"]',
    caption:
      'Notifications opens the bell panel with updates for you. Open it, then dismiss single items or choose Clear All.'
  },
  {
    label: 'Profile Menu',
    route: '/chase',
    target: '[data-tour="profile-menu"]',
    caption:
      'Profile Menu shows Signed In As and lets you Switch Profile or Sign Out. Open it to change profile or sign out.'
  }
]
