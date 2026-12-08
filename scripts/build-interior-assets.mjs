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
  sofa_02: {},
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
function build(parts) {
  const doc = new Document()
  const buf = doc.createBuffer()
  const mats = {}
  const mat = (name, rgb, rough = 0.7) =>
    (mats[name] ??= doc
      .createMaterial(name)
      .setBaseColorFactor([...rgb, 1])
      .setRoughnessFactor(rough)
      .setMetallicFactor(0))
  const scene = doc.createScene()
  for (const n of parts({ doc, buf, mat, box })) scene.addChild(n)
  return doc
}
// Two colourways: warm walnut and light oak.
const WOOD = { warm: [0.2, 0.1, 0.05], light: [0.62, 0.45, 0.28] }
const BODY = { warm: [0.28, 0.17, 0.1], light: [0.85, 0.83, 0.78] }
const FABRIC = { warm: [0.78, 0.72, 0.62], light: [0.9, 0.9, 0.88] }

const GENERATED = {
  BED: (c, w, d) => ({
    w,
    d,
    h: 1000,
    build: ({ doc, buf, mat, box }) => [
      box(doc, buf, mat('wood', WOOD[c], 0.6), [0, 0.15, 0], [w, 0.3, d]),
      box(doc, buf, mat('mattress', [0.92, 0.92, 0.9], 0.9), [0, 0.4, 0.02], [w - 0.06, 0.22, d - 0.1]),
      box(doc, buf, mat('wood', WOOD[c], 0.6), [0, 0.5, -d / 2 + 0.04], [w, 1.0, 0.08]),
      box(doc, buf, mat('throw', FABRIC[c], 0.95), [0, 0.52, d / 4], [w - 0.08, 0.04, d / 2 - 0.2]),
      box(doc, buf, mat('pillow', [0.96, 0.96, 0.94], 0.9), [-w / 4, 0.57, -d / 2 + 0.3], [w / 2 - 0.15, 0.12, 0.38]),
      box(doc, buf, mat('pillow', [0.96, 0.96, 0.94], 0.9), [w / 4, 0.57, -d / 2 + 0.3], [w / 2 - 0.15, 0.12, 0.38])
    ]
  }),
  WARDROBE: (c) => ({
    w: 1800,
    d: 600,
    h: 2100,
    build: ({ doc, buf, mat, box }) => {
      const out = [box(doc, buf, mat('body', BODY[c], 0.5), [0, 1.05, 0], [1.8, 2.1, 0.6])]
      for (let i = 1; i < 3; i++)
        out.push(
          box(doc, buf, mat('seam', [0.08, 0.08, 0.08], 0.8), [-0.9 + i * 0.6, 1.05, 0.301], [0.012, 2.0, 0.004])
        )
      for (const x of [-0.32, -0.28, 0.28, 0.32])
        out.push(box(doc, buf, mat('handle', [0.7, 0.7, 0.7], 0.3), [x, 1.0, 0.31], [0.015, 0.2, 0.02]))
      return out
    }
  }),
  NIGHTSTAND: (c) => ({
    w: 450,
    d: 400,
    h: 500,
    build: ({ doc, buf, mat, box }) => [
      box(doc, buf, mat('body', BODY[c], 0.5), [0, 0.25, 0], [0.45, 0.5, 0.4]),
      box(doc, buf, mat('seam', [0.08, 0.08, 0.08], 0.8), [0, 0.3, 0.201], [0.4, 0.01, 0.004]),
      box(doc, buf, mat('handle', [0.7, 0.7, 0.7], 0.3), [0, 0.38, 0.21], [0.12, 0.015, 0.02])
    ]
  }),
  KITCHEN_RUN: (c) => ({
    w: 3000,
    d: 620,
    h: 2200,
    build: ({ doc, buf, mat, box }) => {
      const out = [
        box(doc, buf, mat('body', BODY[c], 0.5), [0, 0.43, 0], [3.0, 0.86, 0.6]),
        box(doc, buf, mat('worktop', [0.82, 0.82, 0.8], 0.4), [0, 0.88, 0.01], [3.0, 0.04, 0.62]),
        box(doc, buf, mat('body', BODY[c], 0.5), [0, 1.75, -0.125], [3.0, 0.7, 0.35])
      ]
      for (let i = 1; i < 5; i++) {
        out.push(box(doc, buf, mat('seam', [0.08, 0.08, 0.08], 0.8), [-1.5 + i * 0.6, 0.43, 0.301], [0.01, 0.8, 0.004]))
        out.push(
          box(doc, buf, mat('seam', [0.08, 0.08, 0.08], 0.8), [-1.5 + i * 0.6, 1.75, 0.051], [0.01, 0.64, 0.004])
        )
      }
      return out
    }
  }),
  VANITY: (c) => ({
    w: 800,
    d: 450,
    h: 850,
    build: ({ doc, buf, mat, box }) => [
      box(doc, buf, mat('body', BODY[c], 0.5), [0, 0.4, 0], [0.8, 0.8, 0.45]),
      box(doc, buf, mat('top', [0.95, 0.95, 0.95], 0.2), [0, 0.82, 0], [0.8, 0.04, 0.45]),
      box(doc, buf, mat('basin', [0.97, 0.97, 0.97], 0.15), [0, 0.855, 0.02], [0.45, 0.03, 0.3])
    ]
  }),
  RUG: (c) => ({
    w: 2400,
    d: 1600,
    h: 15,
    build: ({ doc, buf, mat, box }) => [box(doc, buf, mat('rug', FABRIC[c], 1), [0, 0.0075, 0], [2.4, 0.015, 1.6])]
  })
}
const BED_SIZES = { MASTER_BED: [1.6, 2.05], BED: [1.1, 2.0] }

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

