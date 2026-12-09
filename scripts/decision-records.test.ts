import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const root = new URL('../', import.meta.url)
const DIR = 'docs/decisions/'

const RECORD = /^(\d{4})-.+\.md$/
const ROW = /^\|\s*\[(\d{4})\]\(([^)]+)\)/

function indexRows(readme: string): { label: string; file: string }[] {
  const section = readme.split(/^## Index$/m)[1]?.split(/^## /m)[0] ?? ''
  return section.split('\n').flatMap((line) => {
    const match = ROW.exec(line)
    return match ? [{ label: match[1], file: match[2] }] : []
  })
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const group = key(item)
    groups.set(group, [...(groups.get(group) ?? []), item])
  }
  return groups
}

function decisionProblems(files: string[], readme: string): string[] {
  const records = files.filter((file) => RECORD.test(file)).sort()
  const byNumber = groupBy(records, (file) => file.slice(0, 4))
  const shared = [...byNumber]
    .filter(([, sharing]) => sharing.length > 1)
    .map(([number, sharing]) => `${number} is used by ${sharing.join(' and ')}`)
  const rows = indexRows(readme)
  const listed = groupBy(rows, (row) => row.file)
  const doubled = [...listed]
    .filter(([, listings]) => listings.length > 1)
    .map(([file, listings]) => `${file} is listed ${listings.length} times in the index`)
  const unlisted = records.filter((file) => !listed.has(file)).map((file) => `${file} has no index row`)
  const dead = [...listed.keys()]
    .filter((file) => !records.includes(file))
    .map((file) => `the index links ${file}, which does not exist`)
  const mislabelled = rows
    .filter((row) => RECORD.test(row.file) && !row.file.startsWith(`${row.label}-`))
    .map((row) => `the index labels ${row.file} as ${row.label}`)
  return [...shared, ...doubled, ...unlisted, ...dead, ...mislabelled]
}

describe('the decision records in docs/decisions', () => {
  it('flags a shared number, a doubled row, a missing row, a dead link and a wrong label', () => {
    const files = [
      '0072-typescript-lint.md',
      '0073-milestone-on-every-issue.md',
      '0073-desktop-log.md',
      '0074-hands-free.md',
      '0076-graph.md',
      'README.md',
      'template.md'
    ]
    const readme = [
      '## Index',
      '',
      '| No. | Decision | Area |',
      '| --- | --- | --- |',
      '| [0073](0073-milestone-on-every-issue.md) | Milestones | Process |',
      '| [0072](0072-typescript-lint.md) | Lint | Tooling |',
      '| [0073](0073-desktop-log.md) | Logs | Desktop |',
      '| [0074](0074-hands-free.md) | Hands-free |',
      '| [0074](0074-hands-free.md) | Hands-free |',
      '| [0075](0075-gone.md) | Gone | Docs |'
    ].join('\n')
    expect(decisionProblems(files, readme)).toEqual([
      '0073 is used by 0073-desktop-log.md and 0073-milestone-on-every-issue.md',
      '0074-hands-free.md is listed 2 times in the index',
      '0076-graph.md has no index row',
      'the index links 0075-gone.md, which does not exist'
    ])
    expect(
      decisionProblems(
        ['0074-desktop-log.md'],
        '## Index\n\n| No. | Decision |\n| --- | --- |\n| [0073](0074-desktop-log.md) | Logs |'
      )
    ).toEqual(['the index labels 0074-desktop-log.md as 0073'])
  })

  it('gives every record its own number and exactly one index row', () => {
    const files = readdirSync(new URL(DIR, root))
    expect(files.length).toBeGreaterThan(25)
    const readme = readFileSync(new URL(`${DIR}README.md`, root), 'utf8')
    expect(decisionProblems(files, readme)).toEqual([])
  })
})
