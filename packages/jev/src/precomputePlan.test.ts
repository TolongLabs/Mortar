import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { JevCache, JevCacheEntry, JevKind } from '@mortar/core'
import { precomputeSteps } from './precomputePlan'
import { createJevService } from './service'
import { maskForAi } from '../../../server/src/documents/mask'

const fixture = JSON.parse(
  readFileSync(new URL('../../../server/fixtures/jev-cache.json', import.meta.url), 'utf8')
) as JevCacheEntry[]

/** Serves an exact-hash fixture entry only, as the live cache does for a fresh answer. */
const fixtureCache: JevCache = {
  get<T>(kind: JevKind, subjectId: string, inputHash: string) {
    const entry = fixture.find((e) => e.kind === kind && e.subjectId === subjectId && e.inputHash === inputHash)
    return Promise.resolve(entry ? { answer: entry.answer as T, stale: false } : null)
  },
  put: () => Promise.resolve()
}

describe('server/fixtures/jev-cache.json', () => {
  it('holds an exact-hash answer for every call the demo dataset makes', async () => {
    const missed: string[] = []
    for (const step of precomputeSteps(createJevService({ mask: maskForAi, cache: fixtureCache }))) {
      const result = await step.run()
      if (result.meta.source !== 'cache') missed.push(step.label)
    }
    expect(missed).toEqual([])
  })

  it('keeps its entry shape and holds one entry per call, no fewer', () => {
    const steps = precomputeSteps(createJevService({ mask: maskForAi, cache: fixtureCache }))
    for (const kind of ['extract', 'signals', 'next_action', 'playbooks'] as const) {
      const entries = fixture.filter((e) => e.kind === kind)
      expect(entries.length).toBeGreaterThanOrEqual(steps.filter((s) => s.kind === kind).length)
    }
    for (const entry of fixture) {
      expect(Object.keys(entry).sort()).toEqual(['answer', 'inputHash', 'kind', 'latencyMs', 'subjectId'])
    }
  })
})
