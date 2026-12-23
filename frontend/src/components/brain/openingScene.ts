/**
 * The picture behind a new chat, as data: a skyline on a grid of dots, by day or
 * by night, and what moves in it. It draws nothing itself: `OpeningScene` puts
 * the dots on a canvas.
 */

/** What colours a dot. `PALETTES` gives each its token for both themes. */
const INK = {
  sky: 0,
  haze: 1,
  cloud: 2,
  disc: 3,
  hill: 4,
  far: 5,
  wall: 6,
  edge: 7,
  glass: 8,
  lamp: 9,
  accent: 10,
  leaf: 11,
  water: 12
} as const
type Ink = keyof typeof INK
export const INK_COUNT = Object.keys(INK).length

/** Each ink as a `--v2-*` token and how much of it shows over the shell. */
export const PALETTES: Record<Look, Record<Ink, [token: string, share: number]>> = {
  day: {
    sky: ['data-blue', 0.42],
    haze: ['accent', 0.5],
    cloud: ['data-lavender', 0.75],
    disc: ['accent', 0.68],
    hill: ['data-blue', 0.5],
    far: ['data-purple', 0.5],
    wall: ['data-purple', 0.72],
    edge: ['info-fg', 0.8],
    glass: ['data-lavender', 0.6],
    lamp: ['accent', 1],
    accent: ['accent', 1],
    leaf: ['sales-fg', 0.75],
    water: ['data-blue', 0.6]
  },
  night: {
    sky: ['data-blue', 0.55],
    haze: ['manager-fg', 0.5],
    cloud: ['data-purple', 0.68],
    disc: ['text', 0.92],
    hill: ['data-blue', 0.42],
    far: ['data-purple', 0.72],
    wall: ['data-lavender', 0.75],
    edge: ['data-purple', 0.85],
    glass: ['data-lavender', 0.4],
    lamp: ['warning-fg', 0.95],
    accent: ['accent', 1],
    leaf: ['sales-fg', 0.36],
    water: ['data-blue', 0.6]
  }
}

export type Look = 'day' | 'night'
/** The sizes a dot comes in. */
export const SIZES = 16

const STILL = 1
const SKY = 2
const STAR = 3
const WINDOW = 4
const WATER = 5
const CABLE = 6
const BEACON = 7
const NO_WINDOW = 65535

/** A place with no dots, in cells. */
export type Quiet = [x: number, y: number, width: number, height: number]

export interface Plan {
  cols: number
  rows: number
  /** The page's column, which the picture is built around. */
  left: number
  right: number
  /** The row the city stands on. */
  ground: number
  /** Room beside the column for whole towers. Without it the city is one low band over the heading. */
  tall: boolean
  look: Look
  /** Text that lies on the picture. */
  quiet: Quiet[]
  /** The floor and place of a booking's home, whose window is the one that stays lit. */
  home?: { floor: number; unit: number }
}

