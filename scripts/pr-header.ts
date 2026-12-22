// Checks the pull request header shape and risk tier.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { isAgentWording } from './agent-lane'

export type PullRequest = {
  title: string
  author: string
  body: string
  // null when the changed files are not known.
  files: string[] | null
  // A posted body has had its `--attach` paths rewritten, so a local path left in it is broken.
  posted: boolean
}

const BOTS = new Set(['dependabot[bot]', 'github-actions[bot]'])
const RELEASE = /^chore\(main\): release\b/
const GENERATED = /^graphify-out\//

export type Tier = 'low' | 'medium' | 'high'
const TIERS: readonly Tier[] = ['low', 'medium', 'high']
const LABEL: Record<Tier, string> = { low: 'Low', medium: 'Medium', high: 'High' }

// Matched in any case. Each path is a prefix: `server/src/session` covers session files and tests.
export const HIGH: ReadonlyArray<{
  touches: string
  paths: readonly string[]
  names?: readonly string[]
}> = [
  { touches: 'the database', paths: ['server/db/'] },
  { touches: 'session or server entry', paths: ['server/src/session', 'server/src/app.ts'] },
  { touches: 'access profiles', paths: ['packages/core/src/profiles.ts'] },
  { touches: 'CI', paths: ['.github/workflows/'] },
  { touches: 'a gate', paths: ['.husky/'] },
  { touches: 'container build', paths: [], names: ['Dockerfile'] }
]

const NEVER_LOW = /(?:^|\/)\.|^docs\/agents\/|(?:^|\/)(?:AGENTS|CLAUDE|GEMINI|REVIEW)\.md$/i
const LOW: ReadonlyArray<{ kind: 'docs' | 'copy' | 'test'; pattern: RegExp }> = [
  { kind: 'docs', pattern: /^docs\/|(?:^|\/)README\.md$/ },
  {
    kind: 'copy',
    pattern: /^frontend\/src\/(?:[\w/-]+\/)?[\w-]+-copy\.ts$|^frontend\/src\/copy\/[\w-]+\.ts$/
  },
  { kind: 'test', pattern: /^(?:frontend|packages|server)\/.+\.(?:test|spec|e2e)\.[cm]?[jt]sx?$/ }
]

function highTouch(path: string): string | undefined {
  const lower = path.toLowerCase()
  const name = lower.slice(lower.lastIndexOf('/') + 1)
  return HIGH.find(
    ({ paths, names = [] }) =>
      paths.some((prefix) => lower.startsWith(prefix.toLowerCase())) ||
      names.some((each) => name === each.toLowerCase())
  )?.touches
}

function lowKind(path: string): 'docs' | 'copy' | 'test' | undefined {
  if (NEVER_LOW.test(path)) return undefined
  return LOW.find(({ pattern }) => pattern.test(path))?.kind
}

export function tierOf(path: string): Tier {
  if (highTouch(path) !== undefined) return 'high'
  return lowKind(path) === undefined ? 'medium' : 'low'
}

