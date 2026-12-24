// Writes the made-up sample CAD files: the demo's floor plans in server/fixtures/layouts/ and a site plan in
// docs/cad/samples/ (millimetres, layers as in docs/cad/README.md).
// Run: node scripts/make-sample-dxf.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const plans = resolve(root, 'server/fixtures/layouts')
const samples = resolve(root, 'docs/cad/samples')
for (const dir of [plans, samples]) mkdirSync(dir, { recursive: true })

const WALL = 150 // outer wall thickness

const rect = (x1, y1, x2, y2) => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2]
]
const poly = (layer, pts) => ({ t: 'POLY', layer, pts })
const line = (layer, a, b) => ({ t: 'LINE', layer, a, b })
const text = (layer, at, s) => ({ t: 'TEXT', layer, at, s })

function dxf(ents) {
  const g = [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES']
  for (const e of ents) {
    if (e.t === 'LINE') g.push(0, 'LINE', 8, e.layer, 10, e.a[0], 20, e.a[1], 11, e.b[0], 21, e.b[1])
    else if (e.t === 'TEXT') g.push(0, 'TEXT', 8, e.layer, 10, e.at[0], 20, e.at[1], 40, 250, 1, e.s)
    else {
      g.push(0, 'LWPOLYLINE', 8, e.layer, 90, e.pts.length, 70, 1)
      for (const p of e.pts) g.push(10, p[0], 20, p[1])
    }
  }
  return [...g, 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n'
}

/**
 * A unit is W x H millimetres of clear floor, origin at the inside south-west corner.
 * rooms: [type, x1, y1, x2, y2]; walls: partitions as [x1, y1, x2, y2] solids;
 * doors/windows: [cx, cy, length, 'h' | 'v'] centred on the wall centreline.
 */
function unit({ W, H, rooms, walls, doors, windows }) {
  const e = [
    poly('M-WALL', rect(-WALL, -WALL, W + WALL, 0)),
    poly('M-WALL', rect(-WALL, H, W + WALL, H + WALL)),
    poly('M-WALL', rect(-WALL, 0, 0, H)),
    poly('M-WALL', rect(W, 0, W + WALL, H)),
    ...walls.map((w) => poly('M-WALL', rect(...w)))
  ]
  const span = ([cx, cy, len, dir], layer) =>
    dir === 'h'
      ? line(layer, [cx - len / 2, cy], [cx + len / 2, cy])
      : line(layer, [cx, cy - len / 2], [cx, cy + len / 2])
  e.push(...doors.map((d) => span(d, 'M-DOOR')), ...windows.map((w) => span(w, 'M-WINDOW')))
  for (const [type, x1, y1, x2, y2] of rooms) {
    e.push(poly('M-ROOM', rect(x1, y1, x2, y2)), text('M-ROOM', [(x1 + x2) / 2 - 300, (y1 + y2) / 2], type))
  }
  return e
}

// Layout A: 3 bedrooms, about 102 m2 (12000 x 8500).
const A = unit({
  W: 12000,
  H: 8500,
  rooms: [
    ['MASTER BED', 0, 0, 4200, 3900],
    ['BATH', 4300, 0, 6300, 3900],
    ['BED', 6400, 0, 9100, 3900],
    ['BED', 9200, 0, 12000, 3900],
    ['LIVING', 0, 4000, 4500, 8500],
    ['DINING', 4500, 4000, 8600, 8500],
    ['KITCHEN', 8700, 4000, 12000, 8500]
  ],
  walls: [
    [4200, 0, 4300, 3900],
    [6300, 0, 6400, 3900],
    [9100, 0, 9200, 3900],
    [0, 3900, 12000, 4000],
    [8600, 4000, 8700, 8500]
  ],
  doors: [
    [1450, 3950, 900, 'h'],
    [5000, 3950, 800, 'h'],
    [7600, 3950, 900, 'h'],
    [10300, 3950, 900, 'h'],
    [8650, 6250, 1500, 'v'],
    [2500, 8575, 1000, 'h']
  ],
  windows: [
    [2100, -75, 1800, 'h'],
    [5300, -75, 900, 'h'],
    [7750, -75, 1500, 'h'],
    [10600, -75, 1600, 'h'],
    [-75, 6250, 2500, 'v'],
    [6250, 8575, 2200, 'h'],
    [12075, 6250, 1500, 'v']
  ]
})

// Layout B: 2 bedrooms, about 82 m2 (10000 x 8200).
const B = unit({
  W: 10000,
  H: 8200,
  rooms: [
    ['MASTER BED', 0, 0, 4000, 3800],
    ['BATH', 4100, 0, 5900, 3800],
    ['BED', 6000, 0, 10000, 3800],
    ['LIVING', 0, 3900, 6000, 8200],
    ['KITCHEN', 6100, 3900, 10000, 8200]
  ],
  walls: [
    [4000, 0, 4100, 3800],
    [5900, 0, 6000, 3800],
    [0, 3800, 10000, 3900],
    [6000, 3900, 6100, 8200]
  ],
  doors: [
    [1400, 3850, 900, 'h'],
    [5000, 3850, 800, 'h'],
    [7600, 3850, 900, 'h'],
    [6050, 6000, 1500, 'v'],
    [2500, 8275, 1000, 'h']
  ],
  windows: [
    [2000, -75, 1800, 'h'],
    [5000, -75, 900, 'h'],
    [8000, -75, 2000, 'h'],
    [-75, 6000, 2500, 'v'],
    [8000, 8275, 1800, 'h'],
    [10075, 6000, 1400, 'v']
  ]
})

// Site plan: one floor of a block, eight units, A and B alternating. Not to scale of the unit plans.
const site = []
const names = ['01', '02', '03', '04', '05', '06', '07', '08']
names.forEach((n, i) => {
  const x = (i % 4) * 12500
  const y = i < 4 ? 0 : 9500
  const layout = i % 2 === 0 ? 'A' : 'B'
  site.push(poly('M-UNIT', rect(x, y, x + 12000, y + 9000)))
  site.push(text('M-UNIT', [x + 4000, y + 4500], `A-05-${n} ${layout}`))
})

writeFileSync(resolve(plans, 'layout-a.dxf'), dxf(A))
writeFileSync(resolve(plans, 'layout-b.dxf'), dxf(B))
writeFileSync(resolve(samples, 'site-plan.dxf'), dxf(site))
console.log('wrote 3 files')
