import type { Mm, Pt, PlanJson, RoomType, Wall } from './index'

/** One furniture item as the asset manifest describes it (box in mm; front faces local +z, back at -z). */
export interface PackItem {
  w: Mm
  d: Mm
  h: Mm
  room: RoomType
}
export interface Placed {
  slot: string
  /** Centre of the item's box in plan mm. */
  at: Pt
  /** Radians, counter-clockwise in plan, about `at`. At 0 the item's front faces plan -y. */
  rotation: number
  w: Mm
  d: Mm
}

const CLEAR = 900
const MARGIN = 30
/** Items that sit mid-room or hang from the ceiling; the rest stand back to a wall. */
const CENTRE = new Set(['RUG', 'COFFEE_TABLE', 'DINING_SET', 'LAMP'])
/** Larger things claim their wall first. */
const ORDER = [
  'MASTER_BED',
  'BED',
  'KITCHEN_RUN',
  'SOFA',
  'TV_UNIT',
  'DINING_SET',
  'MASTER_WARDROBE',
  'WARDROBE',
  'VANITY',
  'RUG',
  'COFFEE_TABLE',
  'LAMP'
]
const CORNER_FIRST = new Set(['PLANT', 'NIGHTSTAND', 'MASTER_NIGHTSTAND'])
const PUSH = [0, 40, 80, 120, 160, 200, 250, 300]
const STEP = 150

const rank = (slot: string) => {
  const i = ORDER.indexOf(slot)
  return i < 0 ? ORDER.length : i
}

const boxCorners = (at: Pt, rot: number, w: Mm, d: Mm): Pt[] =>
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1]
  ].map(([sx, sy]) => ({
    x: at.x + ((sx! * w) / 2) * Math.cos(rot) - ((sy! * d) / 2) * Math.sin(rot),
    y: at.y + ((sx! * w) / 2) * Math.sin(rot) + ((sy! * d) / 2) * Math.cos(rot)
  }))

/** Separating-axis test for two convex polygons; touching counts as clear. */
function overlap(p: Pt[], q: Pt[]): boolean {
  for (const poly of [p, q])
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!
      const b = poly[(i + 1) % poly.length]!
      const nx = a.y - b.y
      const ny = b.x - a.x
      const proj = (s: Pt[]) => s.map((c) => c.x * nx + c.y * ny)
      const [pa, qa] = [proj(p), proj(q)]
      if (Math.max(...pa) <= Math.min(...qa) || Math.max(...qa) <= Math.min(...pa)) return false
    }
  return true
}

function inside(pt: Pt, poly: Pt[]): boolean {
  let yes = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!
    const b = poly[j]!
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) yes = !yes
  }
  return yes
}

/** True when segments p-q and r-s cross at a point inside both (touching and overlapping do not count). */
function cross(p: Pt, q: Pt, r: Pt, s: Pt): boolean {
  const side = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  return side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0
}

function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** Distance from a convex polygon to a segment; 0 when they touch. */
function polySegDist(poly: Pt[], a: Pt, b: Pt): number {
  if (overlap(poly, [a, b, { x: b.x + 1e-6, y: b.y + 1e-6 }])) return 0
  let best = Math.min(...poly.map((c) => segDist(c, a, b)))
  for (const e of [a, b])
    for (let i = 0; i < poly.length; i++) best = Math.min(best, segDist(e, poly[i]!, poly[(i + 1) % poly.length]!))
  return best
}

const wallBox = (w: Wall): Pt[] => {
  const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1
  const nx = (-(w.b.y - w.a.y) / len) * (w.thickness / 2)
  const ny = ((w.b.x - w.a.x) / len) * (w.thickness / 2)
  return [
    { x: w.a.x + nx, y: w.a.y + ny },
    { x: w.b.x + nx, y: w.b.y + ny },
    { x: w.b.x - nx, y: w.b.y - ny },
    { x: w.a.x - nx, y: w.a.y - ny }
  ]
}

/**
 * Where each furniture item stands. An M-FURN anchor with the item's slot name wins; otherwise a
 * deterministic template puts the item in the first room of its type with room: against a wall,
 * inside the room, clear of walls and other items, and 900 mm from every door opening (measured from the wall face).
 * An item that finds no clear spot is left out rather than forced.
 */
