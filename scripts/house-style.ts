import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const EM_DASH = String.fromCodePoint(0x2014)
const VARIATION_SELECTOR = String.fromCodePoint(0xfe0f)

export const RULES = [
  {
    rule: 'em dash',
    // docs/DESIGN.md makes a lone em dash the empty-value glyph, so one that stands alone
    // between quotes, backticks or JSX tags passes. Any em dash inside prose does not.
    pattern: new RegExp(`(?<!['"\`>])${EM_DASH}|${EM_DASH}(?!['"\`<])`, 'gu'),
    fix: 'use a comma, colon, parentheses or a full stop instead'
  },
  {
    rule: 'emoji',
    // The copyright, registered and trademark signs are text, not emoji.
    pattern: new RegExp(
      `(?![\\u00a9\\u00ae\\u2122])\\p{Extended_Pictographic}${VARIATION_SELECTOR}?|\\p{Regional_Indicator}+|${VARIATION_SELECTOR}`,
      'gu'
    ),
    fix: 'remove it'
  }
] as const

/**
 * Words that call the app's data made up. The app shows none of them, and a comment is not shown. Fill An Example is a
 * control, and so are the two in DEMO_CONTROLS.
 */
export const DATA_LABEL = {
  rule: 'data label',
  patterns: [
    /\b(?:sample|simulated|made-up|fictional|example)\s+(?:data|figures?|numbers?|bookings?|buyers?|projects?|profiles?|messages?)\b|\bdemo\s+(?:data|profiles?|figures?|bookings?|buyers?|projects?|only)\b|\bnot\s+real\s+(?:figures|data)\b/gi,
    // One word alone, or Use Sample. Title Case only, so a key in code such as 'sample' passes.
    /(?<=['"`>]\s*)(?:Demo|Simulated|(?:Use )?Sample)(?=\s*['"`<])/g
  ],
  fix: 'delete it and write nothing in its place'
} as const

/** The only files that may write Demo Data: they hold or name the Add Demo Data and Delete Demo Data controls. */
const DEMO_CONTROLS = new Set([
  'frontend/src/components/settings/DemoDataCard.tsx',
  'frontend/src/pages/FaqPage.tsx',
  'frontend/src/pages/SettingsPage.tsx',
  'server/db/reset.ts',
  'server/src/app.ts'
])

export type Finding = { rule: (typeof RULES)[number]['rule'] | typeof DATA_LABEL.rule; line: number; column: number }

// db/cli.ts prints to a developer's terminal, never to the app.
const isShown = (file: string) =>
  /^(?:(?:frontend|server|packages\/[^/]+)\/src|server\/db)\/(?!cli\.ts$).*\.tsx?$/.test(file) &&
  !/__tests__|\.test\.|\.fixture\./.test(file)

/** Data labels in text the app or its model can show, with comments blanked so a position stays right. */
export function dataLabels(path: string, text: string): Finding[] {
  if (!isShown(path)) return []
  const shown = text.replace(/\/\*[\s\S]*?\*\/|(?<![:'"`\w])\/\/.*/g, (comment) => comment.replace(/[^\n]/g, ' '))
  return DATA_LABEL.patterns
    .flatMap((pattern) => [...shown.matchAll(pattern)])
    .filter(([label]) => !(DEMO_CONTROLS.has(path) && label === 'Demo Data'))
    .map(({ index }) => {
      const before = shown.slice(0, index).split('\n')
      return { rule: DATA_LABEL.rule, line: before.length, column: before.at(-1)!.length + 1 }
    })
}

export const ALLOWLIST: readonly string[] = []

export function findings(text: string): Finding[] {
  const found: Finding[] = []
  text.split('\n').forEach((line, index) => {
    for (const { rule, pattern } of RULES) {
      for (const match of line.matchAll(pattern)) {
        found.push({ rule, line: index + 1, column: [...line.slice(0, match.index)].length + 1 })
      }
    }
  })
  return found.sort((a, b) => a.line - b.line || a.column - b.column)
}

export function isExempt(path: string): boolean {
  const file = path.replace(/\\/g, '/')
  if (ALLOWLIST.includes(file)) return true
  if (file === 'bun.lock') return true
  if (file.startsWith('graphify-out/')) return true
  if (file.startsWith('agent/')) return true
  if (file.startsWith('.agents/skills/') || file.startsWith('.claude/skills/')) return true
  if (file.startsWith('docs/research/source/')) return true
  if (file.startsWith('docs/demo/') && /\.(?:html|pdf)$/i.test(file)) return true
  return false
}

export const isBinary = (bytes: Uint8Array): boolean => bytes.subarray(0, 8000).includes(0)

const fixFor = (rule: Finding['rule']) => [...RULES, DATA_LABEL].find((each) => each.rule === rule)?.fix

function main(): void {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  }).split('\0')
  let count = 0
  for (const file of new Set(files)) {
    if (file === '' || isExempt(file)) continue
    const path = join(root, file)
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue
    const bytes = readFileSync(path)
    if (isBinary(bytes)) continue
    const text = bytes.toString('utf8')
    for (const { rule, line, column } of [...findings(text), ...dataLabels(file, text)]) {
      console.log(`${file}:${line}:${column} ${rule}, ${fixFor(rule)}`)
      count++
    }
  }
  if (count === 0) {
    console.log('house-style: no em dash, emoji or data label')
    return
  }
  console.log(`house-style: ${count} to fix`)
  process.exitCode = 1
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/house-style.ts')) main()
