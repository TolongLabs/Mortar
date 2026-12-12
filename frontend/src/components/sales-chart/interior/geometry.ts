import * as THREE from 'three'
import type { Box } from '../towerModel'
import type { Mm, Pt, PlanJson, Room, Wall } from '@mortar/core'

/** A rectangle of wall along its centreline: from `s`, `len` long, `y` above the floor, `h` tall (all mm). */
export interface Piece {
  s: number
  len: number
  y: number
  h: number
}

export const wallLength = (w: Wall) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)

/** Solid pieces of a wall split around its openings: full height between them, below sills, above heads. */
export function wallPieces(w: Wall): { solid: Piece[]; glass: Piece[]; gaps: Piece[] } {
  const len = wallLength(w)
  const solid: Piece[] = []
  const glass: Piece[] = []
  const gaps: Piece[] = []
  let cursor = 0
  const add = (list: Piece[], s: number, l: number, y: number, h: number) => {
    if (l > 1 && h > 1) list.push({ s, len: l, y, h })
  }
  for (const o of [...w.openings].sort((a, b) => a.offset - b.offset)) {
    const o0 = Math.max(cursor, Math.min(len, o.offset))
    const o1 = Math.min(len, o.offset + o.width)
    if (o1 <= o0) continue
    add(solid, cursor, o0 - cursor, 0, w.height)
    add(solid, o0, o1 - o0, 0, o.sill)
    add(solid, o0, o1 - o0, o.head, w.height - o.head)
    add(gaps, o0, o1 - o0, o.sill, o.head - o.sill)
    if (o.kind === 'window') add(glass, o0, o1 - o0, o.sill, o.head - o.sill)
    cursor = o1
  }
  add(solid, cursor, len - cursor, 0, w.height)
  return { solid, glass, gaps }
}

/** A box whose UVs run in tile repeats (mm / tileMm), so a texture keeps its real size on every face. */
export function tiledBox(x: Mm, y: Mm, z: Mm, tileMm: Mm): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(x, y, z)
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  // Face order: +x, -x, +y, -y, +z, -z; four vertices each.
  const dims: [number, number][] = [
    [z, y],
    [z, y],
    [x, z],
    [x, z],
    [x, y],
    [x, y]
  ]
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = dims[Math.floor(i / 4)]!
    uv.setXY(i, (uv.getX(i) * u) / tileMm, (uv.getY(i) * v) / tileMm)
  }
  return g
}

/** A room's floor in plan mm, its UVs in tile repeats. Stand it up with rotation-x = -PI/2. */
export function roomShape(room: Room, tileMm: Mm): THREE.ShapeGeometry {
  const g = new THREE.ShapeGeometry(new THREE.Shape(room.outline.map((p) => new THREE.Vector2(p.x, p.y))))
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tileMm, uv.getY(i) / tileMm)
  return g
}

export const planCentre = (plan: PlanJson): Pt => ({
  x: (plan.bounds.min.x + plan.bounds.max.x) / 2,
  y: (plan.bounds.min.y + plan.bounds.max.y) / 2
})

const area = (poly: Pt[]) =>
  Math.abs(
    poly.reduce((s, p, i) => s + (poly[(i + 1) % poly.length]!.x * p.y - p.x * poly[(i + 1) % poly.length]!.y), 0)
  ) / 2

/** Floor area of the indoor rooms, m². */
export const planArea = (plan: PlanJson): number =>
  Math.round(
    plan.rooms.filter((r) => r.type !== 'YARD' && r.type !== 'BALCONY').reduce((s, r) => s + area(r.outline), 0) / 1e6
  )

export interface Viewpoint {
  id: string
  label: string
  /** Plan mm: where the eye stands and what it looks at; heights in mm above the floor. */
  eye: { x: Mm; y: Mm; h: Mm }
  look: { x: Mm; y: Mm; h: Mm }
}

