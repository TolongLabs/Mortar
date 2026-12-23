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

/** A weight above Medium. docs/DESIGN.md keeps Inter Bold for the wordmark alone. */
export const HEAVY_WEIGHT = {
  rule: 'heavy weight',
  // A class, a weight set in a style, a prop or a stylesheet, then the font shorthand. A font file's range passes.
  pattern:
    /\bfont-(?:semibold|bold|extrabold|black)\b|\bfont-\[(?:[6-9]\d\d|bold)\]|\bfont-?weight['"]?\s*[:=](?!\s*\d{3}\s+\d{3})[^;,}]*?(?:\b[6-9]\d\d\b|bold)|\bfont['"]?\s*[:=][\s{'"`]*(?:italic\s+)?(?:[6-9]\d\d|bold)\b/gi,
  fix: 'use 500 for a title, name, label or key phrase, and 400 for reading and figures'
} as const

export type Finding = {
  rule: (typeof RULES)[number]['rule'] | typeof DATA_LABEL.rule | typeof HEAVY_WEIGHT.rule
  line: number
  column: number
}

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

/** The landing page keeps its own type, and closedExport.ts sets a spreadsheet's header row. */
const OWN_WEIGHTS = /^frontend\/src\/components\/(?:landing\/|bookings\/closedExport\.ts$)/
/** The wordmark, v2/Brand: Inter Bold at 17 / 22. */
const isWordmark = (line: string) => line.includes('text-[17px]') && line.includes('leading-[22px]')

export function heavyWeights(path: string, text: string): Finding[] {
  if (!/^frontend\/src\/.*\.(?:tsx?|css)$/.test(path) || /__tests__|\.test\./.test(path) || OWN_WEIGHTS.test(path))
    return []
  return text
    .split('\n')
    .flatMap((line, index) =>
      [...line.matchAll(HEAVY_WEIGHT.pattern)]
        .filter(([weight]) => !(weight === 'font-bold' && isWordmark(line)))
        .map((match) => ({ rule: HEAVY_WEIGHT.rule, line: index + 1, column: match.index + 1 }))
    )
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

const fixFor = (rule: Finding['rule']) => [...RULES, DATA_LABEL, HEAVY_WEIGHT].find((each) => each.rule === rule)?.fix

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
    for (const { rule, line, column } of [...findings(text), ...dataLabels(file, text), ...heavyWeights(file, text)]) {
      console.log(`${file}:${line}:${column} ${rule}, ${fixFor(rule)}`)
      count++
    }
  }
  if (count === 0) {
    console.log('house-style: no em dash, emoji, data label or heavy weight')
    return
  }
  console.log(`house-style: ${count} to fix`)
  process.exitCode = 1
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/house-style.ts')) main()
