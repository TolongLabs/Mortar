// Builds frontend/public/interior/: compressed CC0 furniture + textures, manifest.json and CREDITS.md.
// Sources are Poly Haven (CC0, https://polyhaven.com/license); a few simple pieces are generated here.
// Run: node scripts/build-interior-assets.mjs   (needs network on first run; downloads are cached in node_modules/.cache)
// Outputs: desktop files (GLB with 1K WebP textures, meshopt) in interior/, phone files (512 px) in interior/phone/.
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Document, NodeIO, getBounds } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, mergeDocuments, meshopt, prune, textureCompress, unpartition } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(root, 'frontend/public/interior')
const CACHE = resolve(root, 'node_modules/.cache/interior-src')
const TODAY = new Date().toISOString().slice(0, 10)

// ---- sources -------------------------------------------------------------------------------------------------------

// Poly Haven models. height = real-world height in metres the model is scaled to (null keeps native size).
const MODELS = {
  modern_coffee_table_01: { rotY: 90 }, // modelled long side along z
  modern_wooden_cabinet: { width: 1.8 }, // 2.44 m native, too long for a small living wall
  modern_arm_chair_01: {},
  dining_table: { height: 0.76 },
  dining_chair_02: {},
  potted_plant_04: { height: 0.6 },
  modern_ceiling_lamp_01: {}
}
// Poly Haven textures (diffuse + GL normal).
const TEXTURES = [
  'scuffed_cement',
  'wood_floor',
  'laminate_floor_02',
  'beige_wall_001',
  'white_plaster_02',
  'interior_tiles',
  'long_white_tiles',
  'rough_linen'
]
// Poly Haven textures baked into the script-made furniture (small greyscale maps, tinted per pack). Not copied to textures/.
const PIECE_TEXTURES = ['oak_veneer_01', 'marble_01']

const finish = (name, floor, wall, wet) => ({
  name,
  floor: `textures/${floor}_diff.webp`,
  floorNormal: `textures/${floor}_nor.webp`,
  wall: `textures/${wall}_diff.webp`,
  wallNormal: `textures/${wall}_nor.webp`,
  wet: `textures/${wet}_diff.webp`,
  wetNormal: `textures/${wet}_nor.webp`,
  tileMm: 1200
})
const FINISHES = {
  bare: finish('Bare cement', 'scuffed_cement', 'white_plaster_02', 'scuffed_cement'),
  'modern-warm': finish('Modern warm', 'wood_floor', 'beige_wall_001', 'interior_tiles'),
  'scandi-light': finish('Scandi light', 'laminate_floor_02', 'white_plaster_02', 'long_white_tiles')
}

// ---- helpers -------------------------------------------------------------------------------------------------------

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })

async function getJson(url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return r.json()
}
async function download(url, file) {
  if (existsSync(file)) return
  await mkdir(dirname(file), { recursive: true })
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  await writeFile(file, Buffer.from(await r.arrayBuffer()))
}
const info = {}
async function polyInfo(slug) {
  return (info[slug] ??= await getJson(`https://api.polyhaven.com/info/${slug}`))
}

async function fetchModel(slug) {
  const files = await getJson(`https://api.polyhaven.com/files/${slug}`)
  const g = files.gltf['1k'].gltf
  const dir = resolve(CACHE, 'models', slug)
  await download(g.url, resolve(dir, `${slug}.gltf`))
  for (const [rel, f] of Object.entries(g.include)) await download(f.url, resolve(dir, rel))
  return resolve(dir, `${slug}.gltf`)
}
async function fetchTexture(slug, map) {
  const files = await getJson(`https://api.polyhaven.com/files/${slug}`)
  const f = files[map]['1k'].jpg
  const file = resolve(CACHE, 'textures', `${slug}_${map}.jpg`)
  await download(f.url, file)
  return file
}