const TITLE: Record<string, string> = {
  'MASTER BED': 'Master Bedroom',
  BED: 'Bedroom',
  BATH: 'Bath',
  LIVING: 'Living',
  DINING: 'Dining',
  KITCHEN: 'Kitchen',
  YARD: 'Yard',
  BALCONY: 'Balcony'
}

/** An overview from outside the south wall (the tower's outside for every unit), then one standing point per room: the corner nearest the unit's middle, looking across. */
export function viewpoints(plan: PlanJson): Viewpoint[] {
  const c = planCentre(plan)
  const diag = Math.hypot(plan.bounds.max.x - plan.bounds.min.x, plan.bounds.max.y - plan.bounds.min.y)
  const out: Viewpoint[] = [
    {
      id: 'overview',
      label: 'Overview',
      eye: { x: c.x, y: plan.bounds.min.y - diag * 0.5, h: 1800 },
      look: { x: c.x, y: c.y, h: 900 }
    }
  ]
  const seen = new Map<string, number>()
  plan.rooms.forEach((r, i) => {
    const xs = r.outline.map((p) => p.x)
    const ys = r.outline.map((p) => p.y)
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }
    const eye = { x: c.x < mid.x ? x0 + 350 : x1 - 350, y: c.y < mid.y ? y0 + 350 : y1 - 350, h: 1500 }
    const n = (seen.get(r.type) ?? 0) + 1
    seen.set(r.type, n)
    const base = TITLE[r.type] ?? r.type
    out.push({
      id: `room-${i}`,
      label: n > 1 || plan.rooms.filter((q) => q.type === r.type).length > 1 ? `${base} ${n}` : base,
      eye,
      look: { ...mid, h: 900 }
    })
  })
  return out
}

/** The viewpoint a visitor lands in: the living room, else the first room. */
export const entryViewpoint = (vps: Viewpoint[], plan: PlanJson): Viewpoint =>
  vps[
    1 +
      Math.max(
        0,
        plan.rooms.findIndex((r) => r.type === 'LIVING')
      )
  ] ?? vps[0]!

const FLOOR_REPEAT_MM: Record<string, number> = {
  'textures/wood_floor_diff.webp': 9 * 175,
  'textures/laminate_floor_02_diff.webp': 8 * 190,
  'textures/interior_tiles_diff.webp': 3 * Math.SQRT2 * 300,
  'textures/long_white_tiles_diff.webp': 10 * 200
}

export function floorRepeatMm(file: string, fallback: number) {
  return FLOOR_REPEAT_MM[file] ?? fallback
}

export function wallTrim(wall: Wall) {
  const { solid, gaps, glass } = wallPieces(wall)
  const middle = wallLength(wall) / 2
  const skirting: Box[] = []
  const frames: Box[] = []
  for (const piece of solid) {
    if (piece.y !== 0) continue
    const height = Math.min(95, piece.h)
    skirting.push({
      center: [piece.s + piece.len / 2 - middle, height / 2, 0],
      size: [piece.len, height, wall.thickness + 28]
    })
  }
  for (const gap of gaps) {
    const window = glass.some((pane) => pane.s === gap.s)
    const width = Math.min(window ? 48 : 65, gap.len / 4, gap.h / 4)
    const depth = wall.thickness + 36
    const center = gap.s + gap.len / 2 - middle
    const foot = gap.y + (window ? width : 0)
    const height = gap.y + gap.h - width - foot
    for (const side of [-1, 1]) {
      frames.push({
        center: [center + (side * (gap.len - width)) / 2, foot + height / 2, 0],
        size: [width, height, depth]
      })
    }
    frames.push({ center: [center, gap.y + gap.h - width / 2, 0], size: [gap.len, width, depth] })
    if (!window) continue
    frames.push({ center: [center, gap.y + width / 2, 0], size: [gap.len, width, depth + 60] })
    const panes = Math.ceil(gap.len / 1200)
    for (let pane = 1; pane < panes; pane++) {
      frames.push({
        center: [gap.s + (gap.len * pane) / panes - middle, foot + height / 2, 0],
        size: [32, height, wall.thickness * 0.5]
      })
    }
  }
  return { skirting, frames }
}