export function placeFurniture(plan: PlanJson, pack: { items: Record<string, PackItem> }): Placed[] {
  const out: Placed[] = []
  for (const a of plan.anchors) {
    const it = pack.items[a.slot]
    if (!it) continue
    out.push({ slot: a.slot, at: a.at, rotation: a.rotation, w: it.w, d: it.d })
  }
  const anchorSet = new Set(out)
  const walls = plan.walls.map(wallBox)
  const doors = plan.walls.flatMap((w) => {
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1
    const at = (s: number): Pt => ({ x: w.a.x + ((w.b.x - w.a.x) * s) / len, y: w.a.y + ((w.b.y - w.a.y) * s) / len })
    return w.openings
      .filter((o) => o.kind === 'door')
      .map((o) => [at(o.offset), at(o.offset + o.width), w.thickness / 2] as const)
  })

  for (const room of plan.rooms) {
    const xs = room.outline.map((p) => p.x)
    const ys = room.outline.map((p) => p.y)
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    // an anchor inside this room (or in no room at all) stands in for the template's item of that slot
    const anchoredHere = new Set(
      out
        .filter(
          (o) => anchorSet.has(o) && (inside(o.at, room.outline) || !plan.rooms.some((r) => inside(o.at, r.outline)))
        )
        .map((o) => o.slot)
    )
    const items = Object.entries(pack.items)
      .filter(([slot, it]) => it.room === room.type && !anchoredHere.has(slot))
      .sort(([a], [b]) => rank(a) - rank(b) || (a < b ? -1 : 1))
    const mine: Placed[] = []
    const fits = (slot: string, at: Pt, rot: number, w: Mm, d: Mm): boolean => {
      const c = boxCorners(at, rot, w + MARGIN * 2, d + MARGIN * 2)
      const tight = boxCorners(at, rot, w, d)
      if (!tight.every((p) => inside(p, room.outline))) return false
      // all four corners inside is not enough in an L or U room: the box can still bridge a notch
      const ol = room.outline
      const core = boxCorners(at, rot, w - 2, d - 2)
      if (ol.some((v) => inside(v, core))) return false
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < ol.length; j++)
          if (cross(tight[i]!, tight[(i + 1) % 4]!, ol[j]!, ol[(j + 1) % ol.length]!)) return false
      if (slot === 'LAMP') return true
      if (walls.some((wb) => overlap(c, wb))) return false
      if (doors.some(([a, b, half]) => polySegDist(tight, a, b) < CLEAR + half - 1)) return false
      return ![...out, ...mine].some(
        (o) =>
          o.slot !== 'RUG' && slot !== 'RUG' && o.slot !== 'LAMP' && overlap(c, boxCorners(o.at, o.rotation, o.w, o.d))
      )
    }
    const cx = (x0 + x1) / 2
    const cy = (y0 + y1) / 2
    for (const [slot, it] of items) {
      let spot: Placed | null = null
      const put = (at: Pt, rotation: number, w = it.w, d = it.d) => {
        if (!spot && fits(slot, at, rotation, it.w, it.d)) spot = { slot, at, rotation, w, d }
      }
      if (CENTRE.has(slot)) put({ x: cx, y: cy }, 0)
      else {
        if (slot.endsWith('NIGHTSTAND')) {
          const bedSlot = slot === 'NIGHTSTAND' ? 'BED' : 'MASTER_BED'
          const bed = [...mine, ...out].find((m) => m.slot === bedSlot && inside(m.at, room.outline))
          if (bed)
            for (const side of [1, -1]) {
              const gap = bed.w / 2 + it.w / 2 + 50
              put(
                {
                  x: bed.at.x + Math.cos(bed.rotation) * gap * side,
                  y: bed.at.y + Math.sin(bed.rotation) * gap * side
                },
                bed.rotation
              )
            }
        }
        // Walls longest first; each with the item's back to it and its front facing the room.
        const sides = [
          { len: x1 - x0, rot: Math.PI, along: 'x', edge: y0, dir: 1 },
          { len: x1 - x0, rot: 0, along: 'x', edge: y1, dir: -1 },
          { len: y1 - y0, rot: Math.PI / 2, along: 'y', edge: x0, dir: 1 },
          { len: y1 - y0, rot: -Math.PI / 2, along: 'y', edge: x1, dir: -1 }
        ].sort((a, b) => b.len - a.len)
        for (const s of sides) {
          const across = it.d
          const long = it.w
          // fits() keeps MARGIN clear of the end walls, so start there; always try the middle and the far end
          const lo = (s.along === 'x' ? x0 : y0) + long / 2 + MARGIN
          const hi = (s.along === 'x' ? x1 : y1) - long / 2 - MARGIN
          const mid = (lo + hi) / 2
          const stops: number[] = []
          if (lo <= hi) {
            for (let v = lo; v <= hi; v += STEP) stops.push(v)
            stops.push(mid, hi)
            stops.sort((a, b) => a - b)
          }
          if (!CORNER_FIRST.has(slot)) stops.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b)
          for (const v of stops)
            for (const push of PUSH) {
              const depth = s.edge + s.dir * (across / 2 + push)
              put(s.along === 'x' ? { x: v, y: depth } : { x: depth, y: v }, s.rot)
              if (spot) break
            }
          if (spot) break
        }
      }
      if (spot) mine.push(spot)
    }
    out.push(...mine)
  }
  return out
}
