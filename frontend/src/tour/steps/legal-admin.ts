import { overview, nextStep, askAI, type TourStep } from './shared'

export const legalAdminSteps: TourStep[] = [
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
]
