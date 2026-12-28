/* global document, window, Image, imgs, draw */
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
const browser = await chromium.launch({})
try {
  for (const shot of Object.keys(JSON.parse(readFileSync('shots.json')))) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
    const font = readFileSync('input/Inter.woff2').toString('base64')
    await page.setContent(
      '<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,' +
        font +
        ');font-weight:100 900}</style><canvas width="1920" height="1080"></canvas>'
    )
    await page.evaluate(async () => {
      window.imgs = {}
      await document.fonts.load('500 34px Inter')
    })
    const cfg = JSON.parse(readFileSync('shots.json'))[shot]
    for (const [id, path] of Object.entries(cfg.images)) {
      const filename = path
      await page.evaluate(
        async ([id, data]) => {
          const img = new Image()
          img.src = 'data:image/png;base64,' + data
          await img.decode()
          imgs[id] = img
        },
        [id, readFileSync(filename).toString('base64')]
      )
    }
    const code = readFileSync('canvas.js', 'utf8')
    const version = createHash('sha256')
      .update(code + JSON.stringify(cfg))
      .digest('hex')
      .slice(0, 7)
    await page.addScriptTag({ content: code })
    // A still foreground can hide a camera move. Check the whole canvas before reusing a frame.
    await page.evaluate(
      ([shot, holds]) => {
        const canvas = document.querySelector('canvas')
        function sample(t) {
          draw(shot, t)
          return canvas.toDataURL()
        }
        for (const [start, end] of holds) {
          const reference = sample(start)
          for (const fraction of [0.25, 0.5, 0.75, 1]) {
            const t = start + (end - start - 1 / 60) * fraction
            if (sample(t) !== reference) throw Error(`Motion inside ${shot} hold at ${t}s`)
          }
        }
      },
      [shot, cfg.holds]
    )
    mkdirSync(shot, { recursive: true })
    const idx = []
    for (let i = 0; i < Math.round(cfg.seconds * 60); i++) {
      const f = cfg.holds.find(([a, b]) => i >= a * 60 && i < b * 60)?.[0] ?? i / 60
      const file = version + '-' + Math.round(f * 60) + '.png'
      if (!idx.includes(file)) {
        const data = await page.evaluate(
          ([shot, t]) => {
            draw(shot, t)
            return document.querySelector('canvas').toDataURL().split(',')[1]
          },
          [shot, f]
        )
        writeFileSync(shot + '/' + file, Buffer.from(data, 'base64'))
      }
      idx.push(file)
      if (i % 300 == 0) console.log(shot, i)
    }
    writeFileSync(shot + '/index.json', JSON.stringify(idx))
    await page.close()
    console.log('ready', shot, idx.length, new Set(idx).size)
  }
} finally {
  await browser.close()
}