/** Scale to a real height (metres, or native), turn about y, centre on x/z, stand on y = 0. Returns size in mm. */
function fit(doc, { height, width, rotY = 0 } = {}) {
  const scene = doc.getRoot().listScenes()[0]
  const b0 = getBounds(scene)
  const s = height ? height / (b0.max[1] - b0.min[1]) : width ? width / (b0.max[0] - b0.min[0]) : 1
  const inner = doc.createNode('fit').setScale([s, s, s])
  inner.setTranslation([(-(b0.min[0] + b0.max[0]) / 2) * s, -b0.min[1] * s, (-(b0.min[2] + b0.max[2]) / 2) * s])
  const outer = doc
    .createNode('turn')
    .setRotation([0, Math.sin((rotY * Math.PI) / 360), 0, Math.cos((rotY * Math.PI) / 360)])
  for (const n of scene.listChildren()) {
    scene.removeChild(n)
    inner.addChild(n)
  }
  outer.addChild(inner)
  scene.addChild(outer)
  const b = getBounds(scene)
  return {
    w: Math.round((b.max[0] - b.min[0]) * 1000),
    d: Math.round((b.max[2] - b.min[2]) * 1000),
    h: Math.round((b.max[1] - b.min[1]) * 1000)
  }
}

async function write(doc, file, px) {
  await doc.transform(
    unpartition(),
    dedup(),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [px, px], quality: 80 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' })
  )
  await mkdir(dirname(file), { recursive: true })
  await io.write(file, doc)
}

// ---- generated pieces (no third-party content) ---------------------------------------------------------------------

const FACES = [
  [
    [0, 0, 1],
    [
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
      [-1, 1, 1]
    ]
  ],
  [
    [0, 0, -1],
    [
      [1, -1, -1],
      [-1, -1, -1],
      [-1, 1, -1],
      [1, 1, -1]
    ]
  ],
  [
    [1, 0, 0],
    [
      [1, -1, 1],
      [1, -1, -1],
      [1, 1, -1],
      [1, 1, 1]
    ]
  ],
  [
    [-1, 0, 0],
    [
      [-1, -1, -1],
      [-1, -1, 1],
      [-1, 1, 1],
      [-1, 1, -1]
    ]
  ],
  [
    [0, 1, 0],
    [
      [-1, 1, 1],
      [1, 1, 1],
      [1, 1, -1],
      [-1, 1, -1]
    ]
  ],
  [
    [0, -1, 0],
    [
      [-1, -1, -1],
      [1, -1, -1],
      [1, -1, 1],
      [-1, -1, 1]
    ]
  ]
]
/** A box mesh node: centre c and size s in metres. uvScale tiles a texture per metre. */
function box(doc, buf, mat, c, s, uvScale = 1) {
  const pos = [],
    nor = [],
    uv = [],
    idx = []
  for (const [n, corners] of FACES) {
    const base = pos.length / 3
    corners.forEach(([x, y, z], i) => {
      pos.push(c[0] + (x * s[0]) / 2, c[1] + (y * s[1]) / 2, c[2] + (z * s[2]) / 2)
      nor.push(...n)
      const u = (i === 1 || i === 2 ? 1 : 0) * Math.max(s[0], s[2]) * uvScale
      const v = (i >= 2 ? 1 : 0) * Math.max(s[1], s[2], s[0]) * uvScale
      uv.push(u, v)
    })
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const acc = (type, arr, A) => doc.createAccessor().setType(type).setArray(new A(arr)).setBuffer(buf)
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', acc('VEC3', pos, Float32Array))
    .setAttribute('NORMAL', acc('VEC3', nor, Float32Array))
    .setAttribute('TEXCOORD_0', acc('VEC2', uv, Float32Array))
    .setIndices(acc('SCALAR', idx, Uint16Array))
    .setMaterial(mat)
  return doc.createNode().setMesh(doc.createMesh().addPrimitive(prim))
}
// Colour roles per pack (sRGB hex, converted to glTF linear factors). Roughness is 0.4 or more, steel 0.35.
const PALETTE = {
  warm: {
    wood: '#B98152',
    case: '#5B4636',
    caseLow: '#5B4636',
    caseUp: '#D9CDBD',
    soft: '#4A4743',
    accent: '#CFC3B0',
    bedding: '#F2F0EB',
    head: '#3A3835',
    marble: '#E4E1DC',
    steel: '#B9BCBE',
    dark: '#1B1A19',
    rugF: '#D8CCB8',
    rugB: '#B2A38C'
  },
  light: {
    wood: '#D2AE7C',
    case: '#E7E3DA',
    caseLow: '#C2BBAD',
    caseUp: '#E2DDD2',
    soft: '#8C877C',
    accent: '#8E8A80',
    bedding: '#F5F4F1',
    head: '#D9D5CB',
    marble: '#E4E1DC',
    steel: '#9EA2A4',
    dark: '#2B2A28',
    rugF: '#E3E0D8',
    rugB: '#C6C0B3'
  }
}
const ROUGH = { steel: 0.35, marble: 0.4, wood: 0.55, case: 0.6, caseLow: 0.6, caseUp: 0.6, dark: 0.8, head: 0.85 }
// Roles that carry a texture: [file, repeats per metre]. The map is greyscale and tinted by the role colour.
const TEXTURED = {
  wood: ['oak_veneer_01_Diffuse', 2],
  marble: ['marble_01_Diffuse', 1],
  rugF: ['rough_linen_Diffuse', 1]
}
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const hexLinear = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255))
const MAP_LEVEL = 0.85 // mean sRGB level the greyscale maps are normalised to, so the tint colour reads as designed

