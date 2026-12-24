import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
import { parseFloorPlan, parseSitePlan } from '../index'

// AC-C6: made-up sample CAD. The floor plans are also the demo's.
const root = resolve(__dirname, '../../../../..')
const read = (f: string) =>
  readFileSync(resolve(root, f === 'site-plan.dxf' ? 'docs/cad/samples' : 'server/fixtures/layouts', f), 'utf8')

describe('sample CAD plans (AC-C6)', () => {
  test.each([
    ['layout-a.dxf', 3],
    ['layout-b.dxf', 2]
  ])('%s parses with %i bedrooms, a door and a window', (file, rooms) => {
    const plan = parseFloorPlan(read(file))
    const kinds = plan.walls.flatMap((w) => w.openings.map((o) => o.kind))
    const types = plan.rooms.map((r) => r.type)
    expect(types.filter((t) => t === 'BED' || t === 'MASTER BED')).toHaveLength(rooms) // "3-room" = 3 bedrooms
    expect(types).toContain('LIVING')
    expect(types).toContain('BATH')
    expect(kinds).toContain('door')
    expect(kinds).toContain('window')
    expect(plan.warnings).toEqual([])
  })

  test('site-plan.dxf maps units to both layouts', () => {
    const site = parseSitePlan(read('site-plan.dxf'))
    expect(new Set(site.units.map((u) => u.layout))).toEqual(new Set(['A', 'B']))
    expect(site.warnings).toEqual([])
  })

  test('samples hold no real-looking IC number or phone (synthetic only)', () => {
    for (const f of ['layout-a.dxf', 'layout-b.dxf', 'site-plan.dxf']) {
      expect(read(f)).not.toMatch(/\b\d{6}-\d{2}-\d{4}\b|\+?60\d{8,10}/)
    }
  })
})
