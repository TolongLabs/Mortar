import { overview, myQueue, nextStep, addUpdate, salesChart, add, askAI, type TourStep } from './shared'

export const salesAdminSteps: TourStep[] = [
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
]