// Pieces in mm: B(role, centre x, bottom y, centre z, size x, size y, size z, lean degrees); front is +z, back at -z.
// These are the box lists of the approved design (design-direction.md).
const B = (role, x, y0, z, sx, sy, sz, lean = 0) => ({ role, x, y0, z, sx, sy, sz, lean })
const legs = (role, x, z, h, t) =>
  [
    [-x, -z],
    [x, -z],
    [-x, z],
    [x, z]
  ].map(([a, b]) => B(role, a, 0, b, t, h, t))
const PIECES = {
  SOFA: () => [
    ...legs('wood', 800, 350, 140, 44),
    B('soft', 0, 140, 0, 1520, 120, 850),
    B('soft', 0, 260, -380, 1520, 500, 90),
    B('soft', -380, 260, 50, 756, 160, 700),
    B('soft', 380, 260, 50, 756, 160, 700),
    B('soft', -380, 420, -260, 756, 320, 150, -8),
    B('soft', 380, 420, -260, 756, 320, 150, -8),
    B('soft', -830, 140, 0, 140, 420, 850),
    B('soft', 830, 140, 0, 140, 420, 850),
    B('accent', 520, 420, -60, 380, 330, 110)
  ],
  MASTER_BED: () => [
    B('dark', 0, 0, 0, 1500, 100, 1950),
    B('wood', 0, 100, 0, 1600, 200, 2050),
    B('head', 0, 100, -980, 1600, 900, 90),
    ...[-600, -300, 0, 300, 600].map((x) => B('head', x, 260, -923, 280, 690, 24)),
    B('bedding', 0, 300, 60, 1520, 230, 1930),
    B('bedding', 0, 530, 385, 1540, 50, 1270),
    B('accent', 0, 580, 800, 1540, 20, 420),
    B('bedding', -390, 530, -700, 700, 130, 400),
    B('bedding', 390, 530, -700, 700, 130, 400),
    B('accent', -260, 580, -420, 380, 90, 120),
    B('accent', 260, 580, -420, 380, 90, 120)
  ],
  BED: () => [
    B('dark', 0, 0, 0, 1000, 80, 1900),
    B('wood', 0, 80, 0, 1100, 180, 2000),
    B('head', 0, 80, -965, 1100, 820, 70),
    B('wood', 0, 900, -965, 1100, 100, 70),
    B('bedding', 0, 260, 40, 1040, 200, 1900),
    B('bedding', 0, 460, 330, 1060, 40, 1300),
    B('bedding', 0, 460, -720, 640, 110, 380),
    B('accent', 0, 500, 760, 1060, 15, 380)
  ],
  WARDROBE: () => [
    B('dark', 0, 0, -20, 1700, 80, 540),
    B('case', 0, 80, -20, 1800, 2020, 560),
    B('case', -605, 100, 280, 590, 1980, 20),
    B('case', 605, 100, 280, 590, 1980, 20),
    B('wood', 0, 100, 295, 620, 1980, 20),
    B('dark', -300, 400, 308, 14, 1400, 6),
    B('dark', 300, 400, 308, 14, 1400, 6)
  ],
  NIGHTSTAND: () => [
    ...legs('wood', 190, 170, 180, 28),
    B('case', 0, 180, 0, 430, 280, 400),
    B('dark', 0, 322, 201, 420, 8, 6),
    B('dark', 0, 400, 201, 140, 14, 6),
    B('dark', 0, 260, 201, 140, 14, 6),
    B('wood', 0, 460, 0, 450, 40, 420)
  ],
  KITCHEN_RUN: () => {
    const o = [
      B('steel', -1150, 0, 0, 700, 2100, 620),
      B('dark', -1150, 1400, 312, 700, 10, 4),
      B('dark', -840, 900, 320, 14, 400, 16),
      B('dark', -840, 1500, 320, 14, 400, 16),
      B('dark', 350, 0, -30, 2300, 100, 540),
      B('caseLow', 350, 100, 0, 2300, 720, 600),
      B('marble', 350, 820, 10, 2300, 30, 640),
      B('marble', 350, 850, -300, 2300, 450, 20),
      B('dark', 637, 850, 0, 580, 6, 500),
      B('steel', 1212, 846, 0, 520, 6, 380),
      B('steel', 1212, 850, -200, 24, 200, 24),
      B('steel', 1212, 1030, -150, 24, 22, 120),
      B('caseUp', 350, 1400, -125, 2300, 700, 350)
    ]
    for (const cx of [-512.5, 62.5, 637.5, 1212.5])
      o.push(
        B('caseLow', cx, 110, 309, 571, 700, 18),
        B('dark', cx, 800, 312, 571, 12, 8),
        B('caseUp', cx, 1405, 59, 571, 690, 18)
      )
    return o
  },
  VANITY: () => [
    B('case', 0, 380, 0, 800, 380, 440),
    B('wood', 0, 390, 226, 780, 180, 12),
    B('wood', 0, 580, 226, 780, 170, 12),
    B('marble', 0, 760, 0, 800, 30, 450),
    B('marble', 0, 790, -215, 800, 60, 20),
    B('bedding', 0, 790, -10, 440, 4, 300),
    B('steel', 0, 790, -170, 22, 80, 22),
    B('steel', 0, 850, -150, 22, 20, 90)
  ],
  RUG: () => [B('rugB', 0, 0, 0, 2400, 12, 1600), B('rugF', 0, 0, 0, 2320, 15, 1520)]
}

