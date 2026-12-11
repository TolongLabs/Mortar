/** The step shape and the steps more than one role's tour reuses. */
export type TourStep = { label: string; route: string; target: string; caption: string; needsClick?: boolean }

export const overview: TourStep = {
  label: 'Overview',
  route: '/chase',
  target: '[data-tour="today-header"]',
  caption: 'Overview opens on your day. Open My Queue takes you to the bookings that wait on you.'
}

export const myQueue: TourStep = {
  label: 'My Queue',
  route: '/chase',
  target: '[data-tour="today-card"]',
  caption: 'Each row in My Queue names what blocks the booking and how long it has waited. Open a row to see its case.'
}

export const nextStep: TourStep = {
  label: 'Next Step',
  route: '/bookings/:id',
  target: '[data-tour="case-status"]',
  caption: 'Next Step names the move and who makes it. Add Task turns it into a task.'
}

export const addUpdate: TourStep = {
  label: 'Add Update',
  route: '/bookings/:id',
  target: '[data-tour="case-message"]',
  caption:
    "Add Update, then Paste A Message, lets Mortar AI read a banker's message. Nothing is recorded until you confirm it."
}

export const salesChart: TourStep = {
  label: 'Sales Chart',
  route: '/sales-chart',
  target: '[data-tour="sales-chart-header"]',
  caption: 'Sales Chart shows every unit by how far its booking has got. Click a unit for its overview, then Open Case.'
}

export const add: TourStep = {
  label: 'Add',
  route: '/chase',
  target: '[data-tour="add-menu"]',
  caption: 'Add holds Paste A Message, Upload Document, New Booking and Import A Sheet.'
}

export const askAI: TourStep = {
  label: 'Ask AI',
  route: '/chase',
  target: '[data-tour="ask-mortar"]',
  caption: 'Ask AI answers questions about the bookings your profile can open.'
}
