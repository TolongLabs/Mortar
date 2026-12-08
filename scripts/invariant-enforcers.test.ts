import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const root = new URL('../', import.meta.url)
const DOC = 'docs/agents/invariants.md'
const FILE_PATH = /^(?!\/)[^\s*]*\/[^\s*]*$|^[^\s*]+\.(?:ts|tsx|mts|mjs|sql|yml|json|md|toml|sh)$/
const ISSUE = /#\d+/

function enforcerRows(markdown: string): string[][] {
  const section = markdown.split(/^## Enforcers$/m)[1]?.split(/^## /m)[0] ?? ''
  return section
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .slice(2)
    .map((line) =>
      line
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim())
    )
}

function enforcerProblems(markdown: string, exists: (path: string) => boolean): string[] {
  return enforcerRows(markdown).flatMap(([rule = '', enforcer = '']) => {
    const paths = [...enforcer.matchAll(/`([^`]+)`/g)].map((match) => match[1]).filter((token) => FILE_PATH.test(token))
    const missing = paths.filter((path) => !exists(path)).map((path) => `${rule}: ${path} is missing`)
    const named = paths.length > 0 || ISSUE.test(enforcer) || /\breview\b/.test(enforcer)
    return named ? missing : [`${rule}: names no enforcer`]
  })
}

describe('the enforcers table in docs/agents/invariants.md', () => {
  it('flags a path that does not exist and a row that names no enforcer', () => {
    const table = [
      '## Enforcers',
      '',
      '| Rule | Enforced by |',
      '| --- | --- |',
      '| Kept | test: `scripts/here.test.ts` |',
      '| Moved | test: `scripts/gone.test.ts` |',
      '| Tracked | issue: #900 |',
      '| Hoped | nothing yet |'
    ].join('\n')
    expect(enforcerProblems(table, (path) => path === 'scripts/here.test.ts')).toEqual([
      'Moved: scripts/gone.test.ts is missing',
      'Hoped: names no enforcer'
    ])
  })

  it('names an enforcer at a real path, an issue or a review for every rule above it', () => {
    const markdown = readFileSync(new URL(DOC, root), 'utf8')
    const rules = markdown.split(/^## Enforcers$/m)[0].match(/^- \*\*/gm) ?? []
    expect(rules.length).toBeGreaterThan(10)
    expect(enforcerRows(markdown)).toHaveLength(rules.length)
    expect(enforcerProblems(markdown, (path) => existsSync(new URL(path.replace(/^\//, ''), root)))).toEqual([])
  })
})
