import { describe, expect, test } from 'vitest'
import { CadLayerError, parseFloorPlan } from '../index'
import { dxf, line, poly, roomEnts, text } from './dxf'

// Contract: run dir contracts/C.md (binding) + plan.md Amendments, Part C. DXF built in ./dxf.ts.
type Plan = ReturnType<typeof parseFloorPlan>
const area = (pts: { x: number; y: number }[]) =>
  pts.reduce((s, p, i) => s + (p.x * pts[(i + 1) % pts.length]!.y - pts[(i + 1) % pts.length]!.x * p.y), 0) / 2
const near = (p: { x: number; y: number }, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x, 0)
  expect(p.y).toBeCloseTo(y, 0)
}
const openings = (p: Plan) => p.walls.flatMap((w) => w.openings)

// A wall's opening as two points on the centreline, whichever end the wall starts at.
const span = (w: Plan['walls'][number], o: Plan['walls'][number]['openings'][number]) => {
  const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)
  const [ux, uy] = [(w.b.x - w.a.x) / len, (w.b.y - w.a.y) / len]
  return [o.offset, o.offset + o.width].map((t) => ({ x: w.a.x + ux * t, y: w.a.y + uy * t }))
}
const sorted = (v: number[]) => [...v].sort((p, q) => p - q)

describe('parseFloorPlan', () => {
  test('four wall solids give four centreline walls: thickness, height, no end-cap walls, no warnings', () => {
    const plan = parseFloorPlan(dxf(roomEnts()))
    expect(plan.version).toBe(1)
    expect(plan.units).toBe('mm')
    expect(plan.walls).toHaveLength(4)
    for (const w of plan.walls) {
      expect(w.thickness).toBeCloseTo(150, 0)
      expect(w.height).toBe(2800)
    }
    expect(plan.warnings).toEqual([])
    expect(plan.bounds.min.x).toBeLessThanOrEqual(0)
    expect(plan.bounds.max.x).toBeGreaterThanOrEqual(4000)
    expect(plan.bounds.max.y).toBeGreaterThanOrEqual(3000)
  })

  test('walls run along the room edges (centrelines at 75 mm outside the room)', () => {
    const plan = parseFloorPlan(dxf(roomEnts()))
    const horizontal = plan.walls.filter((w) => Math.abs(w.a.y - w.b.y) < 1).map((w) => w.a.y)
    const vertical = plan.walls.filter((w) => Math.abs(w.a.x - w.b.x) < 1).map((w) => w.a.x)
    expect(sorted(horizontal).map(Math.round)).toEqual([-75, 3075])
    expect(sorted(vertical).map(Math.round)).toEqual([-75, 4075])
  })

  test('room outline, type and furniture anchor', () => {
    const plan = parseFloorPlan(dxf(roomEnts()))
    expect(plan.rooms).toHaveLength(1)
    expect(plan.rooms[0]).toMatchObject({ type: 'LIVING', label: 'LIVING' })
    expect(Math.abs(area(plan.rooms[0]!.outline))).toBeCloseTo(4000 * 3000, -2)
    expect(plan.anchors).toHaveLength(1)
    expect(plan.anchors[0]!.slot).toBe('SOFA')
    near(plan.anchors[0]!.at, 1000, 1000)
    expect(plan.anchors[0]!.rotation).toBeCloseTo(Math.PI / 2, 5)
  })

  test('door and window attach to the wall they overlap: offset = near edge, width, sill, head', () => {
    const plan = parseFloorPlan(dxf(roomEnts()))
    expect(openings(plan)).toHaveLength(2)
    const doorWall = plan.walls.find((w) => w.openings.some((o) => o.kind === 'door'))!
    const door = doorWall.openings.find((o) => o.kind === 'door')!
    expect(door.width).toBeCloseTo(900, 0)
    expect([door.sill, door.head]).toEqual([0, 2100])
    const dx = sorted(span(doorWall, door).map((p) => p.x))
    expect(dx[0]).toBeCloseTo(1000, 0)
    expect(dx[1]).toBeCloseTo(1900, 0)
    expect(Math.abs(doorWall.a.y - doorWall.b.y)).toBeLessThan(1) // the bottom wall
    expect(doorWall.a.y).toBeCloseTo(-75, 0)

    const winWall = plan.walls.find((w) => w.openings.some((o) => o.kind === 'window'))!
    const win = winWall.openings.find((o) => o.kind === 'window')!
    expect(win.width).toBeCloseTo(1500, 0)
    expect([win.sill, win.head]).toEqual([900, 2100])
    const wy = sorted(span(winWall, win).map((p) => p.y))
    expect(wy[0]).toBeCloseTo(500, 0)
    expect(wy[1]).toBeCloseTo(2000, 0)
    expect(winWall.a.x).toBeCloseTo(4075, 0)
  })

  test('openings stay inside their wall', () => {
    const plan = parseFloorPlan(dxf(roomEnts()))
    for (const w of plan.walls)
      for (const o of w.openings) {
        expect(o.offset).toBeGreaterThanOrEqual(0)
        expect(o.offset + o.width).toBeLessThanOrEqual(Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) + 1)
      }
  })

  test('room outlines are returned counter-clockwise even when drawn clockwise', () => {
    for (const r of parseFloorPlan(dxf(roomEnts())).rooms) expect(area(r.outline)).toBeGreaterThan(0)
  })

  test('inch and metre drawings are converted to mm; missing units assumed mm with a warning', () => {
    const wallOf = (p: Plan) => p.walls.find((w) => w.openings.some((o) => o.kind === 'door'))!
    for (const [k, units] of [
      [1 / 25.4, 1],
      [0.001, 6]
    ] as const) {
      const plan = parseFloorPlan(dxf(roomEnts(k), units))
      expect(wallOf(plan).thickness).toBeCloseTo(150, 0)
      expect(wallOf(plan).openings.find((o) => o.kind === 'door')!.width).toBeCloseTo(900, 0)
    }
    const none = parseFloorPlan(dxf(roomEnts(), null))
    expect(none.walls[0]!.thickness).toBeCloseTo(150, 0)
    expect(none.warnings.join(' ')).toMatch(/unit/i)
  })

  test('multi-word room types and a room with no recognised type', () => {
    const plan = parseFloorPlan(
      dxf([
        ...roomEnts().filter((e) => e.layer !== 'M-ROOM'),
        poly('M-ROOM', [
          [0, 0],
          [2000, 0],
          [2000, 3000],
          [0, 3000]
        ]),
        text('M-ROOM', [1000, 1500], 'MASTER BED'),
        poly('M-ROOM', [
          [2000, 0],
          [4000, 0],
          [4000, 3000],
          [2000, 3000]
        ]),
        text('M-ROOM', [3000, 1500], 'STUDY')
      ])
    )
    expect(plan.rooms.map((r) => r.type)).toEqual(['MASTER BED'])
    expect(plan.warnings.join(' ')).toMatch(/STUDY/)
  })

  test('a door that cuts no wall is a warning and creates no opening', () => {
    const plan = parseFloorPlan(dxf([...roomEnts(), line('M-DOOR', [9000, 9000], [9900, 9000])]))
    expect(openings(plan)).toHaveLength(2)
    expect(plan.warnings.join(' ')).toMatch(/door/i)
  })

  test('M-FURN is optional', () => {
    const plan = parseFloorPlan(dxf(roomEnts().filter((e) => e.layer !== 'M-FURN')))
    expect(plan.anchors).toEqual([])
  })

  test('deterministic', () => {
    expect(parseFloorPlan(dxf(roomEnts()))).toEqual(parseFloorPlan(dxf(roomEnts())))
  })
})

