/** Upload Document is reached from the Add menu for every persona, never from the sidebar (#253). */
import { describe, expect, it } from 'vitest'
import { PERSONA_PAGES, canPersonaOpen, pagesForPersona, type Persona } from '@/lib/persona'

const EVERYONE = ['sales-admin', 'loan-admin', 'legal-admin', 'manager'] as Persona[]

describe('Upload Document in the Add menu', () => {
  it.each(EVERYONE)('%s reaches it from the Add menu', (persona) => {
    const labels = pagesForPersona(persona, 'add').map((p) => p.label)
    expect(labels).toContain('Upload Document')
    expect(labels.indexOf('Upload Document')).toBe(0)
    expect(PERSONA_PAGES.find((p) => p.label === 'Upload Document')!.to).toBe('/documents/upload')
  })

  it('every persona can open it', () => {
    for (const persona of EVERYONE) {
      expect(canPersonaOpen(persona, '/documents/upload')).toBe(true)
    }
  })

  it('never puts it in the sidebar, where Overview stays first', () => {
    expect(pagesForPersona('legal-admin')[0]!.to).toBe('/chase')
    expect(pagesForPersona('loan-admin').map((p) => p.to)).not.toContain('/documents/upload')
  })
})
