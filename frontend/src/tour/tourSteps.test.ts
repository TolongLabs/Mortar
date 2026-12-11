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

  it('gives every persona a deeper tour of at least 15 steps', () => {
    for (const { id } of PERSONAS) {
      expect(TOUR_STEPS[id].length).toBeGreaterThanOrEqual(15)
    }
  })

  it('points every step at a data-tour anchor', () => {
    for (const { id } of PERSONAS) {
      for (const step of TOUR_STEPS[id]) {
        expect(step.target).toMatch(/^\[data-tour="[^"]+"\]$/)
      }
    }
  })

  it('keeps every caption free of an em dash', () => {
    for (const { id } of PERSONAS) {
      for (const step of TOUR_STEPS[id]) {
        expect(step.caption).not.toContain(String.fromCharCode(8212))
      }
    }
  })

  it('keeps labels unique within a persona', () => {
    for (const { id } of PERSONAS) {
      const labels = TOUR_STEPS[id].map((step) => step.label)
      expect(new Set(labels).size).toBe(labels.length)
    }
  })
})
