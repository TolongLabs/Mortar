/* global document */
import { chromium } from 'playwright'
import { readFileSync, mkdirSync } from 'node:fs'
const browser = await chromium.launch({})
const page = await browser.newPage({ viewport: { width: 1600, height: 130 } })
const font = readFileSync('input/Inter.woff2').toString('base64')
await page.setContent(
  `<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font});font-weight:100 900}body{margin:0}div{display:inline-block;font:455 30px/1.24 Inter;letter-spacing:-.018em;color:white;white-space:nowrap;text-align:center;padding:9px 26px 10px;background:rgba(14,15,20,.74);border:1px solid rgba(255,255,255,.19);border-radius:16px}b{font-weight:770}</style><div></div>`
)
mkdirSync('sub', { recursive: true })
const events = JSON.parse(readFileSync('captions.json'))
for (const [i, [, , text]] of events.entries()) {
  const content = text.replace(
    /\b(Nurul(?: Aina)?|Gin|Robert|Mei Ling|Arvind|sales admin|sales team|manager|buyer|Mortar AI|Legal|Claude|Jev)\b/gi,
    '<b>$1</b>'
  )
  await page.evaluate(async (s) => {
    document.querySelector('div').innerHTML = s
    await document.fonts.ready
  }, content)
  const box = await page.locator('div').boundingBox()
  if (box.width > 1450 || box.height > 65 || text.includes('\n')) throw Error(i + ' ' + JSON.stringify(box))
  await page.screenshot({
    clip: { x: 0, y: 0, width: Math.ceil(box.width), height: Math.ceil(box.height) },
    path: 'sub/' + i + '.png',
    omitBackground: true
  })
}
await browser.close()