/** Greyscale map for a textured role: tiny (256 px, the grain and veining are large scale), mean level normalised. */
const mapCache = {}
async function map(file) {
  if (!mapCache[file]) {
    const src = resolve(CACHE, 'textures', `${file}.jpg`)
    const grey = await sharp(src).resize(256, 256).greyscale().toBuffer()
    const mean = (await sharp(grey).stats()).channels[0].mean
    mapCache[file] = await sharp(grey)
      .linear((MAP_LEVEL * 255) / mean, 0)
      .webp({ quality: 75 })
      .toBuffer()
  }
  return mapCache[file]
}

/** One piece as a glTF document: its boxes, in metres, with the pack's colours. */
async function piece(name, boxes, pack) {
  const doc = new Document()
  const buf = doc.createBuffer()
  const scene = doc.createScene()
  const mats = {}
  const tex = {}
  for (const b of boxes) {
    if (!mats[b.role]) {
      const [file] = TEXTURED[b.role] ?? []
      const m = doc
        .createMaterial(`${name}-${b.role}`)
        .setRoughnessFactor(ROUGH[b.role] ?? 0.9)
        .setMetallicFactor(0)
      const rgb = hexLinear(PALETTE[pack][b.role])
      if (file) {
        tex[file] ??= doc
          .createTexture(file)
          .setImage(await map(file))
          .setMimeType('image/webp')
        m.setBaseColorTexture(tex[file])
        // the map averages MAP_LEVEL (sRGB), so divide that out of the tint
        m.setBaseColorFactor([...rgb.map((v) => Math.min(1, v / lin(MAP_LEVEL))), 1])
      } else m.setBaseColorFactor([...rgb, 1])
      mats[b.role] = m
    }
    const [, rep = 1] = TEXTURED[b.role] ?? []
    const m = 0.001
    const n = box(doc, buf, mats[b.role], [0, (b.sy * m) / 2, 0], [b.sx * m, b.sy * m, b.sz * m], rep)
    // a leaning box pivots on its bottom edge
    const pivot = doc.createNode().setTranslation([b.x * m, b.y0 * m, b.z * m])
    if (b.lean) pivot.setRotation([Math.sin((b.lean * Math.PI) / 360), 0, 0, Math.cos((b.lean * Math.PI) / 360)])
    scene.addChild(pivot.addChild(n))
  }
  return doc
}