const CLOUD_WIDTH = 384
const PULSES = 5
/** A home on this floor or above is at the top of the drawn tower. */
const TOP_FLOOR = 30
const PULSE_SECONDS = 1.6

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
  const { cols, rows, left, right, ground, tall, look, quiet, home } = plan
  const night = look === 'night'
  const count = cols * rows
  const kind = new Uint8Array(count)
  const base = new Float32Array(count)
  const ink = new Uint8Array(count)
  const part = new Uint16Array(count).fill(NO_WINDOW)
  const heat = new Float32Array(count)
  const mask = new Float32Array(count)
  const grain = new Float32Array(count)
  const arrive = new Float32Array(count)
  const leave = new Float32Array(count)
  const clouds = new Float32Array(CLOUD_WIDTH * rows)
  const windows: { x: number; y: number; home: boolean }[] = []

  const put = (x: number, y: number, level: number, color: Ink, type = STILL, of = NO_WINDOW) => {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return
    const i = y * cols + x
    kind[i] = type
    base[i] = level
    ink[i] = INK[color]
    part[i] = of
  }

  // Where the sun or the moon stands, and how far its light carries.
  const orb = tall
    ? { x: Math.round(left * 0.56), y: Math.round(ground * (night ? 0.17 : 0.5)), r: Math.min(12.4, left * 0.33) }
    : { x: Math.round(cols * 0.4), y: ground - (night ? 17 : 14), r: 7.4 }
  if (night) orb.r = tall ? 6.4 : 4.4

  // Sky, denser towards the horizon, and warmer there and around the sun.
  for (let y = 0; y < ground; y++) {
    const low = y / ground
    for (let x = 0; x < cols; x++) {
      const near = night ? 0 : clamp(1 - distance(x - orb.x, y - orb.y) / (orb.r * 3.4))
      const warm = clamp((low - 0.5) * 1.7) + near * 0.9 > hash(x, y)
      put(x, y, (night ? 0.15 : 0.13) + low ** 2.4 * (night ? 0.46 : 0.4) + near * 0.16, warm ? 'haze' : 'sky', SKY)
      const clear = x < left || x > right || y < 22
      if (night && clear && low < 0.6 && hash(x + 900, y) > 0.9945) put(x, y, 0.55 + hash(y, x) * 0.4, 'disc', STAR)
    }
    for (let x = 0; x < CLOUD_WIDTH; x++) {
      const n = noise(x / 16, y / 4.5, CLOUD_WIDTH / 16) * 0.7 + noise(x / 6, y / 2.2, CLOUD_WIDTH / 6) * 0.3
      clouds[y * CLOUD_WIDTH + x] = smooth(clamp((n - 0.52) * 3.6)) * (1 - low * 0.5)
    }
  }

  const disc = () => {
    for (let y = Math.floor(orb.y - orb.r); y <= orb.y + orb.r; y++)
      for (let x = Math.floor(orb.x - orb.r); x <= orb.x + orb.r; x++) {
        if (distance(x - orb.x, y - orb.y) > orb.r) continue
        // The moon is a crescent; the sun thins out into the morning haze.
        const dark = distance(x - orb.x - orb.r * 0.5, y - orb.y + orb.r * 0.35) < orb.r * 0.86
        const depth = (y - orb.y + orb.r) / (orb.r * 2)
        put(x, y, night ? (dark ? 0.2 : 0.95) : 0.95 - depth * 0.5, 'disc')
      }
  }

  const hills = () => {
    const height = tall ? 26 : 9
    for (let x = 0; x < cols; x++) {
      const top = ground - height * (0.35 + 0.65 * noise(x / (tall ? 26 : 17) + 3, 1, 999))
      for (let y = Math.floor(top); y < ground; y++) put(x, y, night ? 0.24 : 0.42, 'hill')
    }
  }

  /** A plain block far away. */
  const block = (x0: number, w: number, top: number) => {
    for (let x = x0; x < x0 + w; x++)
      for (let y = Math.round(top); y < ground; y++) {
        const lit = night && (x - x0) % 2 === 1 && (y - Math.round(top)) % 3 === 1 && hash(x, y) > 0.5
        put(x, y, lit ? 0.5 : night ? (x === x0 || y === Math.round(top) ? 0.46 : 0.22) : 0.5, lit ? 'lamp' : 'far')
      }
  }

  /** The two spires and their bridge that say which city this is. */
  const twins = (cx: number, height: number) => {
    const wide = Math.max(2, Math.round(height / 19))
    for (const side of [-1, 1]) {
      const c = cx + side * (wide * 2 + 1)
      for (let y = 0; y < height; y++) {
        const up = 1 - y / height
        const half = up > 0.9 ? 0 : up > 0.82 ? 1 : up > 0.68 ? wide - 1 : wide
        for (let x = -half; x <= half; x++) {
          const rib = y % 3 === 0
          put(c + x, ground - height + y, night ? (rib ? 0.62 : 0.3) : rib ? 0.8 : 0.58, 'far')
        }
      }
    }
    const deck = ground - Math.round(height * 0.46)
    for (let x = -wide - 1; x <= wide + 1; x++) put(cx + x, deck, 0.7, 'far')
  }

  /** One of our towers: floors of windows, a shaded side, a crown and a light. */
  const tower = (x0: number, w: number, top: number, fine: boolean, main: boolean) => {
    const pitchX = fine ? 2 : 3
    const pitchY = fine ? 3 : 4
    const pane = fine ? 1 : 2
    const inner = Math.floor((w - 1) / pitchX) * pitchX + 1
    const shade = x0 + Math.round(inner * 0.7)
    const crown = fine ? 2 : 5
    for (let x = x0; x < x0 + inner; x++)
      for (let y = top; y < ground; y++) {
        const dark = x >= shade
        put(x, y, night ? (x === x0 ? 0.72 : dark ? 0.12 : 0.22) : dark ? 0.86 : 0.7, dark ? 'edge' : 'wall')
      }
    // The crown steps in, with a line of light under it.
    for (let y = top - crown; y < top; y++)
      for (let x = x0 + pitchX; x < x0 + inner - pitchX; x++)
        put(x, y, night ? (x === x0 + pitchX || y === top - crown ? 0.72 : 0.26) : 0.78, x >= shade ? 'edge' : 'wall')
    for (let x = x0; x < x0 + inner; x++) put(x, top, 0.8, main ? 'accent' : 'edge')
    const mast = x0 + (inner >> 1)
    for (let y = top - crown * 2; y < top - crown; y++) put(mast, y, 0.4, 'edge')
    put(mast, top - crown * 2 - 1, 0.9, 'accent', BEACON)

    const floors = Math.floor((ground - top - 5) / pitchY)
    const perFloor = (inner - 1) / pitchX
    const homeRow =
      home && main ? floors - Math.max(1, Math.round((Math.min(home.floor, TOP_FLOOR) / TOP_FLOOR) * floors)) : -1
    const homeCol = home ? (home.unit - 1) % perFloor : -1
    for (let f = 0; f < floors; f++)
      for (let c = 0; c < perFloor; c++) {
        const wx = x0 + 1 + c * pitchX
        const wy = top + 2 + f * pitchY
        const mine = f === homeRow && c === homeCol
        windows.push({ x: wx, y: wy, home: mine })
        if (mine)
          for (let dx = -1; dx <= pane; dx++) for (let dy = -1; dy <= pane; dy++) put(wx + dx, wy + dy, 0.5, 'accent')
        for (let dx = 0; dx < pane; dx++)
          for (let dy = 0; dy < pane; dy++)
            put(wx + dx, wy + dy, night ? 0.16 : 0.34, 'glass', WINDOW, windows.length - 1)
      }
    // The lobby.
    for (let x = x0 + pitchX; x < x0 + inner - pitchX; x++) put(x, ground - 2, 0.62, 'lamp')
  }

  /** The block still going up: bare floors, with a crane whose load rises and falls. */
  let cable = { x: -1, top: 0, foot: 0 }
  const site = (x0: number, w: number, top: number, reach: number) => {
    for (let y = top; y < ground; y++)
      for (let x = x0; x < x0 + w; x++) {
        const slab = (ground - y) % 4 === 0
        const post = (x - x0) % 5 === 0
        if (slab || post) put(x, y, slab ? 0.66 : 0.5, 'wall')
        else put(x, y, 0.1, 'far')
      }
    const mast = x0 + w + 1
    const jib = top - Math.round(reach * 0.55)
    for (let y = jib - 3; y < ground; y++) {
      put(mast, y, 0.72, 'accent')
      put(mast + 1, y, y % 2 ? 0.5 : 0.24, 'accent')
    }
    const back = Math.round(reach * 0.32)
    for (let x = mast - reach; x <= mast + back; x++) {
      put(x, jib, 0.72, 'accent')
      if ((x - mast) % 3 === 0) put(x, jib - 1, 0.36, 'accent')
    }
    for (let x = mast + back - 2; x <= mast + back; x++) put(x, jib + 1, 0.85, 'edge')
    cable = { x: mast - Math.round(reach * 0.68), top: jib + 1, foot: top - 2 }
    for (let y = cable.top; y <= cable.foot; y++) put(cable.x, y, 0, 'edge', CABLE)
  }

  const palm = (x: number, height: number) => {
    const top = ground - height
    for (let y = top; y < ground; y++) put(x + Math.round(((y - top) / height) ** 2 * 2), y, 0.62, 'leaf')
    // Each frond leaves the crown at its own slope, then droops.
    for (const slope of [-1.1, -0.5, 0.1])
      for (const side of [-1, 1])
        for (let s = 0; s <= 5; s++)
          put(x + side * s, top + Math.round(slope * s + s * s * 0.14), 0.85 - s * 0.05, 'leaf')
  }

  const trees = (from: number, to: number) => {
    for (let x = from; x < to; x++) {
      const h = Math.round((tall ? 9 : 5) * noise(x / 5, 8, 999))
      for (let y = ground - h; y < ground; y++) put(x, y, 0.5 + 0.35 * hash(x, y), 'leaf')
    }
  }

  disc()
  hills()
  if (tall) {
    const side = left
    const up = (share: number) => Math.round(ground * (1 - share))
    const wide = Math.min(25, Math.max(16, side - 9))
    for (let x = -2; x < cols; x += 9) block(x, 7, up(0.1 + 0.14 * hash(x, 4)))
    twins(side - (side > 50 ? 17 : 12), Math.round(ground * 0.44))
    if (side > 50) {
      tower(right + 5, 19, up(0.56), false, false)
      tower(cols - 32, 25, up(0.84), false, true)
      site(10, 16, up(0.28), 18)
    } else {
      block(cols - 7, 9, up(0.4))
      tower(right + Math.round((side - wide) / 2), wide, up(0.84), false, true)
      if (side > 28) site(2, 11, up(0.24), 10)
    }
    trees(0, cols)
    palm(side > 50 ? 40 : side - 7, 14)
    palm(right + 4, 11)
  } else {
    for (let x = -1; x < cols; x += 7) block(x, 5, ground - 5 - 7 * hash(x, 4))
    twins(Math.round(cols * 0.6), 20)
    site(Math.round(cols * 0.06), 9, ground - 12, 9)
    tower(Math.round(cols * 0.87) - 8, 15, ground - 25, true, true)
    trees(0, cols)
    palm(Math.round(cols * 0.74), 9)
  }

  // The river holds the city upside down, broken by the current.
  for (let y = ground; y < rows; y++) {
    const deep = y - ground
    const fade = clamp(1 - deep / (tall ? 34 : 13))
    for (let x = 0; x < cols; x++) {
      const above = Math.max(0, ground - 1 - Math.round(deep * (tall ? 2.6 : 2))) * cols + x
      const mirrored = kind[above] !== SKY && kind[above] !== STAR && hash(x >> 2, y) > 0.3
      put(x, y, (mirrored ? 0.2 + base[above] * 0.5 : 0.24) * fade, 'water', WATER, mirrored ? part[above] : NO_WINDOW)
      if (mirrored) ink[y * cols + x] = ink[above]
    }
  }

  const middle = (left + right) / 2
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
      leave[i] = smooth(clamp(Math.abs(x - middle) / (cols / 2))) * 0.7 + g * 0.3
    }

  const lit = new Float32Array(windows.length)
  const want = new Uint8Array(windows.length)
  // A booking's own window is the one to find, so few others are lit.
  const share = home ? (night ? 0.12 : 0) : night ? 0.36 : 0.13
  windows.forEach((w, i) => {
    want[i] = w.home || hash(w.x + 7, w.y + 3) < share ? 1 : 0
    lit[i] = want[i]
  })

  const pulses = new Float32Array(PULSES * 4)
  let nextPulse = 0
  let nextSwitch = 1.2
  let turn = 0

  return {
    /** Each dot's ink and size for this frame: `ink * SIZES + size`, with the warm inks after the plain ones. */
    cells: new Uint16Array(count),
    /** A ring that runs out from a place and lights what it passes. */
    pulse(x: number, y: number, power: number) {
      pulses.set([x, y, 0, power], nextPulse * 4)
      nextPulse = (nextPulse + 1) % PULSES
    },
    /** Works out the next frame. `shown` runs 0 to 1 on arrival, `gone` 0 to 1 on leaving. */
    step(t: number, dt: number, pointer: { x: number; y: number; power: number }, shown: number, gone: number) {
      const cells = this.cells
      // Leaving, the picture holds still and its dots drop out one by one.
      if (gone > 0) {
        for (let i = 0; i < count; i++) if (leave[i]! <= gone) cells[i] = 0
        return
      }
      const cool = Math.exp(-dt * 3.2)
      const reach = tall ? 11 : 8

      if (pointer.power > 0.01) {
        const y1 = Math.min(rows - 1, Math.ceil(pointer.y + reach))
        const x1 = Math.min(cols - 1, Math.ceil(pointer.x + reach))
        for (let y = Math.max(0, Math.floor(pointer.y - reach)); y <= y1; y++)
          for (let x = Math.max(0, Math.floor(pointer.x - reach)); x <= x1; x++) {
            const d = distance(x - pointer.x, y - pointer.y) / reach
            if (d >= 1) continue
            const h = smooth(1 - d) * pointer.power
            const i = y * cols + x
            if (h > heat[i]!) heat[i] = h
          }
      }
      for (let p = 0; p < PULSES * 4; p += 4) {
        const power = pulses[p + 3]!
        if (!power) continue
        const age = (pulses[p + 2]! += dt) / PULSE_SECONDS
        if (age >= 1) {
          pulses[p + 3] = 0
          continue
        }
        const radius = smooth(Math.sqrt(age)) * (tall ? 110 : 60)
        const strength = power * (1 - age)
        const px = pulses[p]!
        const py = pulses[p + 1]!
        for (let y = 0; y < rows; y++) {
          // Only the two arcs of the ring that cross this row.
          const outer = (radius + 5) ** 2 - (y - py) ** 2
          if (outer <= 0) continue
          const far = Math.sqrt(outer)
          const near = Math.sqrt(Math.max(0, Math.max(0, radius - 5) ** 2 - (y - py) ** 2))
          const end = Math.min(cols - 1, Math.ceil(px + far))
          for (let x = Math.max(0, Math.floor(px - far)); x <= end; x++) {
            if (x > px - near && x < px + near) x = Math.ceil(px + near)
            if (x > end) break
            const off = Math.abs(distance(x - px, y - py) - radius) / 5
            if (off >= 1) continue
            const i = y * cols + x
            const h = (1 - off) * strength
            if (h > heat[i]!) heat[i] = h
          }
        }
      }

      // At rest, one window at a time comes on or goes off.
      if (t > nextSwitch && windows.length) {
        nextSwitch = t + 0.7
        const w = Math.floor(hash(turn++, 5) * windows.length)
        const on = hash(turn, 9) < share
        if (!windows[w]!.home) want[w] = on ? 1 : 0
      }
      for (let w = 0; w < windows.length; w++) {
        const { x, y } = windows[w]!
        const near = heat[y * cols + x]! > 0.2 + hash(x, y) * 0.5
        const goal = near ? 1 : want[w]!
        lit[w]! += (goal - lit[w]!) * Math.min(1, dt * (goal > lit[w]! ? 9 : 1.1))
      }

      const drift = t * 0.9
      const shift = Math.floor(drift)
      const between = drift - shift
      const load = cable.top + (cable.foot - cable.top) * (0.5 - 0.5 * Math.cos(t * 0.35))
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
              const cloud = a + (b - a) * between
              level += cloud * 0.36
              if (cloud > 0.45) color = INK.cloud
              break
            }
            case STAR:
              level *= 0.72 + 0.28 * Math.sin(t * 1.3 + grain[i]! * 90)
              break
            case WINDOW: {
              const on = lit[part[i]!]!
              if (on > 0.3)
                color = windows[part[i]!]!.home || (night && !home && part[i]! % 9 === 0) ? INK.accent : INK.lamp
              level += (0.95 - level) * on
              break
            }
            case WATER: {
              const on = part[i] === NO_WINDOW ? 0 : lit[part[i]!]!
              if (on > 0.3) color = INK.lamp
              level += on * 0.4 * (1 - (y - ground) / (rows - ground))
              const wave = Math.sin(x * 0.22 + y * 1.9 + t * 0.9) * Math.sin(x * 0.07 - y * 0.8 - t * 0.5)
              level *= 0.75 + wave * 0.75
              break
            }
            case CABLE:
              level = y >= load - 1 && y <= load ? 0.95 : y < load ? 0.34 : 0
              break
            case BEACON:
              level *= 0.45 + 0.55 * Math.sin(t * 1.6)
          }
          const h = heat[i]!
          if (h > 0.01) {
            level += h * (0.16 + level * 0.5)
            if (h > 0.4 + grain[i]! * 0.6) color += INK_COUNT
            heat[i] = h * cool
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
