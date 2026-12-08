// @ts-expect-error the dxf package ships no types; we type the parts we use below
import { Helper } from 'dxf'

export type Mm = number
export interface Pt {
  x: Mm
  y: Mm
}
export interface Opening {
  kind: 'door' | 'window'
  offset: Mm
  width: Mm
  sill: Mm
  head: Mm
}
export interface Wall {
  a: Pt
  b: Pt
  thickness: Mm
  height: Mm
  openings: Opening[]
}
export type RoomType = 'LIVING' | 'DINING' | 'KITCHEN' | 'BED' | 'MASTER BED' | 'BATH' | 'YARD' | 'BALCONY'
export interface Room {
  type: RoomType
  label: string
  outline: Pt[]
}
export interface FurnAnchor {
  slot: string
  at: Pt
  rotation: number
}
export interface PlanJson {
  version: 1
  units: 'mm'
  bounds: { min: Pt; max: Pt }
  walls: Wall[]
  rooms: Room[]
  anchors: FurnAnchor[]
  warnings: string[]
}
export interface SitePlanJson {
  version: 1
  units: Array<{ unit: string; layout: string; outline: Pt[] }>
  warnings: string[]
}

export class CadLayerError extends Error {
  constructor(
    public found: string[],
    public missing: string[]
  ) {
    super(
      `The drawing is missing ${missing.join(', ')}. Layers found: ${found.length ? found.join(', ') : 'none'}. ` +
        'Draw the shapes on the layers named in docs/cad and upload again.'
    )
    this.name = 'CadLayerError'
  }
}

/** A file that is the wrong kind of drawing (binary DWG): the uploader should save it as DXF. */
export class CadDwgError extends Error {
  constructor() {
    super('This is a binary DWG file. Save as DXF from AutoCAD (File > Save As > DXF) and upload that.')
    this.name = 'CadDwgError'
  }
}
/** A DXF that cannot be used for a reason the uploader can fix; the message says what. */
export class CadReadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CadReadError'
  }
}

const ROOM_TYPES: RoomType[] = ['LIVING', 'DINING', 'KITCHEN', 'BED', 'MASTER BED', 'BATH', 'YARD', 'BALCONY']
const WALL_HEIGHT = 2800
const MIN_T = 75
const MAX_T = 300
const END_CAP = 350
const OPENING_TOL = 50
const FALLBACK_T = 100
const UNIT_SCALE: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 }

// ---- reading the DXF -------------------------------------------------------------------------

interface Shape {
  layer: string
  pts: Pt[]
  closed: boolean
  arc: boolean[]
} // arc[i]: edge i -> i+1 came from a bulge
interface Label {
  layer: string
  at: Pt
  text: string
}
interface DxfEntity {
  type: string
  layer?: string
  vertices?: { x: number; y: number; bulge?: number }[]
  closed?: boolean
  start?: { x: number; y: number }
  end?: { x: number; y: number }
  x?: number
  y?: number
  string?: string
  block?: string
  rotation?: number
}
interface Parsed {
  header?: { insUnits?: number }
  entities?: DxfEntity[]
}
interface Raw {
  layers: string[]
  shapes: Shape[]
  lines: { layer: string; a: Pt; b: Pt }[]
  labels: Label[]
  inserts: { layer: string; name: string; at: Pt; rot: number }[]
  warnings: string[]
}

const round = (v: number) => Math.round(v * 100) / 100
const P = (x: number, y: number, k: number): Pt => ({ x: round(x * k), y: round(y * k) })

