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

  it('points Sales Admin to Add Task on the case page', () => {
    const captions = TOUR_STEPS['sales-admin'].map((step) => step.caption)
    const actionsStep = TOUR_STEPS['sales-admin'].find((step) => step.target === '[data-tour="case-status"]')
    expect(actionsStep?.route).toBe('/bookings/:id')
    expect(actionsStep?.target).toBe('[data-tour="case-status"]')
    expect(actionsStep?.caption.trim().length).toBeGreaterThan(0)
    expect(actionsStep?.caption).toMatch(/\bAdd Task\b/)
    for (const caption of captions) {
      expect(caption).not.toMatch(/Create a task for the next move here/i)
    }
  })

  it('uses Overview copy without naming the previous page or its URL', () => {
    for (const { label, caption } of Object.values(TOUR_STEPS).flat()) {
      expect(label).not.toMatch(/\bToday\b|\/chase/i)
      expect(caption).not.toMatch(/\bToday\b|\/chase/i)
    }
  })
})
