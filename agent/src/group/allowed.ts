import { renameSync, writeFileSync } from 'node:fs'
import type { Group } from './config.js'

/** Who the bridge passes on (docs/trd/agent.md#bridge). Real ids, so only its owner may read it. */
export function writeAllowed(file: string, groups: readonly Group[]): void {
  const next = `${file}.next`
  const senders = [...new Set(groups.flatMap((group) => group.members.flatMap((member) => member.ids)))]
  writeFileSync(next, JSON.stringify({ groups: groups.map((group) => group.id), senders }), { mode: 0o600 })
  renameSync(next, file)
}
