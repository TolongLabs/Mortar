import { describe, expect, it } from 'vitest'
import { isAgentWording, laneOf, pathsIn } from './agent-lane'

const WORDS = ['agent/prompts/mortar.md', 'agent/prompts/mortar-internal.md', 'agent/characters/mortar/lines.yml']

describe('laneOf', () => {
  it('runs nothing of the agent for a change elsewhere', () => {
    expect(laneOf(['frontend/src/App.tsx', 'docs/agent/notes.md', 'scripts/agent-lane.ts'])).toBe('none')
  })

  it('runs the short lane only when every agent file is wording', () => {
    expect(laneOf(WORDS)).toBe('wording')
    expect(laneOf([...WORDS, 'docs/PRD.md'])).toBe('wording')
    expect(laneOf([...WORDS, 'agent/src/group/gateway.ts'])).toBe('full')
  })

  it('runs everything when code moves into a wording file, or the workflow changes', () => {
    expect(laneOf(['agent/src/agent/guard.ts', 'agent/prompts/mortar.md'])).toBe('full')
    expect(laneOf(['.github/workflows/agent.yml'])).toBe('full')
  })
})

describe('pathsIn', () => {
  it('keeps a name that is not ASCII, so an agent file is never missed', () => {
    expect(laneOf(pathsIn('agent/src/\u00e9.ts\0agent/prompts/mortar.md\0'))).toBe('full')
  })
})

describe('isAgentWording', () => {
  it('covers the prompts and the card, and no other file', () => {
    for (const file of WORDS) expect(isAgentWording(file)).toBe(true)
    for (const file of [
      'agent/prompts/harness.md',
      'agent/prompts/mortar.md.ts',
      'agent/characters/example/card.yml',
      'agent/characters/mortar/x/card.yml',
      'agent/characters/mortar/run.js',
      'prompts/mortar.md'
    ]) {
      expect(isAgentWording(file)).toBe(false)
    }
  })
})
