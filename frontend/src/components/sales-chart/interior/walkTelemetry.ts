/**
 * `window.__mortarWalkIn`: when a walk-in started, when its room was ready and shown, when the camera settled, and the
 * canvas frames in between. Written only while the Building view is mounted; every function is a no-op without it.
 */
export interface MortarWalkIn {
  start: number | null
  ready: number | null
  shown: number | null
  settled: number | null
  /** [time, progress, x, y, z], one per canvas frame rendered from start to settled. */
  frames: [number, number, number, number, number][]
  /** The last 600 canvas render timestamps, walk-in or not. */
  rendered: number[]
  unitPoint: (code: string) => { x: number; y: number } | null
}

declare global {
  interface Window {
    __mortarWalkIn?: MortarWalkIn
  }
}

const RING = 600
const tel = () => (typeof window === 'undefined' ? undefined : window.__mortarWalkIn)
let pick: { code: string; t: number } | null = null

export function mountTelemetry(): () => void {
  const object: MortarWalkIn = {
    start: null,
    ready: null,
    shown: null,
    settled: null,
    frames: [],
    rendered: [],
    unitPoint: () => null
  }
  window.__mortarWalkIn = object
  return () => {
    if (window.__mortarWalkIn === object) delete window.__mortarWalkIn
  }
}

export function setUnitPoint(fn: MortarWalkIn['unitPoint']) {
  const t = tel()
  if (t) t.unitPoint = fn
}

/** The click that selected `code`; the next walk-in for that unit starts at this time. */
export function notePick(code: string) {
  pick = { code, t: performance.now() }
}

/** The click time when `code` was just picked on the tower, else `fallback` (a Grid selection has no click time here). */
export function startFor(code: string, fallback: number): number {
  const p = pick
  pick = null
  return p && p.code === code && fallback - p.t < 10000 ? p.t : fallback
}

export function beginWalk(start: number) {
  const t = tel()
  if (!t) return
  t.start = start
  t.ready = t.shown = t.settled = null
  t.frames = []
}
export function markReady(now: number) {
  const t = tel()
  if (t && t.start !== null && t.ready === null) t.ready = now
}
export function markShown(now: number) {
  const t = tel()
  if (t && t.start !== null && t.shown === null) t.shown = now
}
export function markSettled(now: number) {
  const t = tel()
  if (t && t.start !== null && t.settled === null) t.settled = now
}
export function pushFrame(frame: [number, number, number, number, number]) {
  tel()?.frames.push(frame)
}
export function pushRendered(now: number) {
  const t = tel()
  if (!t) return
  t.rendered.push(now)
  if (t.rendered.length > RING) t.rendered.shift()
}
