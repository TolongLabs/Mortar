#!/usr/bin/env node
/* global document, DOMPoint */
// Renders one diagram in docs/assets/diagrams/src/ to the light and dark SVG pair beside it.
//
//   node scripts/diagrams/render.mjs <name>      e.g. tech-stack
//
// Needs, outside the repository:
//   ARCHIFY      path to Archify's bin/archify.mjs
//   TOOLS_DIR    a folder holding playwright-core and the Geist fonts (default ~/.cache/mortar-diagrams):
//                bun add --cwd ~/.cache/mortar-diagrams playwright-core@1.65.0 @fontsource-variable/geist @fontsource-variable/geist-mono
//   CHROME_PATH  a Chromium binary, if playwright-core cannot find its own

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')
const dir = path.join(root, 'docs/assets/diagrams')
const name = process.argv[2]
const source = fs.readdirSync(path.join(dir, 'src')).find((f) => f.startsWith(`${name}.`))
if (!name || !source) {
  console.error('usage: node scripts/diagrams/render.mjs <name>  (a file in docs/assets/diagrams/src/)')
  process.exit(1)
}
const type = source.split('.')[1]
const archify = process.env.ARCHIFY
if (!archify) {
  console.error('Set ARCHIFY to the path of bin/archify.mjs')
  process.exit(1)
}
const toolsDir = process.env.TOOLS_DIR ?? path.join(os.homedir(), '.cache/mortar-diagrams')
const { chromium } = createRequire(path.join(toolsDir, 'package.json'))('playwright-core')

// Archify wants the candidate and its output inside the working directory.
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mortar-diagram-'))
const candidate = JSON.parse(fs.readFileSync(path.join(dir, 'src', source), 'utf8'))
candidate.meta.output = `${name}.html`
fs.writeFileSync(path.join(work, 'candidate.json'), JSON.stringify(candidate, null, 2))
execFileSync('node', [archify, 'finalize', type, 'candidate.json', `${name}.html`, '--quality', 'showcase', '--json'], {
  cwd: work,
  stdio: 'inherit'
})

// Tokens from docs/DESIGN.md. Ink and paper carry the ground, the text and the server.
// Colour comes only from the status tones: info for the browser, warning for third
// parties, danger for access gates, positive for a person's confirmation.
const TOKENS = {
  light: {
    '--bg': '#FFFFFF',
    '--grid': '#F5F5F5',
    '--canvas-dot': '#D8D8D8',
    '--text': '#0A0A0A',
    '--text-muted': '#525252',
    '--text-dim': '#6B6B6B',
    '--text-faint': '#6B6B6B',
    '--panel': '#FFFFFF',
    '--panel-border': '#D8D8D8',
    '--lane-fill': 'rgba(250, 250, 250, 0.7)',
    '--lane-stroke': '#C9C9C9',
    '--arrow': '#6B6B6B',
    '--arrow-emphasis': '#0A0A0A',
    '--arrow-dashed': '#6B6B6B',
    '--arrow-security': '#A53D4C',
    '--edge-label': '#525252',
    '--mask': '#FFFFFF',
    '--frontend-fill': '#EEF2F8',
    '--frontend-stroke': '#3B6395',
    '--backend-fill': '#F5F5F5',
    '--backend-stroke': '#0A0A0A',
    '--database-fill': '#F5F5F5',
    '--database-stroke': '#525252',
    '--cloud-fill': '#F8F4E9',
    '--cloud-stroke': '#A9852F',
    '--security-fill': '#FAEEF0',
    '--security-stroke': '#A53D4C',
    '--messagebus-fill': '#EEF4F0',
    '--messagebus-stroke': '#3E7D5A',
    '--external-fill': '#FFFFFF',
    '--external-stroke': '#6B6B6B'
  },
  dark: {
    '--bg': '#0A0A0A',
    '--grid': '#141414',
    '--canvas-dot': '#262626',
    '--text': '#FAFAFA',
    '--text-muted': '#D4D4D4',
    '--text-dim': '#A1A1A1',
    '--text-faint': '#A1A1A1',
    '--panel': '#141414',
    '--panel-border': '#262626',
    '--lane-fill': 'rgba(20, 20, 20, 0.7)',
    '--lane-stroke': '#3A3A3A',
    '--arrow': '#A1A1A1',
    '--arrow-emphasis': '#FAFAFA',
    '--arrow-dashed': '#A1A1A1',
    '--arrow-security': '#C76A76',
    '--edge-label': '#D4D4D4',
    '--mask': '#0A0A0A',
    '--frontend-fill': '#141E2B',
    '--frontend-stroke': '#6E9BD1',
    '--backend-fill': '#1C1C1C',
    '--backend-stroke': '#FAFAFA',
    '--database-fill': '#1C1C1C',
    '--database-stroke': '#D4D4D4',
    '--cloud-fill': '#2A2113',
    '--cloud-stroke': '#C9A34A',
    '--security-fill': '#2B141A',
    '--security-stroke': '#C76A76',
    '--messagebus-fill': '#12251B',
    '--messagebus-stroke': '#5FA57E',
    '--external-fill': '#141414',
    '--external-stroke': '#A1A1A1'
  }
}