const listed = (items: readonly string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

export type Risk = { tier: Tier; why: string }

export function riskOf(files: readonly string[]): Risk | null {
  if (files.length === 0) return null
  const touched = HIGH.flatMap(({ touches }) => {
    const file = files.find((changed) => highTouch(changed) === touches)
    return file === undefined ? [] : [`${touches} (${file})`]
  })
  if (touched.length > 0) return { tier: 'high', why: `this touches ${listed(touched)}` }
  const ordinary = files.find((file) => lowKind(file) === undefined)
  if (ordinary !== undefined) {
    return { tier: 'medium', why: `${ordinary} is not docs, copy or a test` }
  }
  return { tier: 'low', why: 'every file is docs, copy or a test' }
}

const UI = /^frontend\/src\/.*(?<!\.test)\.(?:tsx|css)$/

const FIELDS = ['Risk', 'Review', 'Action needed', 'Not tested', 'Door', 'Blast radius', 'Start at']

const COMMENT = /<!--[\s\S]*?-->/g
const FENCE = /^\s*(?:```|~~~)/
const IMAGE = /!\[[^\]]*\]\([^)\s]+|<img\b[^>]*\bsrc=/i
const TABLE = /^\|.*\|[ \t]*\n\|[\s:|-]+\|[ \t]*$/m
const BEFORE_AFTER = /^\|\s*Before\s*\|\s*After(?:&nbsp;)*\s*\|[ \t]*$/im
const RECORDING =
  /^(?:!\[[^\]]*\]\(\.{0,2}\/[^)\s]*\.(?:webm|mp4|mov)\)|https:\/\/github\.com\/user-attachments\/assets\/[\w-]+)[ \t]*$/im
const NO_VISUAL = /^Visual: none\b(.*)$/m
const ISSUE_LINK = /\b(?:Closes|Fixes|Refs)\s+(?:[\w.-]+\/[\w.-]+)?#\d+/i
const LINK_KEYWORD = /\b(?:Closes|Fixes|Refs)\s+(?:[\w.-]+\/[\w.-]+)?#\d*/gi
const LOCAL_IMAGE = /!\[[^\]]*\]\(\.{0,2}\/|<img\b[^>]*\bsrc=["']\.{0,2}\//i
const STATED = /^[*_\s]*(low|medium|high)\b/i
const REVIEW = /^[*_\s]*(read|skim)\b/i
const NON_ANSWERS = ['n a', 'na', 'none', 'nothing', 'tbd', 'tbc', 'todo', 'nil', 'unknown', 'not applicable'].join('|')
const ONLY_NON_ANSWERS = new RegExp(`^(?:${NON_ANSWERS})(?: (?:${NON_ANSWERS}))*$`)

export type TitleKind = 'feature' | 'fix' | 'revert' | 'other'

const CONVENTIONAL_TITLE = /^(\w+)(\([^)]*\))?!?: /

export function classifyTitle(title: string): TitleKind {
  if (title.startsWith('Revert "')) return 'revert'
  const type = CONVENTIONAL_TITLE.exec(title)?.[1]
  if (type === 'feat') return 'feature'
  if (type === 'fix') return 'fix'
  if (type === 'revert') return 'revert'
  return 'other'
}

const PR_LIST = /^#[1-9]\d*(?:\s*,\s*#[1-9]\d*)*$/
const NO_CULPRIT = new Set(['older than tracking', 'outside cause', 'not a bug'])

function validIntroducedBy(answer: string): boolean {
  const trimmed = answer.trim()
  return PR_LIST.test(trimmed) || NO_CULPRIT.has(trimmed.toLowerCase())
}

function stripCode(text: string): string {
  const lines: string[] = []
  let fence: { char: string; len: number } | null = null
  for (const line of text.split('\n')) {
    const match = /^\s*(`{3,}|~{3,})(.*)$/.exec(line)
    if (match) {
      const marker = match[1] ?? ''
      const rest = match[2] ?? ''
      if (fence === null) {
        if (!(marker[0] === '`' && rest.includes('`'))) {
          fence = { char: marker[0] ?? '`', len: marker.length }
          continue
        }
      } else if (marker[0] === fence.char && marker.length >= fence.len && rest.trim() === '') {
        fence = null
        continue
      }
    }
    if (fence === null) lines.push(line)
  }
  return lines.join('\n').replace(/(`+)[\s\S]*?\1/g, '')
}

type Section = { heading: string; text: string }

// Fenced code is left out, so a heading in a sketch is not a heading and a sketch is not a visual.
function sectionsOf(body: string): Section[] {
  const sections: Section[] = []
  let fenced = false
  for (const line of body.replace(COMMENT, '').split('\n')) {
    if (FENCE.test(line)) {
      fenced = !fenced
      continue
    }
    if (fenced) continue
    const heading = /^## (.+?)\s*$/.exec(line)
    if (heading) sections.push({ heading: heading[1] ?? '', text: '' })
    else {
      const current = sections.at(-1)
      if (current) current.text += `${line}\n`
    }
  }
  return sections
}

const named = (section: Section | undefined, heading: string) =>
  section?.heading.toLowerCase() === heading.toLowerCase()

function isExempt({ title, author, files }: PullRequest): boolean {
  if (BOTS.has(author) || RELEASE.test(title)) return true
  const changed = files?.filter((file) => !GENERATED.test(file))
  return (
    changed !== undefined &&
    changed.length > 0 &&
    changed.every((file) => isAgentWording(file) || (tierOf(file) === 'low' && lowKind(file) === 'docs'))
  )
}

const FIELD_HEADER = /^\|\s*Field\s*\|\s*Answer\s*\|[ \t]*$/i
const FIELD_ROW = /^\|\s*\*\*([^*|]+?)\*\*\s*\|(.*)\|[ \t]*$/
const PLAIN_ROW = /^\|\s*([^|]+?)\s*\|.*\|[ \t]*$/
const DELIMITER = /^\|[\s:|-]+\|[ \t]*$/

// The fields table is not the visual, so it is split off before the visual is looked for.
type Fields = Map<string, { name: string; cells: string[] }>

function splitFields(summary: string): {
  lead: string
  rest: string
  fields: Fields | null
  unbold?: string
} {
  const lines = summary.split('\n')
  const header = lines.findIndex((line) => FIELD_HEADER.test(line))
  if (header === -1) return { lead: summary, rest: summary, fields: null }
  const fields: Fields = new Map()
  let end = header + 1
  if (DELIMITER.test(lines[end] ?? '')) end++
  for (; end < lines.length; end++) {
    const row = FIELD_ROW.exec(lines[end] ?? '')
    if (!row) break
    const name = (row[1] ?? '').trim()
    const field = fields.get(name.toLowerCase()) ?? { name, cells: [] }
    field.cells.push((row[2] ?? '').trim())
    fields.set(name.toLowerCase(), field)
  }
  const stop = PLAIN_ROW.exec(lines[end] ?? '')?.[1]
    ?.replace(/[*_]/g, '')
    .toLowerCase()
  return {
    lead: lines.slice(0, header).join('\n'),
    rest: [...lines.slice(0, header), ...lines.slice(end)].join('\n'),
    fields,
    unbold: [...FIELDS, 'How to revert', 'Introduced by'].find((name) => name.toLowerCase() === stop)
  }
}

const cellOf = (fields: Fields, name: string) => fields.get(name.toLowerCase())?.cells[0] ?? ''

const wordsOf = (cell: string) =>
  cell
    .replace(/<[^>]*>|&#?\w+;/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase()

const answered = (cell: string) => wordsOf(cell) !== '' && !ONLY_NON_ANSWERS.test(wordsOf(cell))

function fieldProblems(fields: Fields, files: string[] | null): string[] {
  const problems: string[] = []
  const cell = cellOf(fields, 'risk')
  const word = STATED.exec(cell)?.[1]?.toLowerCase()
  const stated = TIERS.find((tier) => tier === word)
  if (cell !== '' && stated === undefined) {
    problems.push('`Risk` must start with Low, Medium or High')
  }
  const risk = riskOf(files ?? [])
  if (risk !== null && stated !== undefined && stated !== risk.tier) {
    problems.push(`\`Risk\` must be ${LABEL[risk.tier]}: ${risk.why}`)
  }
  const tier = risk?.tier ?? stated
  if (tier !== undefined && tier !== 'low' && !answered(cellOf(fields, 'how to revert'))) {
    problems.push('fill in the `How to revert` row: a Medium or High change says how to undo it')
  }
  const reviewCell = cellOf(fields, 'review')
  const review = REVIEW.exec(reviewCell)?.[1]?.toLowerCase()
  if (reviewCell !== '' && review === undefined) {
    problems.push('`Review` must start with Read or Skim')
  }
  if (review === 'skim' && risk?.tier === 'high') {
    problems.push(`\`Review\` must be Read: ${risk.why}`)
  }
  return problems
}

