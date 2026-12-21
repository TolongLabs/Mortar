/**
 * `bun run jev:precompute`: call Jev live for the canonical dataset and write
 * `server/fixtures/jev-cache.json` (`JevCacheEntry[]`), which the reset route
 * loads as `precomputed` answers. The calls are `precomputeSteps`. With
 * `JEV_PROXY_URL` set it calls the local model proxy; otherwise it calls
 * TypeSafe with `TYPESAFE_API_KEY`. It writes nothing when a call fails.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { JevCache, JevCacheEntry, JevKind } from '@mortar/core'
import { maskForAi } from '../../../server/src/documents/mask'
import { createJevService, createProxySystemOne } from '../src/index'
import { precomputeSteps } from '../src/precomputePlan'

const DEFAULT_PROXY_MODEL = 'gemini-3.5-flash-lite'
const LIVE_TIMEOUT_MS = 15000

const scriptDir = dirname(fileURLToPath(import.meta.url))
if (!process.env.TYPESAFE_API_KEY && !process.env.JEV_PROXY_URL) {
  try {
    for (const line of (await readFile(join(scriptDir, '..', '..', '..', '.env'), 'utf8')).split('\n')) {
      const match = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
      if (match && !(match[1] in process.env)) process.env[match[1]] = match[2]
    }
  } catch {
    // Fall through to the key check below.
  }
}
const apiKey = process.env.TYPESAFE_API_KEY
const proxyUrl = process.env.JEV_PROXY_URL
if (!apiKey && !proxyUrl) {
  console.error('jev:precompute needs TYPESAFE_API_KEY or JEV_PROXY_URL in the environment or .env')
  process.exit(1)
}
const proxyModel = process.env.JEV_PROXY_MODEL || DEFAULT_PROXY_MODEL
console.log(proxyUrl ? `jev:precompute: local proxy, model ${proxyModel}` : 'jev:precompute: TypeSafe API')

class CollectingCache implements JevCache {
  readonly entries: JevCacheEntry[] = []
  get<T>(): Promise<{ answer: T; stale: boolean } | null> {
    return Promise.resolve(null)
  }
  put<T>(kind: JevKind, subjectId: string, inputHash: string, answer: T, latencyMs: number): Promise<void> {
    this.entries.push({ kind, subjectId, inputHash, answer, latencyMs })
    return Promise.resolve()
  }
}

const cache = new CollectingCache()
const jev = proxyUrl
  ? createJevService({
      cache,
      mask: maskForAi,
      client: createProxySystemOne({ url: proxyUrl, apiKey: process.env.JEV_PROXY_KEY ?? '', model: proxyModel })
    })
  : createJevService({ cache, apiKey, timeoutMs: LIVE_TIMEOUT_MS, mask: maskForAi })

const missed: string[] = []
for (const step of precomputeSteps(jev)) {
  const before = cache.entries.length
  let result = await step.run()
  // One more try: a proxy call now and then returns an answer that does not parse.
  if (result.meta.source !== 'live') result = await step.run()
  if (result.meta.source !== 'live') missed.push(step.label)
  const entry = cache.entries[before]
  console.log(`${step.label} → ${result.meta.source} ${entry ? entry.latencyMs : '?'}ms`)
}

if (missed.length > 0) {
  console.error(`no live answer for ${missed.join(', ')}; the cache file is left as it was`)
  process.exit(1)
}

const outPath = join(scriptDir, '..', '..', '..', 'server', 'fixtures', 'jev-cache.json')
await mkdir(dirname(outPath), { recursive: true })
await writeFile(outPath, `${JSON.stringify(cache.entries, null, 2)}\n`)

console.log(`wrote ${cache.entries.length} entries to ${relative(process.cwd(), outPath)}`)
