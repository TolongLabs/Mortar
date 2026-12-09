import type { PlanJson } from '@mortar/core'

/** The walk-in's path, clock and plan-to-world frame: pure maths, no three.js and no browser. Units: metres, degrees, ms. */
export type Vec3 = [number, number, number]
export interface Pose {
  pos: Vec3
  look: Vec3
  fov: number
}

/** Stage 1 (the glide) ends here; the camera is at the second waypoint. */
export const GLIDE_MS = 1500
/** The camera is at the unit's threshold (third waypoint) here. */
export const THRESHOLD_MS = 2300
/** Stage 2 ends here; the camera is at the entry viewpoint. */
export const TOTAL_MS = 4000
/** The earliest clock time at which a prepared room may be shown. */
export const REVEAL_AT_MS = 600
/** The clock never passes this while the room is not shown. */
export const HOLD_MS = 1400
/** The tower's slab top sits at the floor line; the interior stands this far (mm) above it so the two never z-fight. */
export const SLAB_LIFT = 25

const TIMES = [0, GLIDE_MS, THRESHOLD_MS, TOTAL_MS] as const

/** Plan mm to world metres for a unit standing at `place`. */
export function interiorFrame(plan: PlanJson, place: { center: Vec3; size: [number, number]; back: boolean }) {
  const c = {
    x: (plan.bounds.min.x + plan.bounds.max.x) / 2,
    y: (plan.bounds.min.y + plan.bounds.max.y) / 2
  }
  const w = plan.bounds.max.x - plan.bounds.min.x
  const d = plan.bounds.max.y - plan.bounds.min.y
  const s = 0.001 * Math.min(1, (0.96 * place.size[0]) / (w * 0.001), (0.96 * place.size[1]) / (d * 0.001))
  const sign = place.back ? -1 : 1
  const toWorld = (p: { x: number; y: number; h: number }): Vec3 => [
    sign * (p.x - c.x) * s + place.center[0],
    (p.h + SLAB_LIFT) * s + place.center[1],
    sign * -(p.y - c.y) * s + place.center[2]
  ]
  return { c, s, diag: Math.hypot(w, d), toWorld }
}

export interface Walk {
  times: readonly [0, 1500, 2300, 4000]
  waypoints: [Pose, Pose, Pose, Pose]
}

/** tower: the camera at the click; outside: end of the glide; threshold: the unit's entrance; entry: the entry viewpoint. */
export function buildWalk(w: { tower: Pose; outside: Pose; threshold: Pose; entry: Pose }): Walk {
  return { times: TIMES, waypoints: [w.tower, w.outside, w.threshold, w.entry] }
}

const flat = (p: Pose) => [...p.pos, ...p.look, p.fov]

/**
 * Cubic Hermite through the four waypoints: exact at the waypoint times, speed 0 at both ends, and the same velocity on
 * both sides of the two inner waypoints (Catmull-Rom tangents), so the glide runs into the walk with no stop between them.
 */
export function poseAt(walk: Walk, tMs: number): Pose {
  const t = Math.min(TOTAL_MS, Math.max(0, tMs))
  const v = walk.waypoints.map(flat)
  const seg = t >= THRESHOLD_MS ? 2 : t >= GLIDE_MS ? 1 : 0
  const [ta, tb] = [TIMES[seg]!, TIMES[seg + 1]!]
  const h = tb - ta
  const u = (t - ta) / h
  const [u2, u3] = [u * u, u * u * u]
  const [h00, h10, h01, h11] = [2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, -2 * u3 + 3 * u2, u3 - u2]
  const slope = (i: number, k: number) =>
    i === 0 || i === 3 ? 0 : (v[i + 1]![k]! - v[i - 1]![k]!) / (TIMES[i + 1]! - TIMES[i - 1]!)
  const out = v[0]!.map(
    (_, k) => h00 * v[seg]![k]! + h10 * h * slope(seg, k) + h01 * v[seg + 1]![k]! + h11 * h * slope(seg + 1, k)
  )
  return { pos: out.slice(0, 3) as Vec3, look: out.slice(3, 6) as Vec3, fov: out[6]! }
}

/**
 * `t` is the effective clock in ms (0 to TOTAL_MS, never decreasing); `shown` is true once the room has been revealed.
 * `lag` is the real time the clock lost while it crept, which the walk wins back after the reveal.
 */
export interface WalkClock {
  t: number
  shown: boolean
  lag?: number
}

/** Fastest the walk runs to win a late reveal back (1.3 times the walking pace). */
const CATCH_UP = 0.3

/**
 * Advances the clock by `dtMs` of real time (capped at 100, so a long frame never jumps the camera). The room is shown on
 * the first step where it is ready and the clock is at REVEAL_AT_MS. Until then the clock creeps instead of freezing:
 * from HOLD_MS - 500 its rate falls to a floor of 0.04, and it never passes HOLD_MS - 1. After a late reveal the walk runs
 * up to 1.3 times faster until the lost time is won back, so a slow first room still ends close to TOTAL_MS.
 */
export function stepClock(c: WalkClock, dtMs: number, ready: boolean): WalkClock {
  const shown = c.shown || (ready && c.t >= REVEAL_AT_MS)
  const dt = Math.min(100, Math.max(0, dtMs))
  const lag = c.lag ?? 0
  if (shown) {
    const rate = 1 + Math.min(CATCH_UP, lag / 2500)
    return { t: Math.min(TOTAL_MS, c.t + dt * rate), shown, lag: Math.max(0, lag - dt * (rate - 1)) }
  }
  const rate = c.t >= HOLD_MS - 500 ? Math.max(0.04, (HOLD_MS - c.t) / 500) : 1
  return { t: Math.min(HOLD_MS - 1, c.t + dt * rate), shown, lag: lag + dt * (1 - rate) }
}

export const progressOf = (c: WalkClock) => c.t / TOTAL_MS
export const isSettled = (c: WalkClock) => c.t >= TOTAL_MS
export const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)

/** Vertical field of view that keeps about 94 degrees across, wider on a tall phone screen, capped at 80. */
export const fovInside = (aspect: number) =>
  Math.min(80, Math.max(50, (2 * Math.atan(Math.tan((47 * Math.PI) / 180) / aspect) * 180) / Math.PI))