function summaryProblems(text: string, files: string[] | null): { problems: string[]; fields: Fields | null } {
  const problems: string[] = []
  const { lead, rest: summary, fields, unbold } = splitFields(text)
  if (lead.trim() === '') problems.push('write one plain sentence under `## Summary`')

  if (fields === null) problems.push('add the `| Field | Answer |` table under `## Summary`')
  else {
    if (unbold !== undefined) {
      problems.push(`bold the name of the \`${unbold}\` row, as \`**${unbold}**\`: the table stops at a plain name`)
    }
    for (const { name, cells } of fields.values()) {
      if (cells.length > 1) problems.push(`write the \`${name}\` row once`)
    }
    for (const field of FIELDS) {
      if (!cellOf(fields, field)) problems.push(`fill in the \`${field}\` row under \`## Summary\``)
    }
    problems.push(...fieldProblems(fields, files))
  }

  const none = NO_VISUAL.exec(summary)
  if (none) {
    if (!/^,\s*\S/.test(none[1] ?? '')) problems.push('write `Visual: none, <reason>`')
    return { problems, fields }
  }
  const recording = RECORDING.test(summary)
  if (files?.some((file) => UI.test(file))) {
    if (!recording && (!BEFORE_AFTER.test(summary) || !IMAGE.test(summary))) {
      problems.push(
        'this changes UI: add a `| Before | After |` table of images or a recording under `## Summary`, or write `Visual: none, <reason>`'
      )
    }
  } else if (!recording && !IMAGE.test(summary) && !TABLE.test(summary)) {
    problems.push(
      'add an image, a table or a recording under `## Summary`, or write `Visual: none, <reason>`. A code fence does not count'
    )
  }
  return { problems, fields }
}

