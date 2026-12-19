/** `bun server/src/documents/__tests__/bare-names.measure.ts` prints how many names the mask leaks on the #674 set. */
import { maskForAi } from '../mask'
import { BARE_NAME_LINES, UNSEEN_LINES, type BareNameLine } from './bare-names.fixture'

const word = (w: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu')

export function measure(set: BareNameLine[] = BARE_NAME_LINES) {
  let total = 0
  const leaks: string[] = []
  const overMasked: string[] = []
  let plainMasked = 0
  for (const l of set) {
    const { masked, placeholders } = maskForAi(l.text)
    for (const n of l.names) {
      total++
      if (n.split(/\s+/).some((w) => word(w).test(masked))) leaks.push(`${n}  <=  ${l.text}  =>  ${masked}`)
    }
    if (!l.names.length && !l.keep && Object.keys(placeholders).some((t) => t.startsWith('[NAME_'))) plainMasked++
    const nameValues = Object.entries(placeholders)
      .filter(([t]) => t.startsWith('[NAME_'))
      .map(([, v]) => v.toLowerCase())
    for (const k of l.keep ?? [])
      if (nameValues.some((v) => v.includes(k.toLowerCase()))) overMasked.push(`${k}  <=  ${l.text}`)
  }
  return { plainMasked, lines: set.length, total, leaked: leaks.length, leaks, overMasked }
}

if (import.meta.main) {
  for (const [label, set] of [
    ['main set', BARE_NAME_LINES],
    ['unseen set', UNSEEN_LINES]
  ] as const) {
    const r = measure(set)
    console.log(r.leaks.join('\n'))
    console.log('--- keep text turned into a name:\n' + r.overMasked.join('\n'))
    console.log(
      `${label}: lines ${r.lines}, names ${r.total}, leaked ${r.leaked}, rate ${((100 * r.leaked) / r.total).toFixed(1)}%, kept-text over-masked ${r.overMasked.length}, plain lines masked ${r.plainMasked}`
    )
  }
}
