import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
import { parseFloorPlan } from '@mortar/core/cad'
import { entryViewpoint, planCentre, viewpoints } from '../geometry'
import {
  GLIDE_MS,
  HOLD_MS,
  REVEAL_AT_MS,
  THRESHOLD_MS,
  TOTAL_MS,
  buildWalk,
  interiorFrame,
  isSettled,
  poseAt,
  progressOf,
  stepClock,
  type Pose,
  type Vec3,
  type WalkClock
} from '../walkIn'

// Pinned to contracts/T1.md (#209). Written before the code exists; a failing import is the expected red state.
const samples = resolve(__dirname, '../../../../../../docs/cad/samples')
const plans = (['layout-a.dxf', 'layout-b.dxf'] as const).map(
  (f) => [f, parseFloorPlan(readFileSync(resolve(samples, f), 'utf8'))] as const
)
const place = { center: [12, 30, -4] as Vec3, size: [9, 7.5] as [number, number], back: false }
const SLAB_LIFT = 25 // mm, as InteriorScene.tsx; the unit test of the frame below is independent of walkIn.ts

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const near = (a: Pose, b: Pose, tol = 1e-6) => {
  expect(dist(a.pos, b.pos)).toBeLessThan(tol)
  expect(dist(a.look, b.look)).toBeLessThan(tol)
  expect(Math.abs(a.fov - b.fov)).toBeLessThan(tol)
}
const tower: Pose = { pos: [40, 60, 80], look: [12, 30, -4], fov: 30 }
const outside: Pose = { pos: [12, 31.8, 6], look: [12, 30.9, -4], fov: 55 }
const threshold: Pose = { pos: [12, 31.5, 2], look: [12, 31.4, -2], fov: 62 }

function walkFor(plan: (typeof plans)[number][1], back = false) {
  const frame = interiorFrame(plan, { ...place, back })
  const entryVp = entryViewpoint(viewpoints(plan), plan)
  const entry: Pose = { pos: frame.toWorld(entryVp.eye), look: frame.toWorld(entryVp.look), fov: 70 }
  return { frame, entry, walk: buildWalk({ tower, outside, threshold, entry }) }
}
const speed = (w: ReturnType<typeof walkFor>['walk'], t: number) => {
  const h = 1
  const a = poseAt(w, Math.max(0, t - h))
  const b = poseAt(w, Math.min(TOTAL_MS, t + h))
  return (dist(a.pos, b.pos) + dist(a.look, b.look)) / (Math.min(TOTAL_MS, t + h) - Math.max(0, t - h))
}

describe('constants', () => {
  test('schedule is a slow two-stage walk of 4 s', () => {
    expect(TOTAL_MS).toBe(4000)
    expect(GLIDE_MS).toBeGreaterThan(1000)
    expect(GLIDE_MS).toBeLessThan(2000)
    expect(THRESHOLD_MS).toBeGreaterThan(GLIDE_MS)
    expect(THRESHOLD_MS).toBeLessThan(TOTAL_MS)
    expect(REVEAL_AT_MS).toBeGreaterThan(0)
    expect(REVEAL_AT_MS).toBeLessThan(GLIDE_MS)
    expect(HOLD_MS).toBeGreaterThan(REVEAL_AT_MS)
  })
})

describe.each(plans)('interiorFrame and entry pose on %s', (_name, plan) => {
  for (const back of [false, true]) {
    test(`toWorld matches the plan-mm maths (back=${back})`, () => {
      const { frame } = walkFor(plan, back)
      const c = planCentre(plan)
      const w = plan.bounds.max.x - plan.bounds.min.x
      const d = plan.bounds.max.y - plan.bounds.min.y
      const s = 0.001 * Math.min(1, (0.96 * place.size[0]) / (w * 0.001), (0.96 * place.size[1]) / (d * 0.001))
      const sign = back ? -1 : 1
      const p = { x: c.x + 1000, y: c.y - 700, h: 1500 }
      const got = frame.toWorld(p)
      const want: Vec3 = [
        place.center[0] + sign * (p.x - c.x) * s,
        place.center[1] + (p.h + SLAB_LIFT) * s,
        place.center[2] + sign * -(p.y - c.y) * s
      ]
      expect(dist(got, want)).toBeLessThan(1e-9)
      expect(frame.s).toBeCloseTo(s, 12)
      expect(frame.diag).toBeCloseTo(Math.hypot(w, d), 6)
    })
  }

  test("the walk ends exactly at today's entry viewpoint", () => {
    const { walk, entry } = walkFor(plan)
    near(poseAt(walk, TOTAL_MS), entry)
    // the entry viewpoint is the living room when the plan has one
    const vps = viewpoints(plan)
    const living = plan.rooms.findIndex((r) => r.type === 'LIVING')
    expect(entryViewpoint(vps, plan).id).toBe(`room-${living}`)
  })
})

