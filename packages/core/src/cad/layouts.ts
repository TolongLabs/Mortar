import { labelNumber, parseUnitCode } from '../units'
import type { SitePlanJson } from './index'

export interface LayoutRule {
  block: string
  from: string
  to: string
  layout: string
}

/** Which layout a unit uses. Settings rules (block + unit-number range, inclusive) win over the site plan. */
export function resolveLayout(
  code: string,
  rules: LayoutRule[],
  siteUnits: SitePlanJson['units']
): { layout: string; source: 'settings' | 'site-plan' } | null {
  const pos = parseUnitCode(code)
  if (!pos) return null
  const rule = rules.find((r) => {
    const from = labelNumber(r.from)
    const to = labelNumber(r.to)
    return (
      r.block.trim().toUpperCase() === pos.block && from !== null && to !== null && pos.unit >= from && pos.unit <= to
    )
  })
  if (rule) return { layout: rule.layout, source: 'settings' }
  const site = siteUnits.find((u) => {
    const p = parseUnitCode(u.unit)
    return p && p.block === pos.block && p.floor === pos.floor && p.unit === pos.unit
  })
  return site ? { layout: site.layout, source: 'site-plan' } : null
}