function readDxf(text: string): Raw {
  if (/^AC10\d\d/.test(text)) throw new CadDwgError()
  let parsed: Parsed
  try {
    parsed = (new Helper(text) as { parsed: Parsed }).parsed
  } catch {
    throw new CadReadError('This file is not a readable DXF drawing. Save as DXF from AutoCAD and upload that.')
  }
  const warnings: string[] = []
  const iu = parsed.header?.insUnits
  let k = 1
  if (iu === undefined || iu === 0) warnings.push('The drawing has no unit setting ($INSUNITS); assuming millimetres.')
  else if (UNIT_SCALE[iu]) k = UNIT_SCALE[iu]!
  else
    throw new CadReadError(
      `The drawing uses a unit this tool cannot convert ($INSUNITS ${iu}). Use millimetres, centimetres, metres, inches or feet.`
    )

  const raw: Raw = { layers: [], shapes: [], lines: [], labels: [], inserts: [], warnings }
  const seen = new Set<string>()
  for (const e of parsed.entities ?? []) {
    const layer = e.layer ?? '0'
    seen.add(layer)
    if (e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') {
      const vs = e.vertices ?? []
      const pts: Pt[] = []
      const arc: boolean[] = []
      const n = vs.length
      for (let i = 0; i < n; i++) {
        const v = vs[i]!
        pts.push(P(v.x, v.y, k))
        const w = vs[(i + 1) % n]!
        const last = i === n - 1
        if (v.bulge && (!last || e.closed) && Math.hypot(w.x - v.x, w.y - v.y) > 1e-6) {
          const th = 4 * Math.atan(v.bulge)
          const steps = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 12)))
          const dx = w.x - v.x,
            dy = w.y - v.y
          const d = Math.hypot(dx, dy)
          const h = d / 2 / Math.tan(th / 2)
          const cx = (v.x + w.x) / 2 - (dy / d) * h,
            cy = (v.y + w.y) / 2 + (dx / d) * h
          arc.push(true)
          for (let s = 1; s < steps; s++) {
            const a = (th * s) / steps
            const rx = v.x - cx,
              ry = v.y - cy
            pts.push(P(cx + rx * Math.cos(a) - ry * Math.sin(a), cy + rx * Math.sin(a) + ry * Math.cos(a), k))
            arc.push(true)
          }
        } else arc.push(false)
      }
      raw.shapes.push({ layer, pts, closed: !!e.closed, arc })
    } else if (e.type === 'LINE') {
      if (e.start && e.end) raw.lines.push({ layer, a: P(e.start.x, e.start.y, k), b: P(e.end.x, e.end.y, k) })
    } else if (e.type === 'TEXT' || e.type === 'MTEXT')
      raw.labels.push({ layer, at: P(e.x ?? 0, e.y ?? 0, k), text: cleanText(e.string ?? '') })
    else if (e.type === 'INSERT')
      raw.inserts.push({
        layer,
        name: e.block ?? '',
        at: P(e.x ?? 0, e.y ?? 0, k),
        rot: ((e.rotation ?? 0) * Math.PI) / 180
      })
  }
  raw.layers = [...seen]
  return raw
}

// MTEXT formatting codes: \fArial; \P (new paragraph), {braces}
function cleanText(s: string): string {
  return s
    .replace(/\\P/g, ' ')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// ---- geometry --------------------------------------------------------------------------------

const area2 = (pts: Pt[]) =>
  pts.reduce((s, p, i) => s + (p.x * pts[(i + 1) % pts.length]!.y - pts[(i + 1) % pts.length]!.x * p.y), 0)
function ccw(s: Shape): Shape {
  if (area2(s.pts) >= 0) return s
  // reversing: edge i (i -> i+1) becomes edge n-1-i-ish; arc flags follow
  const n = s.pts.length
  const pts = [...s.pts].reverse()
  const arc = Array.from({ length: n }, (_, j) => s.arc[(n - 2 - j + n) % n]!)
  return { ...s, pts, arc }
}
function inside(p: Pt, poly: Pt[]): boolean {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!,
      b = poly[j]!
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c
  }
  return c
}

interface Edge {
  a: Pt
  b: Pt
  len: number
  ux: number
  uy: number
  arc: boolean
  covered: [number, number][]
}

function edgesOf(s: Shape): Edge[] {
  const n = s.pts.length
  return s.pts.map((a, i) => {
    const b = s.pts[(i + 1) % n]!
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    return {
      a,
      b,
      len,
      ux: len ? (b.x - a.x) / len : 0,
      uy: len ? (b.y - a.y) / len : 0,
      arc: s.arc[i] ?? false,
      covered: []
    }
  })
}