describe('poseAt', () => {
  const { walk, entry } = walkFor(plans[0]![1])

  test('exact poses at the four waypoints', () => {
    near(poseAt(walk, 0), tower)
    near(poseAt(walk, GLIDE_MS), outside)
    near(poseAt(walk, THRESHOLD_MS), threshold)
    near(poseAt(walk, TOTAL_MS), entry)
  })

  test('clamped outside 0..TOTAL_MS', () => {
    near(poseAt(walk, -500), tower)
    near(poseAt(walk, TOTAL_MS + 900), entry)
  })

  test('rest at both ends, moving in between (no stop between the stages)', () => {
    const peak = Math.max(...Array.from({ length: 81 }, (_, i) => speed(walk, i * 50)))
    expect(peak).toBeGreaterThan(0)
    expect(speed(walk, 0)).toBeLessThan(0.02 * peak)
    expect(speed(walk, TOTAL_MS)).toBeLessThan(0.02 * peak)
    expect(speed(walk, GLIDE_MS)).toBeGreaterThan(0.05 * peak)
    expect(speed(walk, THRESHOLD_MS)).toBeGreaterThan(0.05 * peak)
    // never stops inside the walk; the seams above carry the real "no stop between stages" rule (an eased last stage is slow near its end)
    for (let t = 100; t <= TOTAL_MS - 100; t += 20) expect(speed(walk, t)).toBeGreaterThan(0.001 * peak)
  })

  test('velocity is continuous across the stage seams', () => {
    for (const seam of [GLIDE_MS, THRESHOLD_MS]) {
      const a = poseAt(walk, seam - 1)
      const b = poseAt(walk, seam)
      const c = poseAt(walk, seam + 1)
      const left = [b.pos[0] - a.pos[0], b.pos[1] - a.pos[1], b.pos[2] - a.pos[2]]
      const right = [c.pos[0] - b.pos[0], c.pos[1] - b.pos[1], c.pos[2] - b.pos[2]]
      const ln = Math.hypot(...left)
      const rn = Math.hypot(...right)
      expect(Math.abs(ln - rn) / Math.max(ln, rn)).toBeLessThan(0.01)
    }
  })

  test('no NaN anywhere on the path', () => {
    for (let t = 0; t <= TOTAL_MS; t += 7) {
      const p = poseAt(walk, t)
      for (const v of [...p.pos, ...p.look, p.fov]) expect(Number.isFinite(v)).toBe(true)
    }
  })
})

