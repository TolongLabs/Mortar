import { describe, expect, test } from 'vitest'
import { CadDwgError, CadReadError, parseFloorPlan } from '../index'
import { placeFurniture } from '../furniture'
import { dxf, line, poly, text, insert, type Ent } from './dxf'

// Final-review findings (#193). Synthetic drawings only.
type P = [number, number]
const rect = (x1: number, y1: number, x2: number, y2: number): P[] => [
  [x1, y1],
  [x1, y2],
  [x2, y2],
  [x2, y1]
]
/** A w x h room with 150 mm walls around it, one room outline and its text; no doors. */
const box = (w: number, h: number, type = 'LIVING'): Ent[] => [
  poly('M-WALL', rect(-150, -150, w + 150, 0)),
  poly('M-WALL', rect(w, 0, w + 150, h)),
  poly('M-WALL', rect(-150, h, w + 150, h + 150)),
  poly('M-WALL', rect(-150, 0, 0, h)),
  poly('M-ROOM', rect(0, 0, w, h)),
  text('M-ROOM', [w / 2, h / 2], type)
]
const corners = (f: { at: { x: number; y: number }; rotation: number; w: number; d: number }) =>
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1]
  ].map(([sx, sy]) => ({
    x: f.at.x + ((sx! * f.w) / 2) * Math.cos(f.rotation) - ((sy! * f.d) / 2) * Math.sin(f.rotation),
    y: f.at.y + ((sx! * f.w) / 2) * Math.sin(f.rotation) + ((sy! * f.d) / 2) * Math.cos(f.rotation)
  }))

describe('openings (finding 1)', () => {
  test('an opening past the end of every wall is ignored, never stored with a zero or negative width', () => {
    const plan = parseFloorPlan(dxf([...box(4000, 3000), line('M-DOOR', [-75, 3020], [-75, 3040])]))
    for (const o of plan.walls.flatMap((w) => w.openings)) expect(o.width).toBeGreaterThan(0)
    expect(plan.walls.flatMap((w) => w.openings)).toHaveLength(0)
    expect(plan.warnings.some((m) => m.includes('does not cut any wall'))).toBe(true)
  })
})

describe('curves (finding 2)', () => {
  test('a repeated vertex that carries a bulge does not put NaN in the outline or the bounds', () => {
    const raw = dxf([...box(4000, 3000).filter((e) => e.layer !== 'M-ROOM' || e.t === 'TEXT')]).replace(
      '0\nENDSEC\n0\nEOF',
      [
        '0',
        'LWPOLYLINE',
        '8',
        'M-ROOM',
        '90',
        '5',
        '70',
        '1',
        '10',
        '0',
        '20',
        '0',
        '10',
        '4000',
        '20',
        '0',
        '42',
        '0.5',
        '10',
        '4000',
        '20',
        '0',
        '10',
        '4000',
        '20',
        '3000',
        '10',
        '0',
        '20',
        '3000',
        '0',
        'ENDSEC',
        '0',
        'EOF'
      ].join('\n')
    )
    const plan = parseFloorPlan(raw)
    expect(plan.rooms).toHaveLength(1)
    for (const p of plan.rooms[0]!.outline) expect(Number.isFinite(p.x + p.y)).toBe(true)
    expect(Object.values(plan.bounds.min).concat(Object.values(plan.bounds.max)).every(Number.isFinite)).toBe(true)
  })
})

describe('bounds (finding 5)', () => {
  test('a drawing with very many points does not overflow the call stack', () => {
    const n = 150_000
    const ring: P[] = Array.from({ length: n }, (_, i) => [
      2000 + 1400 * Math.cos((2 * Math.PI * i) / n),
      1500 + 1400 * Math.sin((2 * Math.PI * i) / n)
    ])
    const plan = parseFloorPlan(
      dxf([
        ...box(4000, 3000).filter((e) => e.layer === 'M-WALL'),
        poly('M-ROOM', ring),
        text('M-ROOM', [2000, 1500], 'LIVING')
      ])
    )
    expect(plan.rooms[0]!.outline).toHaveLength(n)
    expect(plan.bounds.max.x).toBeGreaterThanOrEqual(4000)
  })
})

