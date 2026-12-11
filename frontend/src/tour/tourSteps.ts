import type { Persona } from '@/lib/persona'

export type TourStep = { label: string; route: string; target: string; caption: string }

const overview: TourStep = {
  label: 'Overview',
  route: '/chase',
  target: '[data-tour="today-header"]',
  caption: 'Overview opens on your day. Open My Queue takes you to the bookings that wait on you.'
}

const myQueue: TourStep = {
  label: 'My Queue',
  route: '/chase',
  target: '[data-tour="today-card"]',
  caption: 'Each row in My Queue names what blocks the booking and how long it has waited. Open a row to see its case.'
}

const nextStep: TourStep = {
  label: 'Next Step',
  route: '/bookings/:id',
  target: '[data-tour="case-status"]',
  caption: 'Next Step names the move and who makes it. Add Task turns it into a task.'
}

const addUpdate: TourStep = {
  label: 'Add Update',
  route: '/bookings/:id',
  target: '[data-tour="case-message"]',
  caption:
    "Add Update, then Paste A Message, lets Mortar AI read a banker's message. Nothing is recorded until you confirm it."
}

const salesChart: TourStep = {
  label: 'Sales Chart',
  route: '/sales-chart',
  target: '[data-tour="sales-chart-header"]',
  caption: 'Sales Chart shows every unit by how far its booking has got. Click a unit for its overview, then Open Case.'
}

const add: TourStep = {
  label: 'Add',
  route: '/chase',
  target: '[data-tour="add-menu"]',
  caption: 'Add holds Paste A Message, Upload Document, New Booking and Import A Sheet.'
}

const askAI: TourStep = {
  label: 'Ask AI',
  route: '/chase',
  target: '[data-tour="ask-mortar"]',
  caption: 'Ask AI answers questions about the bookings your profile can open.'
}

export const TOUR_STEPS: Record<Persona, TourStep[]> = {
  'sales-admin': [
    overview,
    myQueue,
    nextStep,
    addUpdate,
    {
      label: 'Bookings',
      route: '/bookings',
      target: '[data-tour="booking-holder"]',
      caption: 'The holder strip filters bookings by the desk that holds them now.'
    },
    salesChart,
    add,
    askAI
  ],
  'loan-admin': [
    overview,
    myQueue,
    {
      label: 'Who Holds Each Booking',
      route: '/bookings',
      target: '[data-tour="booking-holder"]',
      caption: 'The holder strip opens on Bank. Choose another desk to narrow the list.'
    },
    nextStep,
    addUpdate,
    { ...add, caption: 'Add holds Paste A Message and Upload Document.' },
    askAI
  ],
  'legal-admin': [
    overview,
    {
      label: 'Legal Queue',
      route: '/legal',
      target: '[data-tour="legal-header"]',
      caption: 'Legal lists approved loans that wait for a signed SPA.'
    },
    {
      label: 'No Appointment Yet',
      route: '/legal',
      target: '[data-tour="legal-no-appointment"]',
      caption:
        'When a case is waiting for an SPA appointment, select its row and choose Record Appointment on the island. If none appears, continue to the next step.'
    },
    {
      label: 'Panel Load',
      route: '/legal',
      target: '[data-tour="legal-panel-load"]',
      caption: 'Panel Load shows how many waiting cases each panel firm holds.'
    },
    nextStep,
    askAI
  ],
  manager: [
    {
      ...overview,
      caption: 'Overview opens on Decisions For You: the cases on every desk that wait on you.'
    },
    {
      label: 'Team',
      route: '/team',
      target: '[data-tour="team-header"]',
      caption: "Team shows who owns each booking's next move, desk by desk, and where it is stuck."
    },
    salesChart,
    {
      label: 'Forecast',
      route: '/forecast',
      target: '[data-tour="forecast-hero"]',
      caption:
        'Forecast shows the 30-day SPA rate and what is expected to sign. Copy Weekly Summary copies it for your team.'
    },
    add,
    askAI
  ]
}
