import { overview, salesChart, add, askAI, type TourStep } from './shared'

export const managerSteps: TourStep[] = [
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