// Each problem names what to fix, and none repeats the body's text.
export function checkPrHeader(pr: PullRequest): string[] {
  if (isExempt(pr)) return []
  const body = pr.body.replace(/\r\n?/g, '\n')
  const problems: string[] = []
  const [summary, whatChanged] = sectionsOf(body)

  let summaryFields: Fields | null = null
  if (summary && named(summary, 'Summary')) {
    const result = summaryProblems(summary.text, pr.files)
    problems.push(...result.problems)
    summaryFields = result.fields
  } else {
    problems.push('start the body with `## Summary`')
  }

  if (whatChanged && named(whatChanged, 'What Changed')) {
    const text = whatChanged.text
    if (!ISSUE_LINK.test(text)) problems.push('link the issue under `## What Changed`')
    if (text.replace(LINK_KEYWORD, '').trim() === '') {
      problems.push('write what changed under `## What Changed`')
    }
  } else {
    problems.push('follow `## Summary` with `## What Changed`')
  }

  if (
    classifyTitle(pr.title) === 'fix' &&
    !validIntroducedBy(summaryFields ? cellOf(summaryFields, 'introduced by') : '')
  ) {
    problems.push(
      'fill in the `Introduced by` row: `#<pull request>`, `older than tracking`, `outside cause` or `not a bug`'
    )
  }
  const prose = stripCode(body.replace(COMMENT, ''))
  if (/<details\b/i.test(prose)) problems.push('remove the `<details>` block: nothing collapses')
  if (pr.posted && LOCAL_IMAGE.test(prose)) {
    problems.push('an image or recording path is still local: upload it with `gh pr edit --attach`')
  }
  return [...new Set(problems)]
}

export function pathsFromApi(output: string): string[] {
  return output
    .split('\n')
    .filter((line) => line.trim() !== '')
    .flatMap((line) => {
      const pair: unknown = JSON.parse(line)
      return Array.isArray(pair) ? pair.filter((path): path is string => typeof path === 'string') : []
    })
}

export function changedSince(base: string, cwd: string): string[] {
  return execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore']
  })
    .split('\0')
    .filter(Boolean)
}

function filesOf(repo: string, number: string): string[] {
  return pathsFromApi(
    execFileSync(
      'gh',
      ['api', `repos/${repo}/pulls/${number}/files`, '--paginate', '--jq', '.[] | [.filename, .previous_filename]'],
      { encoding: 'utf8' }
    )
  )
}

const said = (risk: Risk | null) => (risk === null ? 'unknown' : `${LABEL[risk.tier]}, ${risk.why}`)

type PullRequestEvent = {
  pull_request: { number: number }
}

type LivePullRequest = {
  title: string
  body: string | null
  user: { login: string }
}

function pullRequestOf(repo: string, number: string): LivePullRequest {
  const raw = execFileSync('gh', ['api', `repos/${repo}/pulls/${number}`], { encoding: 'utf8' })
  return JSON.parse(raw) as LivePullRequest
}

function main(): void {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? '', 'utf8')) as PullRequestEvent
  const repo = process.env.GITHUB_REPOSITORY ?? ''
  const number = String(event.pull_request.number)
  const { title, body, user } = pullRequestOf(repo, number)
  const files = filesOf(repo, number)
  const risk = riskOf(files)
  if (BOTS.has(user.login) && risk?.tier === 'high') console.log(`::warning::Risk ${said(risk)}`)
  const problems = checkPrHeader({
    title,
    author: user.login,
    body: body ?? '',
    files,
    posted: true
  })
  if (problems.length === 0) {
    console.log(`The pull request header is complete. Risk: ${said(risk)}.`)
    return
  }
  for (const problem of problems) console.log(`::error::${problem}`)
  process.exitCode = 1
}

function printTier(number: string | undefined): void {
  const repo = process.env.GITHUB_REPOSITORY ?? 'TolongLabs/Mortar'
  const files = number === undefined ? changedSince('origin/main', '.') : filesOf(repo, number)
  console.log(`Risk: ${said(riskOf(files))}`)
  for (const file of files) console.log(`${LABEL[tierOf(file)].padEnd(6)}  ${file}`)
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/pr-header.ts')) {
  const [command, number, extra] = process.argv.slice(2)
  if (command === undefined) main()
  else if (command === 'tier' && extra === undefined && /^\d+$/.test(number ?? '0')) {
    printTier(number)
  } else {
    console.error('usage: bun scripts/pr-header.ts [tier [<pull request number>]]')
    process.exitCode = 2
  }
}