/** Pair opposite parallel faces (75-300 mm apart) of CCW outlines into centreline segments. */
function decompose(shapes: Shape[], warnings: string[]): Wall[] {
  const walls: Wall[] = []
  for (const sh of shapes) {
    const E = edgesOf(sh)
    const cand: { i: number; j: number; lo: number; hi: number; d: number; xlo: number; xhi: number }[] = []
    for (let i = 0; i < E.length; i++)
      for (let j = i + 1; j < E.length; j++) {
        const ei = E[i]!,
          ej = E[j]!
        if (ei.len < OPENING_TOL || ej.len < OPENING_TOL) continue
        if (ei.ux * ej.ux + ei.uy * ej.uy > -Math.cos(Math.PI / 180)) continue // must run the opposite way
        // distance of ej's points to line of ei, left of ei positive (interior side for CCW)
        const dist = (p: Pt) => -ei.uy * (p.x - ei.a.x) + ei.ux * (p.y - ei.a.y)
        const d = (dist(ej.a) + dist(ej.b)) / 2
        if (d < MIN_T || d > MAX_T || Math.abs(dist(ej.a) - dist(ej.b)) > 2) continue
        const proj = (p: Pt) => ei.ux * (p.x - ei.a.x) + ei.uy * (p.y - ei.a.y)
        const lo = Math.max(0, Math.min(proj(ej.a), proj(ej.b)))
        const hi = Math.min(ei.len, Math.max(proj(ej.a), proj(ej.b)))
        // extend to the outer face when the overhang is a corner square (<= one thickness), so L corners stay closed
        const pa = Math.min(proj(ej.a), proj(ej.b)),
          pb = Math.max(proj(ej.a), proj(ej.b))
        const xlo = Math.min(0, pa),
          xhi = Math.max(ei.len, pb)
        if (hi - lo >= OPENING_TOL)
          cand.push({ i, j, lo, hi, d, xlo: lo - xlo <= d + 1 ? xlo : lo, xhi: xhi - hi <= d + 1 ? xhi : hi })
      }
    cand.sort((p, q) => q.hi - q.lo - (p.hi - p.lo) || p.i - q.i || p.j - q.j)
    const clash = (e: Edge, lo: number, hi: number) =>
      e.covered.some(([a, b]) => Math.min(b, hi) - Math.max(a, lo) > OPENING_TOL)
    for (const c of cand) {
      const ei = E[c.i]!,
        ej = E[c.j]!
      // interval on ej in its own frame
      const pj = (p: Pt) => ej.ux * (p.x - ej.a.x) + ej.uy * (p.y - ej.a.y)
      const jl = Math.min(pj(pt(ei, c.lo)), pj(pt(ei, c.hi))),
        jh = Math.max(pj(pt(ei, c.lo)), pj(pt(ei, c.hi)))
      if (clash(ei, c.lo, c.hi) || clash(ej, jl, jh)) continue
      ei.covered.push([c.lo, c.hi])
      ej.covered.push([jl, jh])
      const nx = -ei.uy,
        ny = ei.ux
      const a0 = pt(ei, c.xlo),
        b0 = pt(ei, c.xhi)
      const a = P(a0.x + (nx * c.d) / 2, a0.y + (ny * c.d) / 2, 1),
        b = P(b0.x + (nx * c.d) / 2, b0.y + (ny * c.d) / 2, 1)
      const swap = a.x > b.x || (a.x === b.x && a.y > b.y) // stable direction: start = left/bottom end
      walls.push({
        a: swap ? b : a,
        b: swap ? a : b,
        thickness: round(c.d),
        height: WALL_HEIGHT,
        openings: []
      })
    }
    const paired = E.filter((e) => e.covered.length > 0)
    const ends = paired.flatMap((e) => [e.a, e.b])
    const near = (p: Pt) => ends.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1)
    let arcWarned = false
    const fallback = (e: Edge, from: number, to: number) => {
      const a = pt(e, from),
        b = pt(e, to)
      if (e.arc) {
        if (!arcWarned) warnings.push('A curved wall was approximated by 100 mm straight walls.')
        arcWarned = true
      } else
        warnings.push(
          `A wall edge near (${Math.round(a.x)}, ${Math.round(a.y)}) could not be paired with an opposite face; drawn as a ${FALLBACK_T} mm wall.`
        )
      walls.push({ a, b, thickness: FALLBACK_T, height: WALL_HEIGHT, openings: [] })
    }
    for (const e of E) {
      if (e.len < 1) continue
      if (!e.covered.length) {
        if (e.len < END_CAP && near(e.a) && near(e.b)) continue // end cap
        fallback(e, 0, e.len)
        continue
      }
      // part-paired edge: draw only the stretches left over, except a corner square at either end
      const merged: [number, number][] = []
      for (const [a, b] of [...e.covered].sort((p, q) => p[0] - q[0])) {
        const last = merged[merged.length - 1]
        if (last && a <= last[1]) last[1] = Math.max(last[1], b)
        else merged.push([a, b])
      }
      let at = 0
      for (const [a, b] of [...merged, [e.len, e.len] as [number, number]]) {
        const corner = (at === 0 || a === e.len) && a - at <= MAX_T + 1
        if (a - at >= OPENING_TOL && !corner) fallback(e, at, a)
        at = Math.max(at, b)
      }
    }
  }
  return walls
}
const pt = (e: Edge, t: number): Pt => ({ x: e.a.x + e.ux * t, y: e.a.y + e.uy * t })

