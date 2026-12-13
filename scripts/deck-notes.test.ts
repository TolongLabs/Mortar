import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DECK, embed, SCRIPT } from './deck-notes'

const deck = (copy: string) =>
  `<body><script type="text/markdown" id="pitch-script">${copy}</script><script>x()</script></body>`

describe('embed', () => {
  it('replaces the embedded copy and leaves the rest of the deck alone', () => {
    expect(embed(deck('\nold'), '# New\n')).toBe(deck('\n# New\n'))
  })

  it('is a no-op when the copy is current', () => {
    const current = embed(deck('stale'), '# Script\n')
    expect(embed(current, '# Script\n')).toBe(current)
  })

  it('refuses a deck without the block', () => {
    expect(() => embed('<body></body>', '# Script\n')).toThrow('no <script type="text/markdown"')
  })

  it('refuses a script that would close the block early', () => {
    expect(() => embed(deck(''), 'a </script> b')).toThrow('</script')
    expect(() => embed(deck(''), 'a <!-- b')).toThrow('<!--')
  })
})

describe('the final deck', () => {
  it('carries the current pitch script', () => {
    const html = readFileSync(DECK, 'utf8')
    expect(embed(html, readFileSync(SCRIPT, 'utf8')), 'the deck notes are stale: run bun run deck:notes').toBe(html)
  })
})

describe('the pitch script', () => {
  it('has a section with a Presenter or Driver line for every slide in the deck', () => {
    const html = readFileSync(DECK, 'utf8')
    const script = readFileSync(SCRIPT, 'utf8')
    const keys = [...html.matchAll(/<section class="slide[^"]*"(?: data-backup="(B\d+)")? data-label="(\d+)?/g)].map(
      ([, backup, number]) => backup ?? String(Number(number))
    )
    const sections = new Map<string, string>()
    let current: string | null = null
    for (const line of script.split('\n')) {
      const heading = /^###\s+(B?\d+)\.\s/.exec(line)
      if (heading) sections.set((current = heading[1]!), '')
      else if (/^##\s/.test(line)) current = null
      else if (current) sections.set(current, sections.get(current) + line + '\n')
    }
    expect(keys).toHaveLength(17)
    const missing = keys.filter((key) => !/^\*\*(Presenter|Driver)\b[^*]*:\*\*/m.test(sections.get(key) ?? ''))
    expect(missing, 'slides whose notes are missing or lost their Presenter or Driver line').toEqual([])
  })
})
