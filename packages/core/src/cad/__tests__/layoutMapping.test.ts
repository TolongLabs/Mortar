import { describe, expect, test } from 'vitest'
import { CadLayerError, parseSitePlan } from '../index'
import { resolveLayout } from '../layouts'
import { dxf, line, poly, text } from './dxf'

// parseSitePlan is in contracts/C.md. resolveLayout is NOT: it is the pure form of "Settings wins"
// that GET /api/layouts/unit/:unit needs (see brief-check, conflict 1). Rule = {block, from, to: unit labels like '01', inclusive}.
const settings: Parameters<typeof resolveLayout>[1] = [
  { block: 'A', from: '01', to: '04', layout: 'A' },
  { block: 'A', from: '05', to: '05', layout: 'B' }
]
const unit = (code: string, layout: string) => ({ unit: code, layout, outline: [] })

describe('resolveLayout', () => {
  test('Settings range by block and unit number, any floor, any case, skip-four codes too', () => {
    expect(resolveLayout('A-12-03', settings, [])).toEqual({ layout: 'A', source: 'settings' })
    expect(resolveLayout('A-05-05', settings, [])).toEqual({ layout: 'B', source: 'settings' })
    expect(resolveLayout('a-23A-02', settings, [])?.layout).toBe('A')
  })
  test('range bounds inclusive', () => {
    expect(resolveLayout('A-01-04', settings, [])?.layout).toBe('A')
    expect(resolveLayout('A-01-06', settings, [])).toBeNull()
  })
  test('Settings wins over the site plan; site plan fills the rest', () => {
    const site = [unit('A-12-03', 'B'), unit('A-12-09', 'B')]
    expect(resolveLayout('A-12-03', settings, site)).toEqual({ layout: 'A', source: 'settings' })
    expect(resolveLayout('A-12-09', settings, site)).toEqual({ layout: 'B', source: 'site-plan' })
  })
  test('nothing matches or code unparsable: null', () => {
    expect(resolveLayout('C-03-02', settings, [])).toBeNull()
    expect(resolveLayout('nonsense', settings, [unit('A-12-03', 'B')])).toBeNull()
  })
})

describe('parseSitePlan', () => {
  const sq = (x: number): [number, number][] => [
    [x, 0],
    [x + 5000, 0],
    [x + 5000, 8000],
    [x, 8000]
  ]
  test('each M-UNIT outline with its "<UNIT> <LAYOUT>" text becomes a unit', () => {
    const p = parseSitePlan(
      dxf([
        poly('M-UNIT', sq(0)),
        text('M-UNIT', [500, 4000], 'A-21-01 A'),
        poly('M-UNIT', sq(5000)),
        text('M-UNIT', [5500, 4000], 'A-21-02 B')
      ])
    )
    expect(p.version).toBe(1)
    expect(p.units.map((u) => [u.unit, u.layout])).toEqual([
      ['A-21-01', 'A'],
      ['A-21-02', 'B']
    ])
    expect(p.units[0]!.outline).toHaveLength(4)
  })
  test('a text outside every outline is skipped with a warning', () => {
    const p = parseSitePlan(dxf([poly('M-UNIT', sq(0)), text('M-UNIT', [90000, 90000], 'A-09-09 A')]))
    expect(p.units).toEqual([])
    expect(p.warnings.length).toBeGreaterThan(0)
  })
  test('no M-UNIT: CadLayerError naming it and the layers found', () => {
    expect(() => parseSitePlan(dxf([line('X-OTHER', [0, 0], [1, 1])]))).toThrow(CadLayerError)
    expect(() => parseSitePlan(dxf([line('X-OTHER', [0, 0], [1, 1])]))).toThrow(/M-UNIT/)
  })
})
