/** `bun server/src/documents/__tests__/bare-names.measure.ts` prints how many names the mask leaks on the #674 set. */
import { maskForAi } from '../mask'
import { BARE_NAME_LINES } from './bare-names.fixture'

const word = (w: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu')

export function measure() {
  let total = 0
  const leaks: string[] = []
  const overMasked: string[] = []
  for (const l of BARE_NAME_LINES) {
    const { masked, placeholders } = maskForAi(l.text)
    for (const n of l.names) {
      total++
      if (n.split(/\s+/).some((w) => word(w).test(masked))) leaks.push(`${n}  <=  ${l.text}  =>  ${masked}`)
    }
    const nameValues = Object.entries(placeholders)
      .filter(([t]) => t.startsWith('[NAME_'))
      .map(([, v]) => v.toLowerCase())
    for (const k of l.keep ?? [])
      if (nameValues.some((v) => v.includes(k.toLowerCase()))) overMasked.push(`${k}  <=  ${l.text}`)
  }
  return { lines: BARE_NAME_LINES.length, total, leaked: leaks.length, leaks, overMasked }
}

if (import.meta.main) {
  const r = measure()
  console.log(r.leaks.join('\n'))
  console.log('--- keep text turned into a name:\n' + r.overMasked.join('\n'))
  console.log(
    `lines ${r.lines}, names ${r.total}, leaked ${r.leaked}, rate ${((100 * r.leaked) / r.total).toFixed(1)}%, kept-text over-masked ${r.overMasked.length}`
  )
}
