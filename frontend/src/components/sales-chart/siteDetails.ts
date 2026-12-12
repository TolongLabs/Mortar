import type { SiteBox, SiteMaterial, SiteModel, Tree } from './siteModel'
import { PODIUM_HEIGHT, type Box, type Vec3 } from './towerModel'

export function treeCrowns(trees: Tree[]) {
  const shade: Box[] = []
  const tips: Box[] = []
  trees.forEach(({ at: [east, base, north], canopy, trunk, kind }, index) => {
    const top = base + trunk
    if (kind === 'palm') {
      for (let leaf = 0; leaf < 7; leaf++) {
        const yaw = (leaf * Math.PI * 2) / 7 + index
        const tilt = leaf % 2 ? 0.34 : -0.18
        const reach = canopy * 0.65
        const parts = leaf % 2 ? shade : tips
        parts.push({
          center: [east + Math.sin(yaw) * reach, top - Math.sin(tilt) * reach, north + Math.cos(yaw) * reach],
          size: [0.65, 0.23, canopy * 0.75],
          yaw,
          tilt
        })
      }
      return
    }
    const upright = index % 3 === 0
    const radius = canopy * (upright ? 0.76 : 1.32)
    const height = canopy * (upright ? 1.72 : 0.92)
    shade.push({ center: [east, top + height * 0.55, north], size: [radius * 0.8, height, radius * 0.8] })
    for (let lobe = 0; lobe < 3; lobe++) {
      const angle = index + (lobe * Math.PI * 2) / 3
      const offset = radius * 0.48
      const parts = (index + lobe) % 3 ? tips : shade
      parts.push({
        center: [
          east + offset * Math.sin(angle),
          top + height * (0.42 + 0.13 * lobe),
          north + offset * Math.cos(angle)
        ],
        size: [radius * 0.52, height * 0.61, radius * 0.52]
      })
    }
  })
  return { shade, tips }
}