// ---- main ----------------------------------------------------------------------------------------------------------

const TIERS = [
  { px: 1024, dir: '' },
  { px: 512, dir: 'phone/' }
]
const manifest = {
  version: 1,
  note: 'glTF units are metres; scale turns them into mm. w, d, h are the item box in mm. lift = mm above the floor. Phone files: same path under phonePrefix.',
  phonePrefix: 'phone/',
  packs: {},
  finishes: FINISHES
}
const sources = [] // credits rows
const made = {} // key -> { glb, w, d, h }

async function textures() {
  for (const t of TEXTURES) {
    for (const [map, suf, q] of [
      ['Diffuse', 'diff', 78],
      ['nor_gl', 'nor', 85]
    ]) {
      if (t === 'rough_linen' && suf === 'nor') continue
      const src = await fetchTexture(t, map)
      for (const { px, dir } of TIERS) {
        await mkdir(resolve(OUT, dir, 'textures'), { recursive: true })
        await sharp(src)
          .resize(px, px)
          .webp({ quality: q })
          .toFile(resolve(OUT, dir, 'textures', `${t}_${suf}.webp`))
      }
    }
    sources.push(['texture', t, await polyInfo(t)])
  }
  for (const t of PIECE_TEXTURES) {
    await fetchTexture(t, 'Diffuse')
    sources.push(['texture', t, await polyInfo(t)])
  }
}

async function polyModels() {
  for (const [slug, opt] of Object.entries(MODELS)) {
    let size
    for (const { px, dir } of TIERS) {
      const doc = await io.read(await fetchModel(slug))
      size = fit(doc, opt)
      await write(doc, resolve(OUT, dir, 'models', `${slug}.glb`), px)
    }
    made[slug] = { glb: `models/${slug}.glb`, ...size }
    sources.push(['model', slug, await polyInfo(slug)])
  }
}

/** Table with four chairs, composed from the two Poly Haven models. */
async function diningSet() {
  for (const { px, dir } of TIERS) {
    const table = await io.read(await fetchModel('dining_table'))
    const chair = await io.read(await fetchModel('dining_chair_02'))
    fit(table, MODELS.dining_table)
    fit(chair, MODELS.dining_chair_02)
    mergeDocuments(table, chair)
    const [scene, chairScene] = table.getRoot().listScenes()
    const parts = []
    chairScene.traverse((n) => n.getMesh() && parts.push({ mesh: n.getMesh(), m: n.getWorldMatrix() }))
    const tb = getBounds(scene)
    const w = tb.max[0] - tb.min[0]
    const d = tb.max[2] - tb.min[2]
    for (const [x, z, ry] of [
      [-w / 4, d / 2 + 0.06, 180],
      [w / 4, d / 2 + 0.06, 180],
      [-w / 4, -d / 2 - 0.06, 0],
      [w / 4, -d / 2 - 0.06, 0]
    ]) {
      const slot = table
        .createNode('chair')
        .setTranslation([x, 0, z])
        .setRotation([0, Math.sin((ry * Math.PI) / 360), 0, Math.cos((ry * Math.PI) / 360)])
      for (const p of parts) slot.addChild(table.createNode().setMesh(p.mesh).setMatrix(p.m))
      scene.addChild(slot)
    }
    chairScene.dispose()
    const b = getBounds(scene)
    made.DINING_SET = {
      glb: 'models/dining-set.glb',
      w: Math.round((b.max[0] - b.min[0]) * 1000),
      d: Math.round((b.max[2] - b.min[2]) * 1000),
      h: Math.round((b.max[1] - b.min[1]) * 1000)
    }
    await write(table, resolve(OUT, dir, 'models/dining-set.glb'), px)
  }
}

