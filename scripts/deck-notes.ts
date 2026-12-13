import { readFileSync, writeFileSync } from 'node:fs'

// The final deck's speaker notes are the pitch script's talk track. Served over
// HTTP the deck fetches pitch-script.md itself; opened as a file it cannot, so
// it reads the copy embedded here. `deck-notes.test.ts` fails when the copy is stale.

export const SCRIPT = 'docs/demo/final/pitch-script.md'
export const DECK = 'docs/demo/final/mortar-pitch-deck.html'
const OPEN = '<script type="text/markdown" id="pitch-script">'
const CLOSE = '</script>'

/** The deck with its embedded copy of the script replaced by `script`. */
export function embed(deck: string, script: string): string {
  const start = deck.indexOf(OPEN)
  const end = start === -1 ? -1 : deck.indexOf(CLOSE, start + OPEN.length)
  if (end === -1) throw new Error(`${DECK} has no ${OPEN} block`)
  if (/<!--|<\/script/i.test(script))
    throw new Error(`${SCRIPT} contains "<!--" or "</script", which would end the block early`)
  return `${deck.slice(0, start + OPEN.length)}\n${script}${deck.slice(end)}`
}

function main(): void {
  const deck = readFileSync(DECK, 'utf8')
  const next = embed(deck, readFileSync(SCRIPT, 'utf8'))
  if (next !== deck) writeFileSync(DECK, next)
  console.log(`deck-notes: ${DECK} carries the current ${SCRIPT}`)
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/deck-notes.ts')) main()
