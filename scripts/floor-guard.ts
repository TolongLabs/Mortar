// Fails a change that lowers the quality floor: a new suppression, a skipped,
// focused or deleted test, fewer assertions in a test, or a new empty catch or TODO.
//
// --diff  The merge base with origin/main against the working tree and untracked
//         files. Exit 0 clean, 1 on a violation, 2 when it cannot run. A
//         `Floor-Guard-Allow: <reason>` trailer on a branch commit turns violations
//         into warnings.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

type Line = { line: number; text: string }
export type Change = {
  path: string
  from: string
  added: Line[]
  removed: string[]
  deleted: boolean
}
export type Violation = { rule: string; path: string; line?: number }

const CODE = /\.(?:[cm]?[jt]sx?|sql)$/
const TEST = /\.(?:test|spec|e2e)\.[cm]?[jt]sx?$/
const SKIPPED =
  /^(?:\.agents|\.claude\/skills|graphify-out|agent)\/|(?:^|\/)node_modules\/|^scripts\/floor-guard(?:\.test)?\.ts$/

// `loosens` names the side where more matches lower the floor.
const RULES: { name: string; pattern: RegExp; testsOnly: boolean; loosens: 'added' | 'removed' }[] = [
  {
    name: 'a check silenced',
    pattern: /@ts-(?:ignore|expect-error|nocheck)|(?:es|ox)lint-disable|\b(?:c8|v8|istanbul) ignore\b/g,
    testsOnly: false,
    loosens: 'added'
  },
  {
    name: 'a test skipped or focused',
    pattern: /\b(?:skip|only|todo|xit|xdescribe|xtest)\s*(?:\.\s*(?:each|prop)\s*)?\(/g,
    testsOnly: true,
    loosens: 'added'
  },
  {
    name: 'an assertion removed',
    pattern: /\b(?:expect(?:TypeOf)?|assert(?:\.\w+)?)\s*\(/g,
    testsOnly: true,
    loosens: 'removed'
  },
  {
    name: 'an empty catch',
    pattern: /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g,
    testsOnly: false,
    loosens: 'added'
  },
  { name: 'unfinished work', pattern: /\b(?:TODO|FIXME)\b/g, testsOnly: false, loosens: 'added' }
]

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0

const linesOf = (text: string): Line[] => text.split(/\r?\n/).map((line, i) => ({ line: i + 1, text: line }))

export function findViolations(changes: Change[]): Violation[] {
  const found: Violation[] = []
  for (const change of changes) {
    if (
      TEST.test(change.from) &&
      !SKIPPED.test(change.from) &&
      (!TEST.test(change.path) || SKIPPED.test(change.path))
    ) {
      found.push({ rule: 'a test file deleted', path: change.from })
    }
    if (!CODE.test(change.path) || SKIPPED.test(change.path)) continue
    const isTest = TEST.test(change.path)
    if (change.deleted) {
      if (isTest) found.push({ rule: 'a test file deleted', path: change.path })
      continue
    }
    const added = change.added.map((l) => l.text).join('\n')
    const removed = change.removed.join('\n')
    for (const rule of RULES) {
      if (rule.testsOnly && !isTest) continue
      const net = count(added, rule.pattern) - count(removed, rule.pattern)
      if (rule.loosens === 'added' ? net <= 0 : net >= 0) continue
      const at = rule.loosens === 'added' ? change.added.find((l) => l.text.match(rule.pattern)) : undefined
      found.push({ rule: rule.name, path: change.path, line: at?.line })
    }
  }
  return found
}

// Reads `git diff --unified=0` output. Header lines are skipped only before a file's
// first hunk, so an added line that starts with "++" is still read as content.
export function parseDiff(diff: string): Change[] {
  const changes: Change[] = []
  let current: Change | undefined
  let inHunk = false
  let next = 0
  for (const raw of diff.split('\n')) {
    const text = raw.replace(/\r$/, '')
    const header = /^diff --git a\/(.+) b\/(.+)$/.exec(text)
    if (header) {
      current = { path: header[2], from: header[1], added: [], removed: [], deleted: false }
      changes.push(current)
      inHunk = false
      continue
    }
    if (!current) continue
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text)
    if (hunk) {
      inHunk = true
      next = Number(hunk[1])
    } else if (!inHunk) {
      if (text.startsWith('deleted file mode')) current.deleted = true
    } else if (text.startsWith('+')) {
      current.added.push({ line: next++, text: text.slice(1) })
    } else if (text.startsWith('-')) {
      current.removed.push(text.slice(1))
    }
  }
  return changes
}

export const isAllowed = (commitMessages: string) => /^Floor-Guard-Allow:[ \t]*\S/m.test(commitMessages)

const where = (v: Violation) => `${v.path}${v.line === undefined ? '' : `:${v.line}`}`

const git = (args: string[]) =>
  execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  })

function runDiff(): number {
  let root: string
  let base: string
  try {
    root = git(['rev-parse', '--show-toplevel']).trim()
    base = git(['merge-base', 'origin/main', 'HEAD']).trim()
  } catch {
    console.error(
      'floor-guard: no merge base with origin/main, so the floor was not checked. Fetch origin, then retry.'
    )
    return 2
  }
  const changes = parseDiff(git(['-C', root, 'diff', '--no-color', '--no-ext-diff', '--unified=0', '-M', base]))
  const untracked = git(['-C', root, 'ls-files', '--others', '--exclude-standard', '-z']).split('\0')
  for (const path of untracked.filter((p) => CODE.test(p))) {
    changes.push({
      path,
      from: path,
      added: linesOf(readFileSync(join(root, path), 'utf8')),
      removed: [],
      deleted: false
    })
  }
  const found = findViolations(changes)
  if (found.length === 0) {
    console.log('floor-guard: no change lowers the floor')
    return 0
  }
  for (const v of found) console.error(`floor-guard: ${v.rule} at ${where(v)}`)
  if (isAllowed(git(['log', '--format=%B', `${base}..HEAD`]))) {
    console.error('floor-guard: allowed by a Floor-Guard-Allow trailer on this branch')
    return 0
  }
  console.error(
    'floor-guard: fix these, or ask the human to allow them with a Floor-Guard-Allow: <reason> commit trailer'
  )
  return 1
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/floor-guard.ts')) {
  process.exit(runDiff())
}
