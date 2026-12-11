import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const files = [
  'dialog.tsx',
  'drawer.tsx',
  'sheet.tsx',
  'popover.tsx',
  'DropdownMenu.tsx',
  'tooltip.tsx',
  'InfoTooltip.tsx'
] as const

const legacyTokens =
  /(?<![\w-])(?:(?:bg-|text-|--(?:color-)?)(?:popover(?:-foreground)?|muted(?:-foreground)?)|border-(?:input|border)|(?:[\w-]+-)?ink-950|rounded(?:-[trblse]{1,2})?-(?:md|sm)|(?:--)?shadow-overlay)(?![\w-])/

function readComponent(file: (typeof files)[number]) {
  return readFileSync(resolve(__dirname, '..', file), 'utf8')
}

describe('overlay tokens', () => {
  it.each(files)('%s uses the v2 overlay surface', (file) => {
    const source = readComponent(file)

    expect(source.match(legacyTokens)?.[0]).toBeUndefined()
    expect(source).not.toMatch(/#[\da-f]{3,8}\b/i)

    if (file === 'InfoTooltip.tsx') {
      expect(source).toMatch(/<TooltipContent\b/)
      expect(readComponent('tooltip.tsx')).toContain('bg-v2-inverse')
    } else {
      expect(source).toContain(file === 'tooltip.tsx' ? 'bg-v2-inverse' : 'shadow-v2-overlay')
    }
  })
})
