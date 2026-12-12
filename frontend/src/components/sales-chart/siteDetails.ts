import type { SiteBox, SiteMaterial, SiteModel, Tree } from './siteModel'
import type { Box, Vec3 } from './towerModel'

export function treeCrowns(trees: Tree[]) {
  const shade: Box[] = []
  const tips: Box[] = []
  trees.forEach(({ at: [east, base, north], canopy, trunk, kind }, index) => {
    const top = base + trunk
    if (kind === 'palm') {
      for (let leaf = 0; leaf < 11; leaf++) {
        const yaw = (leaf * Math.PI * 2) / 11 + index
        const tilt = leaf % 2 ? 0.34 : -0.18
        const reach = canopy * 0.48
        const parts = leaf % 2 ? shade : tips
        parts.push({
          center: [east + Math.sin(yaw) * reach, top - Math.sin(tilt) * reach, north + Math.cos(yaw) * reach],
          size: [0.43, 0.17, canopy * 0.57],
          yaw,
          tilt
        })
      }
      return
    }
    const upright = index % 3 === 0
    const radius = canopy * (upright ? 0.72 : 1)
    const height = canopy * (upright ? 1.12 : 0.74)
    shade.push({ center: [east, top + height * 0.55, north], size: [radius * 0.8, height, radius * 0.8] })
    for (let lobe = 0; lobe < 4; lobe++) {
      const angle = index + (lobe * Math.PI) / 2
      const offset = radius * 0.48
      const parts = lobe % 2 ? shade : tips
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
  const { min, max } = site.bounds
  const posts: Box[] = []
  const lamps: Box[] = []
  const [main, side] = site.roads
  if (!main || !side) return { boxes, posts, lamps }
  const lamp = (east: number, north: number) => {
    posts.push({ center: [east, 3.1, north], size: [0.12, 6, 0.12] })
    lamps.push({ center: [east, 6.25, north], size: [0.62, 0.3, 0.62] })
  }
  for (let east = min[0] + 14; east < max[0] - 10; east += 28) lamp(east, main.max[1] + 0.65)
  for (let north = min[2] + 14; north < main.min[1]; north += 28) lamp(side.max[0] + 1.5, north)

  const add = (material: SiteMaterial, center: Vec3, size: Vec3) => boxes.push({ material, center, size })
  for (const {
    material,
    center: [east, level, north],
    size: [width, height, depth]
  } of site.boxes) {
    const top = level + height / 2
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
    if (width > depth) continue
    const outward = Math.sign(east - (site.podium.min[0] + site.podium.max[0]) / 2)
    for (let offset = -depth / 2 + 3; offset < depth / 2 - 3; offset += 6) {
      const verge = east + outward * 1.53
      add('foliage', [verge, top + 0.26, north + offset], [0.85, 0.65, 4.5])
      posts.push({ center: [verge, top + 1.3, north + offset + 3], size: [0.09, 2.6, 0.09] })
      lamps.push({ center: [verge, top + 2.66, north + offset + 3], size: [0.32, 0.14, 0.32] })
    }
  }

  const curb = side.min[0] - 1.5
  const start = site.podium.max[1] - 38
  add('road', [curb, 0.16, start + 18], [3, 0.04, 36])
  for (let slot = 0; slot <= 6; slot++) {
    const north = start + slot * 6
    add('lane', [curb, 0.2, north], [2.8, 0.02, 0.1])
    if (slot === 1 || slot === 4 || slot === 6) continue
    const paint = slot % 2 ? 'neighbour' : 'structure'
    add('band', [curb, 0.34, north + 3], [1.7, 0.32, 3.8])
    add(paint, [curb, 0.77, north + 3], [1.9, 0.69, 4.6])
    add('glass', [curb, 1.34, north + 2.8], [1.65, 0.48, 2.7])
    add(paint, [curb, 1.61, north + 2.8], [1.67, 0.08, 2.72])
  }
  return { boxes, posts, lamps }
}
