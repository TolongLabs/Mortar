/**
 * #216: the generated interior assets (manifest.json, CREDITS.md, models) say what the issue promises.
 * Baselines below are origin/main at 2b4c836. Reads files only; no browser, no network.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { NodeIO, getBounds } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { describe, expect, test } from 'vitest'

const DIR = resolve(__dirname, '../../../../../public/interior')
const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')) as {
  phonePrefix: string
  packs: Record<
    string,
    {
      items: Record<
        string,
        { glb: string; w: number; d: number; h: number; scale: number; room: string; lift?: number }
      >
    }
  >
  finishes: Record<string, Record<string, string | number>>
}
const credits = readFileSync(join(DIR, 'CREDITS.md'), 'utf8')

const BASE_SLOTS: Record<string, string[]> = {
  bare: [],
  'modern-warm': [
    'BED',
    'COFFEE_TABLE',
    'DINING_SET',
    'KITCHEN_RUN',
    'LAMP',
    'MASTER_BED',
    'MASTER_NIGHTSTAND',
    'MASTER_WARDROBE',
    'NIGHTSTAND',
    'PLANT',
    'RUG',
    'SOFA',
    'TV_UNIT',
    'VANITY',
    'WARDROBE'
  ],
  'scandi-light': [
    'ARMCHAIR',
    'BED',
    'COFFEE_TABLE',
    'DINING_SET',
    'KITCHEN_RUN',
    'LAMP',
    'MASTER_BED',
    'MASTER_NIGHTSTAND',
    'MASTER_WARDROBE',
    'NIGHTSTAND',
    'PLANT',
    'RUG',
    'SOFA',
    'VANITY',
    'WARDROBE'
  ]
}
// Script-made pieces at origin/main: [first 16 hex of sha256 of the desktop file, vertices, primitives]
const BASE_PIECES: Record<string, [string, number, number]> = {
  'bed-master-warm': ['bc160bad92564ac3', 144, 6],
  'bed-master-light': ['cbdcf6e29cedb3bd', 144, 6],
  'bed-single-warm': ['1117e416eaf5889e', 144, 6],
  'bed-single-light': ['b8e92fcd3499a199', 144, 6],
  'wardrobe-warm': ['9939fbc3264b96c9', 168, 7],
  'wardrobe-light': ['a78293af84df0183', 168, 7],
  'nightstand-warm': ['714305e6af567f50', 72, 3],
  'nightstand-light': ['97937dfddcfe5a9f', 72, 3],
  'kitchen-run-warm': ['ff1cf9e4f9b3a7b9', 264, 11],
  'kitchen-run-light': ['eb3e11e6d5e389c9', 264, 11],
  'vanity-warm': ['0b7c31d74986ab1b', 72, 3],
  'vanity-light': ['94912cc6ad0f4063', 72, 3],
  'rug-warm': ['d3a8778a548446b9', 24, 1],
  'rug-light': ['42551dd30d57338f', 24, 1]
}
const BASE_BYTES = { desktop: 3_733_392, phone: 1_880_124 }
const MB = 1_048_576

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const tiers = [
  { name: 'desktop', prefix: '' },
  { name: 'phone', prefix: manifest.phonePrefix }
]
const items = Object.entries(manifest.packs).flatMap(([pack, p]) =>
  Object.entries(p.items).map(([slot, it]) => ({ pack, slot, ...it }))
)

describe('manifest', () => {
  test('keeps every slot the packs had, and the bare pack stays empty', () => {
    for (const [pack, slots] of Object.entries(BASE_SLOTS))
      expect(Object.keys(manifest.packs[pack]?.items ?? { missing: 1 }).sort(), pack).toEqual(
        expect.arrayContaining(slots)
      )
    expect(manifest.packs.bare!.items).toEqual({})
  })

  test('the ornate sofa_02 is gone from the manifest, the credits and both model folders', () => {
    expect(JSON.stringify(manifest)).not.toMatch(/sofa_02/i)
    expect(credits).not.toMatch(/sofa[ _]02/i)
    for (const t of tiers)
      expect(existsSync(join(DIR, t.prefix, 'models', 'sofa_02.glb')), `${t.name} sofa_02.glb`).toBe(false)
  })

  test('both packs have a plain modern sofa for the living room, from their own file', () => {
    expect(manifest.packs['modern-warm']!.items.SOFA).toMatchObject({ glb: 'models/sofa-warm.glb', room: 'LIVING' })
    expect(manifest.packs['scandi-light']!.items.SOFA).toMatchObject({ glb: 'models/sofa-light.glb', room: 'LIVING' })
    for (const t of tiers)
      for (const f of ['sofa-warm', 'sofa-light'])
        expect(existsSync(join(DIR, t.prefix, 'models', `${f}.glb`)), `${t.name} ${f}`).toBe(true)
  })

  test('every model a pack names exists in both tiers, and every finish texture exists', () => {
    for (const it of items)
      for (const t of tiers) expect(existsSync(join(DIR, t.prefix, it.glb)), `${t.name} ${it.glb}`).toBe(true)
    for (const [id, f] of Object.entries(manifest.finishes))
      for (const [k, v] of Object.entries(f))
        if (typeof v === 'string' && v.startsWith('textures/'))
          expect(existsSync(join(DIR, v)), `${id}.${k}`).toBe(true)
  })
})

describe('the models fit their slot boxes (furniture sits inside its room and faces the right way)', () => {
  for (const t of tiers)
    test(`${t.name}: bounds equal w, d, h, centred on the slot, standing on the floor`, async () => {
      await MeshoptDecoder.ready
      const seen = new Set<string>()
      for (const it of items) {
        const key = `${it.glb}|${it.w}|${it.d}|${it.h}|${it.lift ?? 0}`
        if (seen.has(key)) continue
        seen.add(key)
        const b = getBounds((await io.read(join(DIR, t.prefix, it.glb))).getRoot().listScenes()[0]!)
        const size = [0, 1, 2].map((i) => (b.max[i]! - b.min[i]!) * it.scale)
        const near = (got: number, want: number, what: string) =>
          expect(
            Math.abs(got - want),
            `${it.pack} ${it.slot} ${what}: ${Math.round(got)} vs ${want}`
          ).toBeLessThanOrEqual(Math.max(20, want * 0.03))
        near(size[0]!, it.w, 'width')
        near(size[2]!, it.d, 'depth')
        near(size[1]!, it.h, 'height')
        expect(Math.abs(((b.max[0]! + b.min[0]!) * it.scale) / 2), `${it.slot} x centre`).toBeLessThanOrEqual(
          Math.max(20, it.w * 0.03)
        )
        expect(Math.abs(((b.max[2]! + b.min[2]!) * it.scale) / 2), `${it.slot} z centre`).toBeLessThanOrEqual(
          Math.max(20, it.d * 0.03)
        )
        expect(Math.abs(b.min[1]! * it.scale), `${it.slot} base height`).toBeLessThanOrEqual(20)
      }
    }, 60_000)
})

describe('the made pieces are new work, not the old boxes', () => {
  test('each differs from origin/main, has no fewer parts, and warm differs from light', async () => {
    await MeshoptDecoder.ready
    const got: Record<string, string> = {}
    for (const [name, [sha, verts, prims]] of Object.entries(BASE_PIECES)) {
      const f = join(DIR, 'models', `${name}.glb`)
      const bytes = readFileSync(f)
      got[name] = createHash('sha256').update(bytes).digest('hex')
      expect(got[name]!.slice(0, 16), `${name} unchanged since origin/main`).not.toBe(sha)
      const root = (await io.read(f)).getRoot()
      let v = 0,
        p = 0
      for (const m of root.listMeshes())
        for (const pr of m.listPrimitives()) {
          p++
          v += pr.getAttribute('POSITION')?.getCount() ?? 0
        }
      if (!name.startsWith('rug')) {
        expect(p, `${name} parts`).toBeGreaterThanOrEqual(prims)
        expect(v, `${name} vertices`).toBeGreaterThanOrEqual(verts)
      }
    }
    for (const n of ['bed-master', 'bed-single', 'wardrobe', 'nightstand', 'kitchen-run', 'vanity', 'rug', 'sofa']) {
      const a = readFileSync(join(DIR, 'models', `${n}-warm.glb`))
      const b = readFileSync(join(DIR, 'models', `${n}-light.glb`))
      expect(a.equals(b), `${n}: warm and light are the same file`).toBe(false)
    }
  })
})

describe('CREDITS.md', () => {
  const rows = credits
    .split('\n')
    .filter((l) => /^\|\s*(model|texture)\s*\|/.test(l))
    .map((l) =>
      l
        .split('|')
        .map((c) => c.trim())
        .slice(1, -1)
    )
  test('says it is generated, and every third-party row has author, a Poly Haven URL and CC0 1.0', () => {
    expect(credits).toMatch(/Generated by `scripts\/build-interior-assets\.mjs`/)
    expect(rows.length).toBeGreaterThan(10)
    for (const [kind, name, author, url, licence] of rows) {
      expect(author, `${name} author`).toMatch(/\S/)
      expect(url, `${name} url`).toMatch(/^https:\/\/polyhaven\.com\/a\/[a-z0-9_]+$/)
      expect(licence, `${name} licence`).toBe('CC0 1.0')
      expect(['model', 'texture']).toContain(kind)
    }
  })
  test('every texture file and every Poly Haven model file has a row', () => {
    const slugs = new Set(rows.map((r) => r[3]!.split('/').pop()))
    for (const f of readdirSync(join(DIR, 'textures')))
      expect(slugs.has(f.replace(/_(diff|nor)\.webp$/, '')), `texture ${f}`).toBe(true)
    for (const f of readdirSync(join(DIR, 'models')))
      if (!f.includes('-')) expect(slugs.has(f.replace('.glb', '')), `model ${f}`).toBe(true)
  })
  test('script-made pieces are named as made by the script', () => {
    const prose = credits
      .split('\n')
      .filter((l) => !l.startsWith('|'))
      .join(' ')
      .toLowerCase()
    expect(prose).toContain('made by the script')
    for (const w of ['sofa', 'bed', 'wardrobe', 'night stand', 'kitchen', 'vanit', 'rug']) expect(prose, w).toContain(w)
  })
})

describe('size', () => {
  for (const t of tiers)
    test(`${t.name} model files grow by at most 1 MB over origin/main`, () => {
      const dir = join(DIR, t.prefix, 'models')
      const total = readdirSync(dir)
        .filter((f) => f.endsWith('.glb'))
        .reduce((a, f) => a + statSync(join(dir, f)).size, 0)
      expect(total).toBeLessThanOrEqual(BASE_BYTES[t.name as 'desktop' | 'phone'] + MB)
    })
})
