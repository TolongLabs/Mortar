import type { Rect } from './siteModel'
import {
  BAY_DEPTH,
  BAY_WIDTH,
  CORRIDOR,
  FLOOR_HEIGHT,
  OVERRUN,
  PODIUM_HEIGHT,
  SLAB,
  type Box,
  type TowerModel
} from './towerModel'

export function towerDetails(model: TowerModel, driveway: Rect, inside?: string) {
  const frames: Box[] = []
  const rails: Box[] = []
  const guards: Box[] = []
  const trim: Box[] = []
  const lobby: Box[] = []
  const panels: Box[] = []
  const canopies: Box[] = []
  const towers = new Map(model.towers.map((tower) => [tower.block, tower]))
  for (const unit of model.units.values()) {
    if (unit.code === inside) continue
    const direction = unit.side === 'front' ? 1 : -1
    const {
      center: [east, level, north],
      size: [width, thickness, depth]
    } = unit.balcony
    const base = level + thickness / 2
    const outside = north + direction * (depth / 2 - 0.08)
    const face = unit.center[2] + (direction * unit.size[2]) / 2
    const height = 1.16
    rails.push({ center: [east, base + height / 2, outside], size: [width, height, 0.07] })
    guards.push({ center: [east, base + height, outside], size: [width, 0.18, 0.2] })
    trim.push({ center: [east, base - 0.18, north], size: [width + 0.18, 0.34, depth + 0.16] })
    for (const side of [-1, 1]) {
      const end = east + side * (width / 2 - 0.08)
      rails.push({ center: [end, base + height / 2, north], size: [0.07, height, depth - 0.1] })
      guards.push({ center: [end, base + height, north], size: [0.18, 0.18, depth] })
      guards.push({ center: [end, base + height / 2, outside], size: [0.16, height, 0.16] })
      frames.push({
        center: [east + side * (unit.size[0] / 2 - 0.24), unit.center[1], face + direction * 0.1],
        size: [0.48, unit.size[1], 0.2]
      })
    }
    frames.push({
      center: [east, unit.center[1] + unit.size[1] / 2 - 0.11, face + direction * 0.1],
      size: [unit.size[0] - 0.96, 0.22, 0.2]
    })

    trim.push({
      center: [east + direction * 1.45, unit.center[1] - 0.11, face + direction * 0.07],
      size: [0.18, unit.size[1] - 0.22, 0.14]
    })

    const tower = towers.get(unit.block)!
    const bay = Math.floor((east - tower.left) / BAY_WIDTH)
    const rightEnd = east + BAY_WIDTH / 2 === tower.left + tower.size[0]
    const storey = level + (FLOOR_HEIGHT - SLAB) / 2
    for (const side of [-1, 1]) {
      const corner = side < 0 ? bay === 0 : rightEnd
      const boundary = east + (side * BAY_WIDTH) / 2
      if (corner) {
        panels.push({
          center: [boundary, storey, unit.center[2] - direction * (unit.size[2] / 2 - 1.3)],
          size: [0.5, FLOOR_HEIGHT, 2.6]
        })
        trim.push({ center: [boundary, storey, face - direction * 0.8], size: [0.56, FLOOR_HEIGHT, 1.6] })
      }
      if (!corner && (side > 0 || bay % 2 !== 0)) continue
      const fin = corner ? trim : panels
      fin.push({
        center: [boundary, storey, face + direction * 0.66],
        size: [corner ? 0.8 : 1.15, FLOOR_HEIGHT, 1.32]
      })
    }
  }

  for (const { crown, roof, size, left, front } of model.towers) {
    const [east, , north] = crown.center
    const [width, , depth] = crown.size
    if (size[2] > 2 * BAY_DEPTH) {
      const height = model.floors.length * FLOOR_HEIGHT
      for (const side of [-1, 1]) {
        trim.push({
          center: [east + (side * size[0]) / 2, roof - height / 2, north],
          size: [0.84, height, CORRIDOR]
        })
      }
    }
    const entry = left - 3.7
    const deck = PODIUM_HEIGHT + 0.1
    const lintel = deck + 4.6
    lobby.push({ center: [entry, deck + 2.3, front - 1], size: [7.4, 4.6, 6] })
    for (let pane = -2; pane <= 2; pane++) {
      frames.push({ center: [entry + pane * 1.85, deck + 2.3, front + 2.04], size: [0.18, 4.6, 0.18] })
    }
    for (let pane = -1; pane <= 1; pane++) {
      frames.push({ center: [entry - 3.74, deck + 2.3, front + pane * 2 - 1], size: [0.18, 4.6, 0.18] })
    }
    for (const side of [-1, 1]) {
      panels.push({ center: [entry + side * 4, deck + 2.3, front + 4.3], size: [0.52, 4.6, 0.52] })
    }
    trim.push({ center: [entry, deck + 3.1, front + 2.1], size: [7.6, 0.22, 0.2] })
    canopies.push({ center: [left - 4.5, lintel + 0.32, front + 0.5], size: [9, 0.64, 9.6] })
    frames.push({ center: [left - 4.5, lintel, front + 0.5], size: [9, 0.16, 9.7] })
    lobby.push({ center: [entry, lintel + 0.7, front - 1], size: [6, 0.16, 4.2] })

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
  return { frames, rails, guards, trim, lobby, panels, canopies }
}