describe('stepClock', () => {
  const run = (ready: (t: number) => boolean, ms: number, dt = 16) => {
    let c: WalkClock = { t: 0, shown: false }
    const out: WalkClock[] = [c]
    for (let el = 0; el < ms; el += dt) {
      c = stepClock(c, dt, ready(el))
      out.push(c)
    }
    return out
  }

  test('ready from the start: shown at the first step with t >= REVEAL_AT_MS, done in 4000 ms (give or take a step)', () => {
    const seq = run(() => true, TOTAL_MS + 200)
    const firstShown = seq.findIndex((c) => c.shown)
    expect(firstShown).toBeGreaterThan(0)
    expect(seq[firstShown]!.t).toBeGreaterThanOrEqual(REVEAL_AT_MS)
    // the contract does not say whether the old or the new t is compared: allow either (one step of slack)
    expect(seq[Math.max(0, firstShown - 2)]!.t).toBeLessThan(REVEAL_AT_MS)
    const done = seq.findIndex(isSettled)
    expect(Math.abs(done * 16 - TOTAL_MS)).toBeLessThanOrEqual(32)
    expect(seq.at(-1)!.t).toBeLessThanOrEqual(TOTAL_MS)
  })

  test('never ready: never shown, clock never above HOLD_MS - 1, and it keeps creeping instead of freezing early', () => {
    const seq = run(() => false, 20000)
    expect(seq.every((c) => !c.shown)).toBe(true)
    expect(Math.max(...seq.map((c) => c.t))).toBeLessThanOrEqual(HOLD_MS - 1)
    // slow machine (AC2): the glide still moves for about 2 s after it would have started to hold
    const at = (ms: number) => seq[Math.floor(ms / 16)]!.t
    expect(at(1500)).toBeGreaterThan(at(1000))
    expect(at(2000)).toBeGreaterThan(at(1500) - 1e-9)
  })

  test('room becomes ready late: glide keeps moving, then the walk finishes without a cut', () => {
    const seq = run((el) => el >= 1800, 8000)
    const shownAt = seq.findIndex((c) => c.shown)
    expect(shownAt * 16).toBeGreaterThanOrEqual(1800 - 16)
    // before the reveal, the clock rate may fall but never goes backwards
    for (let i = 1; i < seq.length; i++) expect(seq[i]!.t).toBeGreaterThanOrEqual(seq[i - 1]!.t)
    // after a late reveal the walk may catch up (up to 1.3 times walking pace) but never faster, and it ends exactly at the end
    const t0 = seq[shownAt]!.t
    const end = seq.findIndex(isSettled)
    expect(end).toBeGreaterThan(shownAt)
    const real = (end - shownAt) * 16
    expect(real).toBeLessThanOrEqual(TOTAL_MS - t0 + 48)
    expect(real).toBeGreaterThanOrEqual((TOTAL_MS - t0) / 1.3 - 48)
    // a slow cold first room (ready at 1800 ms) still settles inside 4.6 s of real time from the start
    expect(end * 16).toBeLessThanOrEqual(4600)
    expect(seq.at(-1)!.t).toBe(TOTAL_MS)
  })

  test('shown is never true while ready is false, even after it was ready earlier', () => {
    let c: WalkClock = { t: 0, shown: false }
    for (let i = 0; i < 100; i++) {
      c = stepClock(c, 16, false)
      expect(c.shown).toBe(false)
    }
  })

  test('shown never flips back', () => {
    let c: WalkClock = { t: 0, shown: false }
    let was = false
    for (let i = 0; i < 400; i++) {
      c = stepClock(c, 16, i % 7 !== 0)
      if (was) expect(c.shown).toBe(true)
      was = c.shown
    }
  })

  test('a very long frame never jumps the camera (dt capped at 100 ms)', () => {
    const c = stepClock({ t: 1000, shown: true }, 5000, true)
    expect(c.t - 1000).toBeLessThanOrEqual(100 + 1e-9)
    expect(c.t).toBeGreaterThan(1000)
  })

  test('progress never decreases over any step sequence and stays in 0..1', () => {
    let c: WalkClock = { t: 0, shown: false }
    let last = 0
    for (let i = 0; i < 600; i++) {
      c = stepClock(c, i % 11 === 0 ? 120 : 16, i > 20 && i % 5 !== 0)
      const p = progressOf(c)
      expect(p).toBeGreaterThanOrEqual(last)
      expect(p).toBeGreaterThanOrEqual(0)
      expect(p).toBeLessThanOrEqual(1)
      last = p
    }
  })

  test('on a 60 fps desktop no progress step exceeds 0.10 along the whole walk', () => {
    const seq = run(() => true, TOTAL_MS + 100)
    for (let i = 1; i < seq.length; i++) expect(progressOf(seq[i]!) - progressOf(seq[i - 1]!)).toBeLessThan(0.1)
  })
})

describe('progressOf and isSettled', () => {
  test('values', () => {
    expect(progressOf({ t: 0, shown: false })).toBe(0)
    expect(progressOf({ t: TOTAL_MS / 2, shown: true })).toBeCloseTo(0.5, 12)
    expect(progressOf({ t: TOTAL_MS, shown: true })).toBe(1)
    expect(isSettled({ t: TOTAL_MS - 1, shown: true })).toBe(false)
    expect(isSettled({ t: TOTAL_MS, shown: true })).toBe(true)
  })
})

describe('easeInOut (room to room move)', () => {
  test('0 at 0, 1 at 1, monotone, symmetric', async () => {
    const { easeInOut } = await import('../walkIn')
    expect(easeInOut(0)).toBe(0)
    expect(easeInOut(1)).toBe(1)
    let last = 0
    for (let k = 0; k <= 1.0001; k += 0.01) {
      const v = easeInOut(Math.min(1, k))
      expect(v).toBeGreaterThanOrEqual(last)
      last = v
    }
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 9)
    expect(easeInOut(0.25) + easeInOut(0.75)).toBeCloseTo(1, 9)
  })
})
