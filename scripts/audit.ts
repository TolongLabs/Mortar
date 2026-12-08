// Fails on any high or critical advisory not in IGNORED, and on any IGNORED
// advisory the audit no longer reports so upstream fixes force entries out.
import { spawnSync } from 'node:child_process'

export type Ignored = { id: string; reason: string; issue: number }

type Advisory = { url: string; title: string; severity: string }
export type AuditReport = Record<string, Advisory[]>

export const IGNORED: Ignored[] = [
  { id: 'GHSA-5gmw-xhrv-c9v3', reason: 'tinypool 1.x under Vitest 3: test runner only, never shipped', issue: 196 },
  { id: 'GHSA-85c8-ppgw-ccpr', reason: 'tinypool 1.x under Vitest 3: test runner only, never shipped', issue: 196 }
]

const BLOCKING = new Set(['high', 'critical'])

const idOf = (advisory: Advisory) => advisory.url.slice(advisory.url.lastIndexOf('/') + 1)

export function checkAudit(report: AuditReport, ignored: Ignored[]) {
  const skip = new Set(ignored.map((entry) => entry.id))
  const reported = new Set<string>()
  const unignored: string[] = []
  for (const [name, advisories] of Object.entries(report)) {
    for (const advisory of advisories) {
      const id = idOf(advisory)
      reported.add(id)
      if (BLOCKING.has(advisory.severity) && !skip.has(id)) {
        unignored.push(`${name} ${id} (${advisory.severity}): ${advisory.title}`)
      }
    }
  }
  const stale = ignored.filter((entry) => !reported.has(entry.id)).map((entry) => `${entry.id} (#${entry.issue})`)
  return { unignored, stale }
}

function main(): void {
  const run = spawnSync('bun', ['audit', '--json'], { encoding: 'utf8' })
  if (run.error || !run.stdout?.trim()) {
    console.error(`bun audit failed (exit ${run.status}):\n${run.error?.message ?? ''}${run.stderr ?? ''}`)
    process.exit(1)
  }
  let report: AuditReport
  try {
    report = JSON.parse(run.stdout) as AuditReport
  } catch {
    console.error(`bun audit did not print JSON (exit ${run.status}):\n${run.stdout}${run.stderr}`)
    process.exit(1)
  }
  const { unignored, stale } = checkAudit(report, IGNORED)
  for (const line of unignored) console.error(`Not ignored: ${line}`)
  for (const line of stale) console.error(`No longer reported, remove it from scripts/audit.ts: ${line}`)
  if (unignored.length || stale.length) process.exit(1)
  console.log(`audit: no high or critical advisory outside the ${IGNORED.length} ignored in scripts/audit.ts`)
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/audit.ts')) main()