function openingEnds(raw: Raw, layer: string): { a: Pt; b: Pt }[] {
  const out = raw.lines.filter((l) => l.layer === layer).map((l) => ({ a: l.a, b: l.b }))
  const mid = (p: Pt, q: Pt): Pt => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 })
  for (const s of raw.shapes.filter((x) => x.layer === layer)) {
    if (s.pts.length === 2) out.push({ a: s.pts[0]!, b: s.pts[1]! })
    else if (s.pts.length === 4 && s.closed) {
      const [p0, p1, p2, p3] = s.pts as [Pt, Pt, Pt, Pt]
      const long01 = Math.hypot(p1.x - p0.x, p1.y - p0.y) >= Math.hypot(p2.x - p1.x, p2.y - p1.y)
      out.push(long01 ? { a: mid(p0, p3), b: mid(p1, p2) } : { a: mid(p0, p1), b: mid(p3, p2) })
    }
  }
  return out
}

function attach(
  walls: Wall[],
  raw: Raw,
  layer: string,
  kind: Opening['kind'],
  sill: number,
  head: number,
  warnings: string[]
) {
  for (const { a, b } of openingEnds(raw, layer)) {
    let best: { w: Wall; score: number; lo: number; hi: number } | null = null
    const room = (c: { lo: number; hi: number }) => c.hi - c.lo
    for (const w of walls) {
      const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)
      const ux = (w.b.x - w.a.x) / len,
        uy = (w.b.y - w.a.y) / len
      const t = (p: Pt) => ux * (p.x - w.a.x) + uy * (p.y - w.a.y)
      const perp = (p: Pt) => Math.abs(-uy * (p.x - w.a.x) + ux * (p.y - w.a.y))
      const lo = Math.min(t(a), t(b)),
        hi = Math.max(t(a), t(b))
      const score = Math.max(perp(a), perp(b))
      if (score > w.thickness / 2 + OPENING_TOL) continue
      const cand = { w, score, lo: Math.max(0, lo), hi: Math.min(len, hi) }
      if (room(cand) < OPENING_TOL) continue // past the end of this wall, or only touching it
      // nearer wins; on a tie (a split wall) the wall with more of the opening on it
      if (!best || score < best.score - 1e-6 || (score <= best.score + 1e-6 && room(cand) > room(best))) best = cand
    }
    if (best) best.w.openings.push({ kind, offset: round(best.lo), width: round(best.hi - best.lo), sill, head })
    else warnings.push(`A ${kind} near (${Math.round(a.x)}, ${Math.round(a.y)}) does not cut any wall and was ignored.`)
  }
  for (const w of walls) w.openings.sort((p, q) => p.offset - q.offset)
}

