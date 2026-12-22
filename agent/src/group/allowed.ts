import { chmodSync, renameSync, writeFileSync } from 'node:fs'
import type { Group } from './config.js'

/** Who the bridge passes on (docs/trd/agent.md#bridge). Real ids, so only its owner may read it. */
export function writeAllowed(file: string, groups: readonly Group[]): void {
  const next = `${file}.next`
  writeFileSync(
    next,
    JSON.stringify({ groups: groups.map(({ id, members }) => ({ id, senders: members.flatMap(({ ids }) => ids) })) }),
    { mode: 0o600 }
  )
  chmodSync(next, 0o600)
  renameSync(next, file)
}
