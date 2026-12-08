import { describe, expect, test } from 'vitest'
import { parseFloorPlan } from '../index'
import { placeFurniture } from '../furniture'
import { dxf, roomEnts } from './dxf'

// contracts/C.md "round 2": placeFurniture(plan, pack) -> {slot, at (box centre), rotation (rad), w, d}[].
const pack = {
  items: {
    SOFA: { w: 2000, d: 900, h: 800, room: 'LIVING' as const },
    TABLE: { w: 1200, d: 700, h: 450, room: 'LIVING' as const }
  }
}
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
const noAnchors = () => parseFloorPlan(dxf(roomEnts().filter((e) => e.layer !== 'M-FURN')))

describe('placeFurniture', () => {
  test('anchors win: the SOFA anchor is used where the drawing puts it', () => {
    const placed = placeFurniture(parseFloorPlan(dxf(roomEnts())), pack)
    const sofa = placed.find((p) => p.slot === 'SOFA')!
    expect(sofa.at.x).toBeCloseTo(1000, 0)
    expect(sofa.at.y).toBeCloseTo(1000, 0)
    expect(sofa.rotation).toBeCloseTo(Math.PI / 2, 5)
  })

  test('no anchors: a template places each LIVING item inside the room, never crossing a wall', () => {
    const placed = placeFurniture(noAnchors(), pack)
    expect(placed.map((p) => p.slot).sort()).toEqual(['SOFA', 'TABLE'])
    for (const f of placed)
      for (const c of corners(f)) {
        expect(c.x).toBeGreaterThanOrEqual(-1)
        expect(c.x).toBeLessThanOrEqual(4001)
        expect(c.y).toBeGreaterThanOrEqual(-1)
        expect(c.y).toBeLessThanOrEqual(3001)
      }
  })

  test('no anchors: every item stays 900 mm clear of the door (x 1000..1900 on y = 0)', () => {
    for (const f of placeFurniture(noAnchors(), pack)) {
      const cs = corners(f)
      // distance from the door segment to the box's bounding box (conservative for rotated boxes)
      const [x0, x1] = [Math.min(...cs.map((c) => c.x)), Math.max(...cs.map((c) => c.x))]
      const y0 = Math.min(...cs.map((c) => c.y))
      const dx = Math.max(0, x0 - 1900, 1000 - x1)
      expect(Math.hypot(dx, y0)).toBeGreaterThanOrEqual(900 - 1)
    }
  })

  test('items for rooms the plan does not have are not placed; same input, same output', () => {
    const bathOnly = { items: { VANITY: { w: 600, d: 450, h: 850, room: 'BATH' as const } } }
    expect(placeFurniture(noAnchors(), bathOnly)).toEqual([])
    expect(placeFurniture(noAnchors(), pack)).toEqual(placeFurniture(noAnchors(), pack))
  })
})
