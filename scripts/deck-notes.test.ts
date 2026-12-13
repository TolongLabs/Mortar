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
