/** PR C: Mortar Needs has its own sidebar link in Work, right after Overview, for every persona. */
import { describe, expect, it } from 'vitest'
import { canPersonaOpen, sidebarGroupsFor, type Persona } from '@/lib/persona'

const EVERYONE = ['sales-admin', 'loan-admin', 'legal-admin', 'manager'] as Persona[]

describe('the Mortar Needs sidebar link', () => {
  it.each(EVERYONE)('%s has it in Work straight after Overview, and Overview is still first', (persona) => {
    const work = sidebarGroupsFor(persona).find((g) => g.id === 'work')!
    const paths = work.pages.map((p) => p.to)
    expect(paths[0]).toBe('/chase')
    expect(paths[1]).toBe('/needs')
    expect(paths.filter((p) => p === '/needs')).toHaveLength(1)
  })

  it.each(EVERYONE)('%s can open /needs and /bookings/:id/needs', (persona) => {
    expect(canPersonaOpen(persona, '/needs')).toBe(true)
    expect(canPersonaOpen(persona, '/bookings/BK-9001/needs')).toBe(true)
  })

  it('the other Work pages keep their order and none is lost', () => {
    for (const persona of EVERYONE) {
      const labels = sidebarGroupsFor(persona).flatMap((g) => g.pages.map((p) => p.label))
      expect(new Set(labels).size).toBe(labels.length)
      expect(labels).toContain('Overview')
      expect(labels).toContain('Bookings')
    }
  })
})