async function generated(name, key, pack) {
  let size, lift
  for (const { px, dir } of TIERS) {
    const boxes = PIECES[key]()
    const doc = await piece(name, boxes, pack)
    size = fit(doc)
    // fit() stands the piece on y = 0; a wall-hung piece goes back up by the manifest lift
    lift = Math.min(...boxes.map((b) => b.y0))
    await write(doc, resolve(OUT, dir, 'models', `${name}.glb`), px)
  }
  return { glb: `models/${name}.glb`, ...size, ...(lift > 0 && { lift }) }
}

const item = (key, room, extra = {}) => ({ ...made[key], scale: 1000, room, ...extra })

async function main() {
  await rm(OUT, { recursive: true, force: true })
  await mkdir(OUT, { recursive: true })
  await textures()
  await polyModels()
  await diningSet()
  for (const c of ['warm', 'light']) {
    for (const [k, file] of [
      ['SOFA', 'sofa'],
      ['MASTER_BED', 'bed-master'],
      ['BED', 'bed-single'],
      ['WARDROBE', 'wardrobe'],
      ['NIGHTSTAND', 'nightstand'],
      ['KITCHEN_RUN', 'kitchen-run'],
      ['VANITY', 'vanity'],
      ['RUG', 'rug']
    ])
      made[`${k}_${c}`] = await generated(`${file}-${c}`, k, c)
  }
  const common = (c) => ({
    SOFA: item(`SOFA_${c}`, 'LIVING'),
    COFFEE_TABLE: item('modern_coffee_table_01', 'LIVING'),
    RUG: item(`RUG_${c}`, 'LIVING'),
    PLANT: item('potted_plant_04', 'LIVING'),
    LAMP: item('modern_ceiling_lamp_01', 'LIVING', { lift: 2800 - made.modern_ceiling_lamp_01.h }),
    DINING_SET: item('DINING_SET', 'DINING'),
    KITCHEN_RUN: item(`KITCHEN_RUN_${c}`, 'KITCHEN'),
    MASTER_BED: item(`MASTER_BED_${c}`, 'MASTER BED'),
    MASTER_WARDROBE: item(`WARDROBE_${c}`, 'MASTER BED'),
    MASTER_NIGHTSTAND: item(`NIGHTSTAND_${c}`, 'MASTER BED'),
    BED: item(`BED_${c}`, 'BED'),
    WARDROBE: item(`WARDROBE_${c}`, 'BED'),
    NIGHTSTAND: item(`NIGHTSTAND_${c}`, 'BED'),
    VANITY: item(`VANITY_${c}`, 'BATH')
  })
  manifest.packs = {
    bare: { name: 'Bare', items: {} },
    'modern-warm': {
      name: 'Modern warm',
      items: { ...common('warm'), TV_UNIT: item('modern_wooden_cabinet', 'LIVING') }
    },
    'scandi-light': {
      name: 'Scandi light',
      items: { ...common('light'), ARMCHAIR: item('modern_arm_chair_01', 'LIVING') }
    }
  }
  await writeFile(resolve(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')

  const rows = sources.map(([kind, slug, i]) => {
    const who = Object.keys(i.authors ?? {}).join(', ') || 'Poly Haven'
    return `| ${kind} | ${i.name} | ${who} | https://polyhaven.com/a/${slug} | CC0 1.0 |`
  })
  await writeFile(
    resolve(OUT, 'CREDITS.md'),
    `# Interior assets: credits and licences

Generated by \`scripts/build-interior-assets.mjs\` on ${TODAY}. Do not edit by hand.

Every third-party asset below is from Poly Haven and is licensed CC0 1.0 (public domain dedication,
https://polyhaven.com/license, https://creativecommons.org/publicdomain/zero/1.0/). Attribution is not
required; it is listed here for provenance. Files were re-sized, converted to WebP and meshopt-compressed.

| Kind | Asset | Author | Source | Licence |
| --- | --- | --- | --- | --- |
${rows.join('\n')}

The sofa, beds, wardrobes, night stands, kitchen runs, vanities and rugs are made by the script from boxes
(no third-party models). Their oak parts use the oak_veneer_01 texture, their marble parts marble_01 and the rug
rough_linen, all listed above, as small greyscale maps tinted per pack. The dining set is the dining_table and
dining_chair_02 models composed by the script.

Poly Haven has no modern sofa, bed, wardrobe, kitchen run or bathroom vanity, so those are made by the script.
`
  )
  console.log('done')
}
await main()
