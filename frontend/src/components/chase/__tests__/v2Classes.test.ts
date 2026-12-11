/**
 * #401: the All Actions page is on the v2 design system. This fails if a v1
 * shadcn colour, radius, shadow or font class comes back in its files.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..', '..', '..')
const FILES = [
  'components/chase/worklist.tsx',
  'components/chase/ChaseCard.tsx',
  'components/chase/TaskCloseOut.tsx',
  'components/chase/TodayRail.tsx',
  'pages/ChasePage.tsx'
]

/** A v1 token class at the start of a class name (after a space, quote or variant colon), never inside `v2-…`. */
const V1 =
  /(?:^|[\s"'`:])(?:text|bg|border|ring|decoration|divide|outline)-(?:muted-foreground|foreground|muted|background|card|card-border|primary|secondary|accent|destructive|border|input|popover|selected|ring|inverse)\b|(?:^|[\s"'`:])(?:bg|text|border)-status-|(?:^|[\s"'`:])rounded-(?:sm|md|lg|xl)\b|(?:^|[\s"'`:])(?:shadow-card|font-mono|font-serif)\b|var\(--(?:primary|border|ring|muted|card|foreground)\)/

describe('All Actions on v2', () => {
  it('uses no v1 class in its page and components', () => {
    const offenders = FILES.flatMap((file) =>
      readFileSync(join(SRC, file), 'utf8')
        .split('\n')
        .flatMap((line, index) => (V1.test(line) ? [`${file}:${index + 1}: ${line.trim().slice(0, 80)}`] : []))
    )
    expect(offenders).toEqual([])
  })
})
