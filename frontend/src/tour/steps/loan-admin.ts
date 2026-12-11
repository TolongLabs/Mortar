import { overview, myQueue, nextStep, addUpdate, add, askAI, type TourStep } from './shared'

export const loanAdminSteps: TourStep[] = [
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
]
