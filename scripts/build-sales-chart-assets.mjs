// Run with node scripts/build-sales-chart-assets.mjs [--download].
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { format, resolveConfig } from 'prettier'
import sharp from 'sharp'

const frontend = createRequire(new URL('../frontend/package.json', import.meta.url))
const { HDRLoader } = await import(frontend.resolve('three/addons/loaders/HDRLoader.js'))
const { FloatType } = await import(frontend.resolve('three/src/constants.js'))

const root = resolve(import.meta.dirname, '..')
const output = resolve(root, 'frontend/public/sales-chart')
const cache = resolve(root, 'node_modules/.cache/sales-chart-src')
const credits = []

async function download(path) {
  const file = resolve(cache, path.split('/').pop())
  if (!existsSync(file)) {
    const response = await fetch(`https://dl.polyhaven.org/file/ph-assets/${path}`)
    if (!response.ok) throw new Error(`${path}: ${response.status}`)
    await writeFile(file, new Uint8Array(await response.arrayBuffer()))
  }
  return readFile(file)
}

async function save(image, kind, name, author, slug, options) {
  const file = `${name}.webp`
  const data = await image.webp(options).toBuffer()
  if (data.length >= 400000) throw new Error(`${file} exceeds 400 KB`)
  await writeFile(resolve(output, file), data)
  credits.push(`| ${kind} | ${file} | ${author} | https://polyhaven.com/a/${slug} | CC0 1.0 |`)
}

await mkdir(cache, { recursive: true })
await mkdir(output, { recursive: true })
const source = await download('HDRIs/hdr/1k/kiara_1_dawn_1k.hdr')
const { data, width, height } = new HDRLoader()
  .setDataType(FloatType)
  .parse(source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength))
// Store 16 stops in RGB. WorldEnvironment restores linear radiance before PMREM.
const pixels = new Uint8ClampedArray(data.length)
for (let index = 0; index < data.length; index++) {
  pixels[index] = index % 4 === 3 ? 255 : 128 + 16 * Math.log2(data[index])
}
const panorama = sharp(pixels, { raw: { width, height, channels: 4 } })
await save(panorama, 'HDRI', 'kiara_1_dawn', 'Greg Zaal', 'kiara_1_dawn', { quality: 96 })

// Reuse the 1K Poly Haven source maps downloaded by build-interior-assets.mjs.
const cement = (map) => sharp(resolve(root, `frontend/public/interior/textures/scuffed_cement_${map}.webp`)).resize(512)
const paving = (map, image) =>
  save(image, 'texture', `paving_${map}`, 'Dario Barresi, Dimitrios Savva', 'scuffed_cement', { quality: 92 })
await paving('diff', cement('diff').greyscale().linear(1.6, 26))
await paving('nor', cement('nor'))
await paving('rough', cement('diff').greyscale().linear(-2, 420))

// Building finish: White Plaster 02, reusing the interior's CC0 1K sources.
const plasterCache = resolve(root, 'node_modules/.cache/interior-src/textures')
const slug = 'white_plaster_02'
const size = 512

async function fetchOk(url) {
  const response = await fetch(url, { headers: { 'User-Agent': 'Mortar sales chart asset builder' } })
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  return response
}

// Reuse the interior's CC0 1K sources, or rebuild them with the same settings.
async function plasterSource(map, suffix, quality) {
  const local = resolve(root, `frontend/public/interior/textures/${slug}_${suffix}.webp`)
  if (existsSync(local) && !process.argv.includes('--download')) return local
  const file = resolve(plasterCache, `${slug}_${map}.jpg`)
  if (!existsSync(file)) {
    const files = await (await fetchOk(`https://api.polyhaven.com/files/${slug}`)).json()
    const image = await fetchOk(files[map]['1k'].jpg.url)
    await mkdir(plasterCache, { recursive: true })
    await writeFile(file, Buffer.from(await image.arrayBuffer()))
  }
  return sharp(file).resize(1024, 1024).webp({ quality }).toBuffer()
}

const diffuse = await sharp(await plasterSource('Diffuse', 'diff', 78))
  .resize(size, size)
  .greyscale()
  .raw()
  .toBuffer()
const normal = await sharp(await plasterSource('nor_gl', 'nor', 85))
  .resize(size, size)
  .raw()
  .toBuffer()
const albedo = Buffer.alloc(diffuse.length)
const roughness = Buffer.alloc(diffuse.length)

// Bake light occlusion where the GL normals converge. Wrap at tile edges.
for (let index = 0; index < diffuse.length; index++) {
  const column = index % size
  const row = index - column
  const left = normal[3 * (row + ((column + size - 1) % size))]
  const right = normal[3 * (row + ((column + 1) % size))]
  const up = normal[3 * ((index + diffuse.length - size) % diffuse.length) + 1]
  const down = normal[3 * ((index + size) % diffuse.length) + 1]
  const cavity = Math.max(0, left - right + down - up)
  albedo[index] = Math.min(255, 165 + diffuse[index] * 0.55 - Math.min(16, cavity * 0.6))
  roughness[index] = Math.min(255, 255 - diffuse[index] * 0.4 + cavity)
}

for (const [name, pixels, channels] of [
  ['plaster-albedo', albedo, 1],
  ['plaster-normal', normal, 3],
  ['plaster-roughness', roughness, 1]
]) {
  const result = await sharp(pixels, { raw: { width: size, height: size, channels } })
    .webp({ quality: 95 })
    .toFile(resolve(output, `${name}.webp`))
  console.log(`${name}.webp: ${result.size} bytes`)
  credits.push(`| texture | ${name}.webp | Rob Tuytel | https://polyhaven.com/a/${slug} | CC0 1.0 |`)
}

const file = resolve(output, 'CREDITS.md')
const markdown = `# Sales Chart assets: credits and licences

Generated by \`scripts/build-sales-chart-assets.mjs\`. All assets are from Poly Haven, licensed [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) under the [Poly Haven licence](https://polyhaven.com/license). The equirectangular HDRI uses logarithmic RGB in WebP. Paving uses the 512 px resampled Scuffed Cement maps, with roughness derived from inverse luminance. The building finish is White Plaster 02 at 512 px with cavity shading baked into the albedo.

| Kind | Asset | Author | Source | Licence |
| --- | --- | --- | --- | --- |
${credits.join('\n')}
`
await writeFile(file, await format(markdown, { ...(await resolveConfig(file)), filepath: file }))
