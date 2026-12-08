/** B5: "Upload Document" sits in every persona's sidebar, directly under Bookings (design eyeball, Part B). */
import { describe, expect, it } from 'vitest'
import { PERSONA_PAGES, pagesForPersona, type Persona } from '@/lib/persona'

describe('Upload Document in the sidebar', () => {
  // The rail hoists a persona's own desk to the top, so "under Bookings" is read in the page table's order.
  it.each(['sales-admin', 'loan-admin', 'legal-admin', 'manager'] as Persona[])(
    '%s sees it right after Bookings',
    (persona) => {
      const labels = PERSONA_PAGES.filter((p) => p.personas.includes(persona)).map((p) => p.label)
      expect(labels).toContain('Upload Document')
      expect(labels.indexOf('Upload Document')).toBe(labels.indexOf('Bookings') + 1)
      expect(PERSONA_PAGES.find((p) => p.label === 'Upload Document')!.to).toBe('/documents/upload')
    }
  )

  it('every persona can open it', () => {
    for (const persona of ['sales-admin', 'loan-admin', 'legal-admin', 'manager'] as Persona[]) {
      expect(pagesForPersona(persona).map((p) => p.to)).toContain('/documents/upload')
    }
  })

  it("a persona's own desk is still first (the upload page is never a home)", () => {
    expect(pagesForPersona('legal-admin')[0]!.to).toBe('/legal')
    expect(pagesForPersona('loan-admin')[0]!.to).toBe('/bookings')
  })
})
