// Picks how much of the agent's own CI a change needs (.github/workflows/agent.yml).
//
//   git diff --name-only --no-renames -z <base> <head> | bun scripts/agent-lane.ts

import { existsSync, readFileSync } from 'node:fs'

// The files a teammate edits on the GitHub website, with no issue and no header.
const WORDING = /^agent\/(?:prompts\/mortar(?:-external|-internal)?\.md|characters\/mortar\/[\w-]+\.yml)$/

export const isAgentWording = (path: string): boolean => WORDING.test(path)

export type Lane = 'none' | 'wording' | 'full'

// NUL-separated, because git quotes a name that is not ASCII when it prints lines.
export const pathsIn = (diff: string): string[] => diff.split('\0').filter(Boolean)

export function laneOf(files: readonly string[]): Lane {
  const agent = files.filter((file) => file.startsWith('agent/') || file === '.github/workflows/agent.yml')
  if (agent.length === 0) return 'none'
  return agent.every(isAgentWording) ? 'wording' : 'full'
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/agent-lane.ts')) {
  const files = pathsIn(readFileSync(0, 'utf8'))
  // Without the agent there is nothing to test, such as after its import is reverted.
  console.log(existsSync('agent') ? laneOf(files) : 'none')
}
