/** #655: every v2 colour class the forecast sample pill and our row use must exist in the theme, or the tint silently vanishes. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(process.cwd(), 'src/globals.css'), 'utf8')
const read = (name: string) => readFileSync(resolve(process.cwd(), 'src/components/forecast', name), 'utf8')

describe('forecast colour classes exist in the theme', () => {
  it.each(['AskMortarPanel.tsx', 'NearbyForecast.tsx'])(
    '%s uses only bg-v2 colours that globals.css defines',
    (file) => {
      const used = [...read(file).matchAll(/\bbg-v2-([a-z-]+)/g)].map((m) => m[1])
      expect(used.length).toBeGreaterThan(0)
      for (const name of used) expect(css).toContain(`--color-v2-${name}:`)
    }
  )

  it('the sample pill and our row use the warm tint', () => {
    expect(read('AskMortarPanel.tsx')).toContain('bg-v2-tint-warm')
    expect(read('NearbyForecast.tsx')).toContain("r.ours && 'bg-v2-tint-warm'")
  })
})
