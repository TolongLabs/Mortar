import { describe, expect, it } from 'vitest'
import { canPersonaOpen } from '@/lib/persona'
import { dayOf } from './story/practiceCopy'
import { CHAPTERS, TOUR_STEPS, chapterStart, flowsOn } from './story/script'

const words = (text: string) => text.split(/\s+/).filter(Boolean).length
const anchor = /\[data-tour="[^"]+"\]/

describe('the tour script', () => {
  it('tells one story in its chapters, in order, with every chapter used', () => {
    const order = TOUR_STEPS.map((step) => CHAPTERS.indexOf(step.chapter))
    expect(order.every((at, i) => i === 0 || at >= order[i - 1])).toBe(true)
    expect([...new Set(TOUR_STEPS.map((step) => step.chapter))]).toEqual([...CHAPTERS])
    expect(TOUR_STEPS[0].card).toBe('story')
    expect(TOUR_STEPS.at(-1)?.card).toBe('end')
  })

  it('opens every desk chapter by introducing its person', () => {
    for (const chapter of ['Sales', 'Loans', 'Legal', 'Manager'] as const) {
      const first = TOUR_STEPS[chapterStart(chapter)]
      expect(first.card, chapter).toBe('person')
      expect(first.title, chapter).toMatch(/^Meet /)
    }
  })

  it('keeps every step short enough to read at a glance', () => {
    for (const step of TOUR_STEPS) {
      expect(words(step.body), step.title).toBeLessThanOrEqual(45)
      expect(words(step.title), step.title).toBeLessThanOrEqual(6)
    }
  })

  it('gives every step its own title', () => {
    const titles = TOUR_STEPS.map((step) => step.title)
    expect(new Set(titles).size).toBe(titles.length)
  })

  it('writes no em dash, emoji or figure, since the page beside it shows the real figure', () => {
    for (const step of TOUR_STEPS) {
      const text = `${step.title} ${step.body}`
      expect(text, step.title).not.toContain(String.fromCharCode(8212))
      expect(text, step.title).not.toMatch(/\p{Extended_Pictographic}/u)
      expect(text.replace(/B-15-08|BK-9004|\bSPA\b/g, ''), step.title).not.toMatch(/\d/)
    }
  })

  it('explains SPA before any step leans on it', () => {
    const first = TOUR_STEPS.findIndex((step) => /\bSPA\b/.test(step.body))
    expect(TOUR_STEPS[first].body).toContain('the Sale and Purchase Agreement')
  })

  it('uses no word a newcomer would have to look up', () => {
    const jargon = /\b(persona|snapshot|provisional|stall(ed)?|jev|cohort|p-value|algorithm|dataset|pipeline|LO)\b/i
    for (const step of TOUR_STEPS) expect(`${step.title} ${step.body}`, step.title).not.toMatch(jargon)
  })

  it('lights only data-tour anchors, and only buttons its card can also press', () => {
    for (const step of TOUR_STEPS) {
      if (step.target) expect(step.target, step.title).toMatch(anchor)
      if (step.press) {
        expect(step.press.target, step.title).toMatch(anchor)
        expect(step.press.does.length, step.title).toBeGreaterThan(0)
      }
    }
  })

  it('shows every page to a person who may open it', () => {
    for (const step of TOUR_STEPS) {
      const path = step.route.split('?')[0]
      expect(canPersonaOpen(step.who.persona, path), `${step.title}: ${step.who.name} on ${path}`).toBe(true)
    }
  })

  it('never runs the story backwards in time', () => {
    const days = TOUR_STEPS.map((step) => dayOf(step.beat))
    expect(days.every((day, i) => i === 0 || day >= days[i - 1])).toBe(true)
  })

  it('walks through every part of Mortar a newcomer should see', () => {
    const pages = new Set(TOUR_STEPS.map((step) => step.route.split('?')[0].replace(/BK-\d+/, ':id')))
    for (const page of [
      '/chase',
      '/bookings/:id',
      '/bookings',
      '/documents/upload',
      '/legal',
      '/forecast',
      '/team',
      '/sales-chart',
      '/what-works',
      '/import',
      '/settings'
    ])
      expect(pages, page).toContain(page)
  })

  it('keeps the page only for the next step on the same screen, and never after it opened something', () => {
    const compare = TOUR_STEPS.findIndex((step) => step.title === 'Lim Stays')
    const secondSample = TOUR_STEPS.findIndex((step) => step.title === 'Now Everyone Knows Who To Chase')
    expect(flowsOn(compare - 1, compare)).toBe(true)
    expect(flowsOn(compare, compare + 1)).toBe(false)
    expect(flowsOn(secondSample - 1, secondSample)).toBe(true)
    expect(flowsOn(compare, compare - 1)).toBe(false)
    expect(flowsOn(chapterStart('Loans') - 1, chapterStart('Loans'))).toBe(false)
  })
})
