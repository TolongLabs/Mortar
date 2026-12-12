import { describe, expect, it } from 'vitest'
import { PERSONAS } from '@/lib/persona'
import { TOUR_STEPS } from './tourSteps'

describe('tour steps', () => {
  it('provides a navigable tour with a target and caption for every persona', () => {
    for (const { id } of PERSONAS) {
      expect(TOUR_STEPS[id].length).toBeGreaterThan(0)
      for (const step of TOUR_STEPS[id]) {
        expect(step.route).toMatch(/^\//)
        expect(step.target).toMatch(/^\[data-tour=/)
        expect(step.caption.length).toBeGreaterThan(0)
      }
    }
  })

  it('keeps every tour between 14 and 18 steps', () => {
    for (const { id } of PERSONAS) {
      expect(TOUR_STEPS[id].length).toBeGreaterThanOrEqual(14)
      expect(TOUR_STEPS[id].length).toBeLessThanOrEqual(18)
    }
  })

  it('points every step at a data-tour anchor', () => {
    for (const { id } of PERSONAS) {
      for (const step of TOUR_STEPS[id]) {
        expect(step.target).toMatch(/^\[data-tour="[^"]+"\]$/)
      }
    }
  })

  it('keeps every caption free of em dashes and emoji', () => {
    for (const { id } of PERSONAS) {
      for (const step of TOUR_STEPS[id]) {
        expect(step.caption).not.toContain(String.fromCharCode(8212))
        expect(step.caption).not.toMatch(/\p{Extended_Pictographic}/u)
      }
    }
  })

  it('starts each role with its first function and ends with Ask Mortar AI', () => {
    const firstTarget = {
      'sales-admin': 'today-card',
      'loan-admin': 'today-card',
      'legal-admin': 'legal-no-appointment',
      manager: 'overview-suggested'
    }
    for (const { id } of PERSONAS) {
      const steps = TOUR_STEPS[id]
      expect(steps[0].target).toBe(`[data-tour="${firstTarget[id]}"]`)
      expect(steps.at(-1)?.target).toBe('[data-tour="ask-mortar"]')
      expect(steps.map((step) => step.target).join(' ')).not.toMatch(
        /today-header|sales-chart-header|team-header|legal-header|import-header|settings-header|forecast-hero|notifications|profile-menu/
      )
    }
  })

  it('keeps labels unique within a persona', () => {
    for (const { id } of PERSONAS) {
      const labels = TOUR_STEPS[id].map((step) => step.label)
      expect(new Set(labels).size).toBe(labels.length)
    }
  })
})
