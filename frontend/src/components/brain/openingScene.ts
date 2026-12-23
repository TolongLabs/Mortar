/**
 * The picture behind a new chat, as data: an open sky over a low skyline, on a
 * grid of dots, by day or by night, and what moves in it. It draws nothing
 * itself: `OpeningScene` puts the dots on a canvas.
 */

/** What colours a dot. `PALETTES` gives each its token for both themes. */
const INK = { sky: 0, haze: 1, disc: 2, city: 3, lamp: 4 } as const
type Ink = keyof typeof INK
export const INK_COUNT = Object.keys(INK).length

/** Each ink as a `--v2-*` token and how much of it shows over the shell. */
export const PALETTES: Record<Look, Record<Ink, [token: string, share: number]>> = {
  day: {
    sky: ['data-blue', 0.42],
    haze: ['accent', 0.4],
    disc: ['accent', 0.45],
    city: ['data-purple', 0.55],
    lamp: ['accent', 0.8]
  },
  night: {
    sky: ['data-blue', 0.5],
    haze: ['data-purple', 0.6],
    disc: ['text', 0.85],
    city: ['data-purple', 0.6],
    lamp: ['warning-fg', 0.85]
  }
}

export type Look = 'day' | 'night'
/** The sizes a dot comes in. */
export const SIZES = 16

const STILL = 1
const SKY = 2
const STAR = 3
const WINDOW = 4

/** A place with no dots, in cells. */
export type Quiet = [x: number, y: number, width: number, height: number]

export interface Plan {
  cols: number
  rows: number
  /** Where the page's column ends. The sun or the moon stands beyond it. */
  right: number
  /** The row the city stands on. */
  ground: number
  /** Room beside the column. Without it the picture is one low band over the heading. */
  tall: boolean
  look: Look
  /** Text that lies on the picture. */
  quiet: Quiet[]
}

const CLOUD_WIDTH = 384
/** A puff is a soft patch of mist stirred up by the hand. The oldest makes room for a new one. */
const PUFFS = 160
const PUFF_SECONDS = 1.5

const clamp = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n)
/** `Math.hypot`, without its checks: it runs for every dot. */
const distance = (x: number, y: number) => Math.sqrt(x * x + y * y)
const smooth = (n: number) => n * n * (3 - 2 * n)