// ---- public parsers --------------------------------------------------------------------------

const closedOn = (raw: Raw, layer: string) =>
  raw.shapes.filter((s) => s.layer === layer && s.closed && s.pts.length >= 3).map(ccw)

export function parseFloorPlan(dxfText: string): PlanJson {
  const raw = readDxf(dxfText)
  const walls0 = closedOn(raw, 'M-WALL')
  const rooms0 = closedOn(raw, 'M-ROOM')
  const missing = [...(walls0.length ? [] : ['M-WALL']), ...(rooms0.length ? [] : ['M-ROOM'])]
  if (missing.length) throw new CadLayerError(raw.layers, missing)

  const warnings = [...raw.warnings]
  const walls = decompose(walls0, warnings)
  attach(walls, raw, 'M-DOOR', 'door', 0, 2100, warnings)
  attach(walls, raw, 'M-WINDOW', 'window', 900, 2100, warnings)

  const rooms: Room[] = []
  const labels = raw.labels.filter((l) => l.layer === 'M-ROOM')
  for (const r of rooms0) {
    const lab = labels.find((l) => inside(l.at, r.pts))
    if (!lab) warnings.push('A room outline has no room-type text and was skipped.')
    else if (!ROOM_TYPES.includes(lab.text.toUpperCase() as RoomType))
      warnings.push(
        `Room text "${lab.text}" is not a known room type (${ROOM_TYPES.join(', ')}); the room was skipped.`
      )
    else rooms.push({ type: lab.text.toUpperCase() as RoomType, label: lab.text, outline: r.pts })
  }

  const anchors = raw.inserts
    .filter((n) => n.layer === 'M-FURN')
    .map((n) => ({ slot: n.name, at: n.at, rotation: n.rot }))

  const all = [...walls0.flatMap((s) => s.pts), ...rooms.flatMap((r) => r.outline), ...anchors.map((a) => a.at)]
  // a loop, not Math.min(...): a detailed drawing has more points than a call can take as arguments
  const bounds = { min: { x: Infinity, y: Infinity }, max: { x: -Infinity, y: -Infinity } }
  for (const p of all) {
    bounds.min.x = Math.min(bounds.min.x, p.x)
    bounds.min.y = Math.min(bounds.min.y, p.y)
    bounds.max.x = Math.max(bounds.max.x, p.x)
    bounds.max.y = Math.max(bounds.max.y, p.y)
  }
  return { version: 1, units: 'mm', bounds, walls, rooms, anchors, warnings }
}

export function parseSitePlan(dxfText: string): SitePlanJson {
  const raw = readDxf(dxfText)
  const outlines = closedOn(raw, 'M-UNIT')
  if (!outlines.length) throw new CadLayerError(raw.layers, ['M-UNIT'])
  const warnings = [...raw.warnings]
  const labels = raw.labels.filter((l) => l.layer.startsWith('M-UNIT'))
  const units: SitePlanJson['units'] = []
  for (const o of outlines) {
    const lab = labels.find((l) => inside(l.at, o.pts))
    const [unit, ...rest] = (lab?.text ?? '').split(' ')
    if (!unit || !rest.length)
      warnings.push(
        `A unit outline has no "<UNIT> <LAYOUT>" text${lab ? ` (found "${lab.text}")` : ''} and was skipped.`
      )
    else units.push({ unit, layout: rest.join(' '), outline: o.pts })
  }
  return { version: 1, units, warnings }
}
export { resolveLayout } from './layouts'
export type { LayoutRule } from './layouts'
export { interiorOffer } from './renovation'
export type { RenovationPackage } from './renovation'