describe('part-paired wall faces (finding 4)', () => {
  // The outer face runs y = 0 from x = 0 to 4000; the inner face (y = 150) is `inner` mm long at the right-hand end.
  const plate = (inner: number): Ent[] => [
    poly('M-WALL', [
      [0, 0],
      [4000, 0],
      [4000, 150],
      [4000 - inner, 150],
      [4000 - inner, 1500],
      [0, 1500]
    ]),
    poly('M-ROOM', rect(300, 300, 3000, 1400)),
    text('M-ROOM', [1500, 800], 'LIVING')
  ]
  const onFace = (w: { a: { y: number }; b: { y: number }; thickness: number }) =>
    Math.abs(w.a.y) < 1 && Math.abs(w.b.y) < 1 && w.thickness === 100
  const len = (w: { a: { x: number }; b: { x: number } }) => Math.abs(w.b.x - w.a.x)

  test('a face paired along under half of it gets a fallback wall only for the unpaired stretch', () => {
    const fallback = parseFloorPlan(dxf(plate(1000))).walls.filter(onFace)
    expect(fallback.reduce((s, w) => s + len(w), 0)).toBeLessThan(3100) // 4000 - 1000 paired, not the whole 4000
  })
  test('a face paired along over half of it still gets a wall and a warning for the stretch left over', () => {
    const plan = parseFloorPlan(dxf(plate(2500)))
    expect(plan.walls.filter(onFace).reduce((s, w) => s + len(w), 0)).toBeGreaterThan(1400)
    expect(plan.warnings.some((m) => m.includes('near (0, 0)') || m.includes('near (1500, 0)'))).toBe(true)
  })
})

describe('furniture (findings 3, 6, 7)', () => {
  test('a template item is not put on top of an anchored item', () => {
    const plan = parseFloorPlan(dxf([...box(4000, 3000), insert('M-FURN', 'TABLE', [2000, 450])]))
    const pack = {
      items: {
        TABLE: { w: 1200, d: 700, h: 450, room: 'LIVING' as const },
        SOFA: { w: 2000, d: 900, h: 800, room: 'LIVING' as const }
      }
    }
    const placed = placeFurniture(plan, pack)
    const t = placed.find((p) => p.slot === 'TABLE')!
    for (const p of placed.filter((p) => p.slot !== 'TABLE')) {
      const [a, b] = [corners(t), corners(p)]
      const sep = (x: typeof a, y: typeof a) =>
        [x, y].some((poly) =>
          poly.some((c, i) => {
            const d = poly[(i + 1) % 4]!
            const [nx, ny] = [c.y - d.y, d.x - c.x]
            const pr = (s: typeof a) => s.map((q) => q.x * nx + q.y * ny)
            return Math.max(...pr(x)) <= Math.min(...pr(y)) + 1e-6 || Math.max(...pr(y)) <= Math.min(...pr(x)) + 1e-6
          })
        )
      expect(sep(a, b)).toBe(true)
    }
  })

  test('an anchored BED in one room does not stop the BED of another BED room', () => {
    const ents = [
      ...box(3000, 3000, 'BED'),
      // second bedroom to the right, sharing no wall
      poly('M-WALL', rect(5000 - 150, -150, 8150, 0)),
      poly('M-WALL', rect(8000, 0, 8150, 3000)),
      poly('M-WALL', rect(5000 - 150, 3000, 8150, 3150)),
      poly('M-WALL', rect(5000 - 150, 0, 5000, 3000)),
      poly('M-ROOM', rect(5000, 0, 8000, 3000)),
      text('M-ROOM', [6500, 1500], 'BED'),
      insert('M-FURN', 'BED', [1500, 1500])
    ]
    const placed = placeFurniture(parseFloorPlan(dxf(ents)), {
      items: { BED: { w: 1500, d: 2000, h: 500, room: 'BED' as const } }
    })
    expect(placed.filter((p) => p.slot === 'BED').map((p) => p.at.x < 4000)).toEqual([true, false])
  })

  test('an item that fills a room to within 50 mm is tried in the middle, not only against one end wall', () => {
    const plan = parseFloorPlan(dxf(box(1700, 1700)))
    const placed = placeFurniture(plan, { items: { TABLE: { w: 1600, d: 600, h: 400, room: 'LIVING' as const } } })
    expect(placed.map((p) => p.slot)).toEqual(['TABLE'])
  })

  test('in a U-shaped room an item whose corners are inside but whose body bridges the notch is refused', () => {
    const u: P[] = [
      [0, 0],
      [4000, 0],
      [4000, 3000],
      [3000, 3000],
      [3000, 1000],
      [1000, 1000],
      [1000, 3000],
      [0, 3000]
    ]
    const ents: Ent[] = [
      ...box(4000, 3000).filter((e) => e.layer === 'M-WALL'),
      poly('M-ROOM', u),
      text('M-ROOM', [500, 500], 'LIVING')
    ]
    const placed = placeFurniture(parseFloorPlan(dxf(ents)), {
      items: { RUG: { w: 3600, d: 1200, h: 20, room: 'LIVING' as const } }
    })
    expect(placed).toEqual([])
  })
})

describe('typed read errors (finding 9)', () => {
  test('a binary DWG throws CadDwgError; an unsupported $INSUNITS throws CadReadError that names it', () => {
    expect(() => parseFloorPlan('AC1018 binary')).toThrow(CadDwgError)
    const err = (() => {
      try {
        parseFloorPlan(dxf(box(4000, 3000), 3))
      } catch (e) {
        return e
      }
    })()
    expect(err).toBeInstanceOf(CadReadError)
    expect((err as Error).message).toContain('$INSUNITS 3')
  })
})