async function generated(name, spec, rug) {
  let size
  for (const { px, dir } of TIERS) {
    const doc = build(spec.build)
    if (rug) {
      const tex = doc
        .createTexture('linen')
        .setImage(
          await sharp(resolve(OUT, 'textures/rough_linen_diff.webp')).greyscale().webp({ quality: 80 }).toBuffer()
        )
        .setMimeType('image/webp')
      doc.getRoot().listMaterials()[0].setBaseColorTexture(tex)
    }
    size = fit(doc)
    await write(doc, resolve(OUT, dir, 'models', `${name}.glb`), px)
  }
  return { glb: `models/${name}.glb`, ...size }
}

const item = (key, room, extra = {}) => ({ ...made[key], scale: 1000, room, ...extra })

async function main() {
  await rm(OUT, { recursive: true, force: true })
  await mkdir(OUT, { recursive: true })
  await textures()
  await polyModels()
  await diningSet()
  for (const c of ['warm', 'light']) {
    made[`MASTER_BED_${c}`] = await generated(`bed-master-${c}`, GENERATED.BED(c, ...BED_SIZES.MASTER_BED))
    made[`BED_${c}`] = await generated(`bed-single-${c}`, GENERATED.BED(c, ...BED_SIZES.BED))
    for (const k of ['WARDROBE', 'NIGHTSTAND', 'KITCHEN_RUN', 'VANITY', 'RUG']) {
      made[`${k}_${c}`] = await generated(`${k.toLowerCase().replace('_', '-')}-${c}`, GENERATED[k](c), k === 'RUG')
    }
  }
  const common = (c) => ({
    SOFA: item('sofa_02', 'LIVING'),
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

The beds, wardrobes, night stands, kitchen run, vanity and rug are simple boxes generated by the script
(no third-party content; the rug uses the rough_linen texture above). The dining set is the dining_table and
dining_chair_02 models composed by the script.

Poly Haven has no modern bed, wardrobe, kitchen run or bathroom vanity, so those are generated stand-ins.
`
  )
  console.log('done')
}
await main()
