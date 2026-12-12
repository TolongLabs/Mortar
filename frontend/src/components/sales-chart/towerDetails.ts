import type { Rect } from './siteModel'
import { OVERRUN, type Box, type TowerModel } from './towerModel'

export function towerDetails(model: TowerModel, driveway: Rect, inside?: string) {
  const frames: Box[] = []
  const rails: Box[] = []
  const trim: Box[] = []
  const lobby: Box[] = []
  for (const unit of model.units.values()) {
    if (unit.code === inside) continue
    const direction = unit.side === 'front' ? 1 : -1
    const {
      center: [east, level, north],
      size: [width, thickness, depth]
    } = unit.balcony
    const base = level + thickness / 2
    const outside = north + direction * (depth / 2 - 0.05)
    const face = unit.center[2] + (direction * unit.size[2]) / 2
    const height = 1.08
    rails.push({ center: [east, base + height / 2, outside], size: [width, height, 0.025] })
    trim.push({ center: [east, base + height, outside], size: [width, 0.055, 0.075] })
    trim.push({ center: [east, level - thickness / 2, north], size: [width - 0.08, 0.08, depth - 0.08] })
    for (const side of [-1, 1]) {
      const end = east + side * (width / 2 - 0.04)
      rails.push({ center: [end, base + height / 2, north], size: [0.025, height, depth - 0.1] })
      trim.push({ center: [end, base + height, north], size: [0.075, 0.055, depth - 0.1] })
      frames.push({
        center: [east + (side * unit.size[0]) / 6, unit.center[1], face + direction * 0.045],
        size: [0.075, unit.size[1], 0.09]
      })
    }
    frames.push({ center: [east, unit.center[1] + 0.93, face + direction * 0.03], size: [unit.size[0], 0.06, 0.06] })
  }

  for (const { crown, roof } of model.towers) {
    const [east, , north] = crown.center
    const [width, , depth] = crown.size
    const base = roof + OVERRUN
    trim.push({ center: [east, base - 0.18, north], size: [width + 0.5, 0.36, depth + 0.5] })
    for (const side of [-1, 1]) {
      for (let row = 0; row < 6; row++) {
        const level = base + 0.3 + row * 0.42
        frames.push({ center: [east, level, north + (side * depth) / 2], size: [width, 0.18, 0.25] })
        frames.push({ center: [east + (side * width) / 2, level, north], size: [0.25, 0.18, depth] })
      }
    }
  }

  const entrance = (driveway.min[0] + driveway.max[0]) / 2
  const front = driveway.min[1]
  lobby.push({ center: [entrance, 2.3, front + 0.24], size: [12, 4.2, 0.26] })
  for (let bay = -4; bay <= 4; bay++) {
    frames.push({ center: [entrance + bay * 1.5, 2.3, front + 0.41], size: [0.1, 4.2, 0.12] })
  }
  frames.push({ center: [entrance, 2.9, front + 0.43], size: [12, 0.12, 0.15] })
  trim.push({ center: [entrance, 2.98, front + 1.1], size: [4.4, 0.18, 1.6] })
  for (const side of [-1, 1]) {
    trim.push({ center: [entrance + side * 0.18, 1.4, front + 0.5], size: [0.05, 1.15, 0.08] })
    trim.push({ center: [entrance + side * 6.3, 2.3, front + 0.35], size: [0.5, 4.2, 0.7] })
  }
  return { frames, rails, trim, lobby }
}