describe('plain errors', () => {
  const err = (text_: string): CadLayerError => {
    try {
      parseFloorPlan(text_)
    } catch (e) {
      return e as CadLayerError
    }
    throw new Error('expected parseFloorPlan to throw')
  }

  test('wrong layer names: CadLayerError lists what is missing and what was found', () => {
    const e = err(
      dxf([
        poly('A-WALL', [
          [0, 0],
          [1, 0],
          [1, 1]
        ]),
        text('NOTES', [0, 0], 'x')
      ])
    )
    expect(e).toBeInstanceOf(CadLayerError)
    expect(e.missing).toEqual(expect.arrayContaining(['M-WALL', 'M-ROOM']))
    expect(e.found).toEqual(expect.arrayContaining(['A-WALL', 'NOTES']))
    expect(e.message).toMatch(/M-WALL/)
    expect(e.message).toMatch(/A-WALL/)
  })

  test('only M-ROOM missing', () => {
    const e = err(dxf(roomEnts().filter((x) => x.layer !== 'M-ROOM')))
    expect(e.missing).toEqual(['M-ROOM'])
  })

  test('empty, PDF text and binary DWG are refused with a CadLayerError or Error, never a TypeError', () => {
    for (const bad of ['', '%PDF-1.7 not a drawing', 'AC1018\u0000\u0000binary dwg']) {
      expect(() => parseFloorPlan(bad)).toThrow(Error)
      expect(() => parseFloorPlan(bad)).not.toThrow(TypeError)
    }
  })
})
