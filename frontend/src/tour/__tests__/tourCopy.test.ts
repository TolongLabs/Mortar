import { describe, expect, it } from 'vitest'
import { TOUR_STEPS } from '@/tour/tourSteps'

describe('tour copy', () => {
  it('says a Sales Chart unit opens its overview, not its case', () => {
    const captions = Object.values(TOUR_STEPS)
      .flat()
      .filter((step) => step.route === '/sales-chart')
      .map((step) => step.caption)
    expect(captions.length).toBeGreaterThan(0)
    for (const caption of captions) {
      expect(caption).not.toMatch(/open its case/i)
      expect(caption).toMatch(/overview/i)
    }
  })

  it('directs legal staff to select the row and choose Record Appointment on the island', () => {
    const captions = TOUR_STEPS['legal-admin'].map((step) => step.caption)
    const noAppointmentStep = TOUR_STEPS['legal-admin'].find(
      (step) => step.target === '[data-tour="legal-no-appointment"]'
    )
    expect(noAppointmentStep?.caption).toMatch(/select its row and choose Record Appointment on the island/i)
    for (const caption of captions) {
      expect(caption).not.toMatch(/directly from its row/i)
    }
  })

  it('directs sales admin to tick cases and use the bar at the bottom, naming no removed button', () => {
    const captions = TOUR_STEPS['sales-admin'].map((step) => step.caption)
    const actionsStep = TOUR_STEPS['sales-admin'].find((step) => step.target === '[data-tour="today-actions"]')
    expect(actionsStep?.caption).toMatch(/tick the cases/i)
    expect(actionsStep?.caption).toMatch(/bar at the bottom/i)
    for (const caption of captions) {
      expect(caption).not.toMatch(/Create a task for the next move here/i)
    }
  })
})