export function siteDetails(site: SiteModel) {
  const boxes: SiteBox[] = []
  const trees = [...site.trees]
  const surfaces = site.boxes.map<SiteBox>((box) => {
    if (box.material !== 'lane') return box
    const [width, , depth] = box.size
    return { ...box, size: width > depth ? [4, 0.06, 0.62] : [0.62, 0.06, 4] }
  })
  const { min, max } = site.bounds
  const posts: Box[] = []
  const lamps: Box[] = []
  const [main, side] = site.roads
  if (!main || !side) return { boxes, posts, lamps, trees, surfaces }
  const lamp = (east: number, north: number) => {
    posts.push({ center: [east, 3.1, north], size: [0.12, 6, 0.12] })
    lamps.push({ center: [east, 6.25, north], size: [0.62, 0.3, 0.62] })
  }
  for (let east = min[0] + 14; east < max[0] - 10; east += 28) lamp(east, main.max[1] + 0.65)
  for (let north = min[2] + 14; north < main.min[1]; north += 28) lamp(side.max[0] + 1.5, north)

  const add = (material: SiteMaterial, center: Vec3, size: Vec3) => boxes.push({ material, center, size })
  const { min: west, max: eastEdge } = site.podium
  for (let east = west[0] + 4; east < eastEdge[0]; east += 12) {
    if (east > site.driveway.min[0] - 17 && east < site.driveway.max[0] + 7) continue
    trees.push({ at: [east, 0.14, main.min[1] - 10], canopy: 2.7, trunk: 3.5, kind: 'shade' })
  }
  for (let north = west[1]; north < eastEdge[1]; north += 13) {
    trees.push({ at: [west[0] - 7, 0.14, north], canopy: 3.1, trunk: 4, kind: 'shade' })
  }

  const deck = PODIUM_HEIGHT + 0.14
  const occupied = (east: number, north: number, halfWidth: number, halfDepth: number) =>
    site.deck.some(
      ({ rect }) =>
        east > rect.min[0] - halfWidth &&
        east < rect.max[0] + halfWidth &&
        north > rect.min[1] - halfDepth &&
        north < rect.max[1] + halfDepth
    )
  for (let east = west[0] + 12; east < eastEdge[0] - 8; east += 18) {
    for (const north of [eastEdge[1] - 17, eastEdge[1] - 29]) {
      if (occupied(east, north, 5, 4)) continue
      if (trees.some(({ at }) => Math.hypot(east - at[0], north - at[2]) < 6)) continue
      add('stone', [east, deck + 0.38, north], [8, 0.76, 3.6])
      add('foliage', [east, deck + 0.94, north], [7.4, 0.52, 3])
      for (const side of [-1, 1]) {
        trees.push({
          at: [east + side * 2.1, deck + 1, north],
          canopy: side < 0 ? 2.3 : 1.8,
          trunk: side < 0 ? 3.2 : 2.3,
          kind: 'shade'
        })
      }
    }
  }

  const promenade = eastEdge[1] - 23
  for (let east = west[0] + 7.5; east < eastEdge[0] - 7; east += 6) {
    if (occupied(east, promenade, 3, 3)) continue
    add('band', [east, deck + 0.04, promenade], [6, 0.08, 5])
    for (const side of [-1, 1]) {
      add('paving', [east + side * 1.5, deck + 0.09, promenade], [2.72, 0.08, 4.6])
    }
  }

  const loop = site.boxes.find(({ material }) => material === 'track')
  for (const {
    material,
    tilt,
    center: [east, level, north],
    size: [width, height, depth]
  } of site.boxes) {
    const top = level + height / 2
    if (material === 'paving' && !tilt) {
      const arrival = level < PODIUM_HEIGHT
      const spacing = arrival ? 3 : 6
      const start = north - depth / 2
      const run = !arrival && loop ? loop.center[2] - start - loop.size[2] / 2 : depth
      for (let offset = spacing / 2; offset < width; offset += spacing) {
        add('band', [east - width / 2 + offset, top + 0.01, start + run / 2], [0.24, 0.02, run])
      }
      for (let offset = spacing / 2; offset < run; offset += spacing) {
        add('band', [east, top + 0.01, start + offset], [width, 0.02, 0.24])
      }
    }
    if (material === 'water') {
      for (const side of [-1, 1]) {
        add('stone', [east, top, north + side * (depth / 2 + 0.11)], [width + 0.44, 0.15, 0.22])
        add('stone', [east + side * (width / 2 + 0.11), top, north], [0.22, 0.15, depth])
      }
    }
    if (material !== 'track') continue
    for (const side of [-1, 1]) {
      if (width > depth) {
        add('stone', [east, top, north + side * (depth / 2 - 0.06)], [width - 4, 0.06, 0.12])
      } else {
        add('stone', [east + side * (width / 2 - 0.06), top, north], [0.12, 0.06, depth - 4])
      }
    }
    if (width > depth) {
      if (north > eastEdge[1] - 5) {
        for (let offset = -width / 2 + 6; offset < width / 2 - 4; offset += 11) {
          add('stone', [east + offset, top + 0.36, north + 1.74], [8.8, 0.8, 1.46])
          add('foliage', [east + offset, top + 1.16, north + 1.74], [8.4, 1.05, 1.18])
        }
      }
      continue
    }
    const outward = Math.sign(east - (site.podium.min[0] + site.podium.max[0]) / 2)
    for (let offset = -depth / 2 + 3; offset < depth / 2 - 3; offset += 6) {
      const verge = east + outward * 1.53
      add('foliage', [verge, top + 0.64, north + offset], [1, 1.35, 5.2])
      posts.push({ center: [verge, top + 1.3, north + offset + 3], size: [0.09, 2.6, 0.09] })
      lamps.push({ center: [verge, top + 2.66, north + offset + 3], size: [0.32, 0.14, 0.32] })
    }
  }

  const stripe = (from: number, to: number, at: number, alongSide = false) => {
    const mid = (from + to) / 2
    if (alongSide) add('lane', [at, 0.21, mid], [0.5, 0.04, to - from])
    else add('lane', [mid, 0.21, at], [to - from, 0.04, 0.5])
  }
  stripe(main.min[0], site.driveway.min[0], main.min[1] + 0.55)
  stripe(site.driveway.max[0], side.min[0], main.min[1] + 0.55)
  stripe(main.min[0], main.max[0], main.max[1] - 0.55)
  for (const edge of [side.min[0] + 0.55, side.max[0] - 0.55]) {
    stripe(side.min[1], main.min[1], edge, true)
  }

  const bays = (east: number, north: number, count: number, alongSide: boolean) => {
    const part = (
      material: SiteMaterial,
      offset: number,
      level: number,
      length: number,
      height: number,
      width: number
    ) => {
      if (alongSide) add(material, [east, level, north + offset], [width, height, length])
      else add(material, [east + offset, level, north], [length, height, width])
    }
    if (alongSide) {
      part('road', count * 3, 0.16, count * 6, 0.04, 3)
      stripe(north, north + count * 6, east + 1.38, true)
    } else stripe(east, east + count * 6, north + 1.38)
    for (let slot = 0; slot <= count; slot++) {
      const offset = slot * 6
      part('lane', offset, 0.21, 0.3, 0.04, 3)
      if (slot === count || slot % 3 === 1) continue
      const paint = slot % 2 ? 'neighbour' : 'structure'
      part('band', offset + 3, 0.34, 3.8, 0.32, 1.7)
      part(paint, offset + 3, 0.77, 4.6, 0.69, 1.9)
      part(alongSide ? 'glass' : 'band', offset + 2.8, 1.34, 2.7, 0.48, 1.65)
      part(paint, offset + 2.8, 1.61, 2.72, 0.08, 1.67)
    }
  }
  bays(side.min[0] - 1.5, eastEdge[1] - 38, 6, true)
  const count = Math.min(10, Math.floor((site.driveway.min[0] - west[0] - 8) / 6))
  if (count > 0) bays(west[0] + 4, main.min[1] + 2.1, count, false)
  return { boxes, posts, lamps, trees, surfaces }
}
