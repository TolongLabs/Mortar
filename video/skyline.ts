import { openSync, writeSync } from 'node:fs'
const out = openSync('sky.bin', 'w')
const grid = new Uint8Array(240 * 135)
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const ease = (x: number) => {
  const p = clamp(x)
  return p * p * (3 - 2 * p)
}
const rand = (i: number) => Math.abs(Math.sin(31.772 * i + 6.129) * 1591.272) % 1
const ink = (color: number, v: number) => 16 * color + Math.min(15, Math.max(0, Math.round(v)))
const haze = new Uint8Array(grid.length)
for (let i = 0; i < grid.length; i++) {
  const p = Math.floor(i / 240) / 134
  haze[i] = ink(rand(i) < p ** 3 * 0.64 ? 1 : 0, 1 + rand(i + 43) * 1.6 + 3 * p ** 3)
}
for (let i = 0; i < 5400; i++) {
  const t = i / 12
  grid.set(haze)
  const sx = 230 + 1.9 * Math.sin(t * 0.116),
    sy = 90 + 17 * Math.cos(t * 0.163) + 5 * Math.sin(t * 0.063)
  for (let y = Math.floor(sy - 9); y <= sy + 9; y++)
    for (let x = 220; x < 240; x++) {
      const k = ease((8.2 - Math.hypot(x - sx, y - sy)) / 1.5)
      if (k > 0) grid[y * 240 + x] = ink(2, 2 + (10 - (y - sy) * 0.38) * k)
    }
  for (let j = 0; j < 17; j++) {
    const cx = ((j * 65 + (0.92 + rand(j) * 1.05) * t) % 312) - 36,
      cy = 4 + (j % 4) * 23 + rand(j + 72) * 9 + 2 * Math.sin(t * 0.27 + j)
    for (let y = Math.max(0, Math.floor(cy - 9)); y <= cy + 6; y++)
      for (let x = Math.max(0, Math.floor(cx - 28)); x < Math.min(cx + 28, 240); x++) {
        const a = x - cx,
          b = y - cy
        const d = Math.min(
          Math.hypot((a + 9) / 12, (b - 1) / 3.4),
          Math.hypot(a / 8, (b + 1) / 5.9),
          Math.hypot((a - 10) / 14, (b - 1) / 3.3)
        )
        const k = ease((1.15 - d) * 2.3)
        if (k > 0) grid[y * 240 + x] = ink(0, 1.8 + k * (5.8 + rand(x + y * 240)))
      }
  }
  for (let j = 0, x0 = -4; x0 < 240; j++) {
    const w = 7 + 2 * Math.floor(4 * rand(j + 6))
    const top = 127 - 11 * rand(j + 16) - 3 * Math.sin(0.245 * t + j * 1.7) - 1.4 * Math.sin(0.15 * t + 2 * j)
    for (let x = Math.max(0, x0); x < Math.min(240, x0 + w); x++)
      for (let y = Math.floor(top); y < 135; y++) {
        const win = (x - x0) % 2 && y % 3 === 2 && y > top + 1
        const light = win ? ease((Math.sin(t * 0.48 + rand(y * 240 + x) * 19) - 0.53) * 3) : 0
        grid[240 * y + x] = ink(light > 0.42 ? 4 : 3, (6.4 + rand(j + 44) * 2.8 + light * 4) * ease(y - top + 0.85))
      }
    x0 += w
  }
  writeSync(out, grid)
}
