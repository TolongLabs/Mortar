/** The newest diagram and document of a thread reach the model, so a follow-up can change them. */
import { describe, expect, test } from 'bun:test'
import type { AssistantBlock } from '../blocks'
import { lastShown } from '../shown'

const node = (id: string, label: string) => ({
  id,
  label,
  note: null,
  shape: 'step' as const,
  state: null,
  lane: null,
  when: null,
  parent: null,
  x: null,
  y: null,
  bookingId: null
})
const diagram = (title: string): AssistantBlock => ({
  kind: 'diagram',
  form: 'flow',
  title,
  basis: 'general',
  lanes: [],
  axes: null,
  nodes: [node('n1', 'Book The Unit'), { ...node('n2', 'Loan Approved?'), shape: 'decision' }],
  edges: [{ from: 'n1', to: 'n2', label: null }],
  drawnAt: '2026-12-24T04:00:00Z'
})
const memo = (body: string): AssistantBlock => ({
  kind: 'document',
  form: 'memo',
  title: 'Handover',
  to: null,
  subject: null,
  body,
  drawnAt: '2026-12-24T04:00:00Z'
})

describe('lastShown', () => {
  test('gives the newest of each, whichever turn it is in, without the fields it does not use', () => {
    const said = lastShown([
      { blocks: [memo('Old words.'), diagram('Old Flow')] },
      { blocks: [diagram('New Flow')] },
      { blocks: [memo('New words.')] },
      { blocks: [] }
    ])
    expect(said).toContain('"title":"New Flow"')
    expect(said).toContain('{"id":"n1","label":"Book The Unit","shape":"step"}')
    expect(said).toContain('"edges":[{"from":"n1","to":"n2"}]')
    expect(said).toStartWith('A note from this app, which the person did not write')
    expect(said).toContain('New words.')
    expect(said).not.toContain('Old')
    expect(said).not.toContain('null')
  })

  test('says nothing when neither was shown', () => {
    expect(lastShown([{ blocks: [] }])).toBe('')
  })
})