/** The same 0 to 1 for the same place every time, so the city does not change between visits. */
function hash(x: number, y: number) {
  let h = Math.imul(x + 101, 374761393) ^ Math.imul(y + 57, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Soft noise that repeats every `period` steps across. */
function noise(x: number, y: number, period: number) {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const u = smooth(x - x0)
  const v = smooth(y - y0)
  const at = (i: number, j: number) => hash(((i % period) + period) % period, j)
  const top = at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u
  const foot = at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u
  return top * (1 - v) + foot * v
}

export function buildScene(plan: Plan) {
  const { cols, rows, right, ground, tall, look, quiet } = plan
  const night = look === 'night'
  const count = cols * rows
  const kind = new Uint8Array(count)
  const base = new Float32Array(count)
  const ink = new Uint8Array(count)
  const part = new Uint16Array(count)
  const mist = new Float32Array(count)
  const mask = new Float32Array(count)
  const grain = new Float32Array(count)
  const arrive = new Float32Array(count)
  const leave = new Float32Array(count)
  const clouds = new Float32Array(CLOUD_WIDTH * rows)
  const windows: { x: number; y: number }[] = []

  const put = (x: number, y: number, level: number, color: Ink, type = STILL, of = 0) => {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return
    const i = y * cols + x
    kind[i] = type
    base[i] = level
    ink[i] = INK[color]
    part[i] = of
  }

  // Low over the roofs beside the cards, so nothing stands level with the centred heading and pulls it to one side.
  const orb = tall
    ? { x: Math.round((right + cols) / 2), y: ground - (night ? 34 : 28), r: night ? 6.4 : 7.4 }
    : // In a short window it sets behind the roofs rather than being cut by the top edge.
      { x: Math.round(cols * 0.82), y: Math.max(6, ground - 12), r: night ? 4.4 : 5.4 }

  // The sky is nearly empty overhead, and denser and warmer towards the horizon.
  for (let y = 0; y < ground; y++) {
    const low = y / ground
    for (let x = 0; x < cols; x++) {
      put(x, y, 0.09 + low ** 3 * 0.3, (low - 0.55) * 1.6 > hash(x, y) ? 'haze' : 'sky', SKY)
      if (night && low < 0.6 && hash(x + 900, y) > 0.997) put(x, y, 0.45 + hash(y, x) * 0.35, 'disc', STAR)
    }
    for (let x = 0; x < CLOUD_WIDTH; x++)
      clouds[y * CLOUD_WIDTH + x] = smooth(clamp((noise(x / 24, y / 5, CLOUD_WIDTH / 24) - 0.64) * 3)) * 0.22
  }

  for (let y = Math.floor(orb.y - orb.r); y <= orb.y + orb.r && y < ground; y++)
    for (let x = Math.floor(orb.x - orb.r); x <= orb.x + orb.r; x++) {
      if (distance(x - orb.x, y - orb.y) > orb.r) continue
      // The moon is a crescent; the sun thins out into the morning haze.
      if (night && distance(x - orb.x - orb.r * 0.5, y - orb.y + orb.r * 0.35) < orb.r * 0.86) continue
      put(x, y, night ? 0.9 : 0.9 - ((y - orb.y + orb.r) / (orb.r * 2)) * 0.45, 'disc')
    }

  // One row of plain blocks, each a little lighter or darker than the next.
  for (let x0 = -2, n = 0; x0 < cols; n++) {
    const wide = (tall ? 7 : 5) + 2 * Math.floor(hash(n, 2) * 4)
    const top = ground - Math.round((tall ? 8 : 4) + hash(n, 4) * (tall ? 12 : 5))
    const level = (night ? 0.36 : 0.42) + hash(n, 6) * 0.2
    for (let x = x0; x < x0 + wide; x++)
      for (let y = top; y < ground; y++) {
        const pane = (x - x0) % 2 === 1 && (y - top) % 3 === 2 && y < ground - 1
        if (pane) windows.push({ x, y })
        put(x, y, level, 'city', pane ? WINDOW : STILL, windows.length - 1)
      }
    x0 += wide
  }

  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x
      const g = (grain[i] = hash(x + 31, y + 77))
      let open = 1
      for (const [qx, qy, qw, qh] of quiet) {
        const dx = Math.max(qx - x, 0, x - qx - qw)
        const dy = Math.max(qy - y, 0, y - qy - qh)
        open = Math.min(open, smooth(clamp(distance(dx * 0.6, dy) / 6)))
      }
      mask[i] = open
      // It is built from the ground up, and clears from the middle out, where the answer goes.
      arrive[i] = clamp(Math.abs(ground - y) / ground) * 0.7 + g * 0.3
      leave[i] = smooth(clamp(Math.abs((x / cols) * 2 - 1))) * 0.7 + g * 0.3
    }

  const lit = new Float32Array(windows.length)
  const want = new Uint8Array(windows.length)
  const share = night ? 0.3 : 0.08
  windows.forEach((w, i) => {
    want[i] = hash(w.x + 7, w.y + 3) < share ? 1 : 0
    lit[i] = want[i]
  })

  /** For each puff: its place, its speed, its age and its strength. */
  const puffs = new Float32Array(PUFFS * 6)
  let nextPuff = 0
  let stirred = false
  let nextSwitch = 1.2
  let turn = 0

  return {
    /** Each dot's ink and size for this frame: `ink * SIZES + size`, with the warm inks after the plain ones. */
    cells: new Uint16Array(count),
    /** Stirs up one puff, which drifts on the way the hand was going. */
    puff(x: number, y: number, vx: number, vy: number, power: number) {
      puffs.set([x, y, vx, vy, 0, power], nextPuff * 6)
      nextPuff = (nextPuff + 1) % PUFFS
      stirred = true
    },
    /** Works out the next frame. `shown` runs 0 to 1 on arrival, `gone` 0 to 1 on leaving. */
    step(t: number, dt: number, shown: number, gone: number) {
      const cells = this.cells
      // Leaving, the picture holds still and its dots drop out one by one.
      if (gone > 0) {
        for (let i = 0; i < count; i++) if (leave[i]! <= gone) cells[i] = 0
        return
      }
      if (stirred) {
        stirred = false
        mist.fill(0)
        const slow = Math.exp(-dt * 2.6)
        for (let p = 0; p < PUFFS * 6; p += 6) {
          const age = (puffs[p + 4]! += dt) / PUFF_SECONDS
          if (!puffs[p + 5] || age >= 1) continue
          stirred = true
          const px = (puffs[p]! += puffs[p + 2]! * dt)
          const py = (puffs[p + 1]! += puffs[p + 3]! * dt)
          puffs[p + 2]! *= slow
          puffs[p + 3]! *= slow
          // It spreads as it fades.
          const reach = (tall ? 6 : 4) * (1 + age * 1.6)
          const strength = puffs[p + 5]! * Math.min(1, age * 12) * (1 - age) ** 2
          for (let y = Math.max(0, Math.ceil(py - reach)); y <= Math.min(rows - 1, py + reach); y++)
            for (let x = Math.max(0, Math.ceil(px - reach)); x <= Math.min(cols - 1, px + reach); x++) {
              const d = ((x - px) ** 2 + (y - py) ** 2) / (reach * reach)
              if (d < 1) mist[y * cols + x]! += (1 - d) ** 2 * strength
            }
        }
      }

      // At rest, one window at a time comes on or goes off.
      if (t > nextSwitch && windows.length) {
        nextSwitch = t + 0.7
        const w = Math.floor(hash(turn++, 5) * windows.length)
        want[w] = hash(turn, 9) < share ? 1 : 0
      }
      for (let w = 0; w < windows.length; w++) {
        const { x, y } = windows[w]!
        const near = mist[y * cols + x]! > 0.1 + hash(x, y) * 0.5
        const goal = near ? 1 : want[w]!
        lit[w]! += (goal - lit[w]!) * Math.min(1, dt * (goal > lit[w]! ? 9 : 1.1))
      }

      const drift = t * 0.9
      const shift = Math.floor(drift)
      const between = drift - shift
      for (let i = 0, y = 0; y < rows; y++) {
        const cloudRow = y * CLOUD_WIDTH
        for (let x = 0; x < cols; x++, i++) {
          let level = base[i]!
          let color = ink[i]!
          switch (kind[i]) {
            case SKY: {
              const at = (x + shift) % CLOUD_WIDTH
              const a = clouds[cloudRow + at]!
              const b = clouds[cloudRow + ((at + 1) % CLOUD_WIDTH)]!
              level += a + (b - a) * between
              break
            }
            case STAR:
              level *= 0.72 + 0.28 * Math.sin(t * 1.3 + grain[i]! * 90)
              break
            case WINDOW: {
              const on = lit[part[i]!]!
              if (on > 0.3) color = INK.lamp
              level += (0.8 - level) * on
              break
            }
          }
          const h = Math.min(1, mist[i]!)
          if (h > 0) {
            level += h * (0.36 + grain[i]! * 0.3)
            if (h > 0.45 + grain[i]! * 0.5) color += INK_COUNT
          }
          level *= mask[i]!
          if (shown < 1) level *= smooth(clamp((shown * 1.3 - arrive[i]!) / 0.3))
          const size = level <= 0.05 ? 0 : level >= 1 ? SIZES - 1 : Math.round(level * (SIZES - 1))
          cells[i] = size ? color * SIZES + size : 0
        }
      }
    }
  }
}