// Geist sets narrower than the monospace face Archify measures with, so text
// grows about 15% and keeps the same footprint inside each box.
const SIZES = { 7.5: '8.5', 8: '9', 9: '10', 10: '11.5', 11: '12.5', 12: '13.5' }

const fromTools = createRequire(path.join(toolsDir, 'package.json'))
const font = (pkg, file) =>
  fs.readFileSync(fromTools.resolve(`@fontsource-variable/${pkg}/files/${file}`)).toString('base64')
const GEIST = font('geist', 'geist-latin-wght-normal.woff2')
const MONO = font('geist-mono', 'geist-mono-latin-wght-normal.woff2')

function brand(svg, theme) {
  const tokens = TOKENS[theme]
  const css =
    `@font-face{font-family:'Geist';font-weight:100 900;src:url(data:font/woff2;base64,${GEIST}) format('woff2');}` +
    `@font-face{font-family:'Geist Mono';font-weight:100 900;src:url(data:font/woff2;base64,${MONO}) format('woff2');}` +
    "svg,svg text{font-family:'Geist',ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif !important;}" +
    "svg .t-mono,svg .t-code{font-family:'Geist Mono',ui-monospace,monospace !important;}" +
    'svg .c-region{fill:var(--lane-fill) !important;stroke:var(--lane-stroke) !important;}' +
    'svg .t-cloud{fill:var(--text-muted) !important;}' +
    `svg[data-theme][data-theme]{${Object.entries(tokens)
      .map(([k, v]) => `${k}:${v}`)
      .join(';')}}`
  return svg
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@font-face\s*\{[^}]*'JetBrains Mono'[^}]*\}/g, '')
    .replace(/svg \{ font-family:[^}]*\}/, '')
    .replace(/fill="#f4f5f7"|fill="#020617"/, `fill="${tokens['--bg']}"`)
    .replace('</style>', `${css}</style>`)
    .replace(/ style="width: [^"]*"/, '')
    .replaceAll(' role="button"', '')
    .replaceAll(' tabindex="0"', '')
    .replace(/font-size="([\d.]+)"/g, (_m, size) => `font-size="${SIZES[size] ?? size}"`)
}

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const page = await browser.newPage({
  acceptDownloads: true,
  viewport: { width: 1600, height: 1000 }
})
await page.goto(`file://${path.join(work, `${name}.html`)}`)
await page.waitForTimeout(800)
for (const theme of ['light', 'dark']) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate((f) => document.querySelector(`button[data-format="${f}"]`).click(), `svg-${theme}`)
  ])
  const raw = fs.readFileSync(await download.path(), 'utf8')
  let svg = brand(raw, theme)

  // Crop the canvas to what is drawn, plus a margin.
  const trim = await browser.newPage()
  await trim.setContent(`<body>${svg.replace(/^<\?xml[^>]*>/, '')}</body>`)
  const box = await trim.evaluate(() => {
    const el = document.querySelector('svg')
    const bg = el.querySelector(':scope > rect')
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const node of el.querySelectorAll('rect,path,line,polyline,polygon,text,circle,ellipse')) {
      if (node.closest('defs,marker,pattern') || node === bg || node.getAttribute('width') === '100%') continue
      const b = node.getBBox()
      if (!b.width && !b.height) continue
      const m = el.getScreenCTM().inverse().multiply(node.getScreenCTM())
      for (const [x, y] of [
        [b.x, b.y],
        [b.x + b.width, b.y + b.height]
      ]) {
        const p = new DOMPoint(x, y).matrixTransform(m)
        x0 = Math.min(x0, p.x)
        y0 = Math.min(y0, p.y)
        x1 = Math.max(x1, p.x)
        y1 = Math.max(y1, p.y)
      }
    }
    return { x0, y0, x1, y1 }
  })
  await trim.close()
  const pad = 24
  const x = Math.floor(box.x0 - pad)
  const y = Math.floor(box.y0 - pad)
  const w = Math.ceil(box.x1 - box.x0 + 2 * pad)
  const h = Math.ceil(box.y1 - box.y0 + 2 * pad)
  svg = svg
    .replace(/<svg([^>]*?) viewBox="[^"]*"/, `<svg$1 viewBox="${x} ${y} ${w} ${h}"`)
    .replace(/(<svg[^>]*?) width="[^"]*" height="[^"]*"/, `$1 width="${w}" height="${h}"`)
    .replace(
      /<rect x="0" y="0" width="\d+" height="\d+" fill=/,
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill=`
    )
    .replace(
      /<rect width="100%" height="100%" fill="url\(#grid\)"\/>/,
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#grid)"/>`
    )
  fs.writeFileSync(path.join(dir, `${name}-${theme}.svg`), svg)
  process.stdout.write(`wrote docs/assets/diagrams/${name}-${theme}.svg\n`)
}
await browser.close()
fs.rmSync(work, { recursive: true, force: true })
