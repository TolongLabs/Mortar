// Keyboard-only new-user walk of the Guided Tour for every demo profile.
// Usage: node scripts/demo/tour-walk.mjs <base-url>
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { legalAdminSteps } from '../../frontend/src/tour/steps/legal-admin.ts'
import { loanAdminSteps } from '../../frontend/src/tour/steps/loan-admin.ts'
import { managerSteps } from '../../frontend/src/tour/steps/manager.ts'
import { salesAdminSteps } from '../../frontend/src/tour/steps/sales-admin.ts'

// The step files directly: Node needs file extensions, which the app's own index leaves off.
const STEPS = {
  'sales-admin': salesAdminSteps,
  'loan-admin': loanAdminSteps,
  'legal-admin': legalAdminSteps,
  manager: managerSteps
}

function loadChromium() {
  const dir = process.env.DEMO_DIR || join(tmpdir(), 'mortar-demo')
  try {
    return createRequire(join(dir, 'package.json'))('playwright').chromium
  } catch {
    return createRequire(import.meta.url)('playwright').chromium
  }
}
const chromium = loadChromium()

if (!process.argv[2]) {
  console.error('Usage: node scripts/demo/tour-walk.mjs <base-url>')
  process.exit(2)
}
const base = new URL(process.argv[2]).origin
const PROFILES = {
  'sales-nurul-aina': 'sales-admin',
  'loan-tan-mei-ling': 'loan-admin',
  'legal-admin': 'legal-admin',
  manager: 'manager'
}
const VIEWPORTS = [
  [1440, 900],
  [1280, 720]
]
const results = []
const b = await chromium.launch()

async function tabTo(page, name, max = 80) {
  for (let n = 0; n < max; n++) {
    const label = await page.evaluate(() => {
      const { document } = globalThis
      const el = document.activeElement
      return el?.getAttribute('aria-label') || el?.textContent?.trim() || ''
    })
    if (label === name) return true
    await page.keyboard.press('Tab')
  }
  return false
}

for (const [profile, persona] of Object.entries(PROFILES)) {
  for (const [w, h] of VIEWPORTS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } })
    const page = await ctx.newPage()
    let errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
    const run = { profile, viewport: `${w}x${h}`, steps: [], problems: [] }
    results.push(run)
    try {
      await page.request.post(`${base}/api/session`, { data: { profileId: profile } })
      await page.goto(`${base}/sign-in`)
      await page.evaluate((id) => {
        localStorage.clear()
        localStorage.setItem('mortar.profile', id)
      }, profile)
      await page.goto(`${base}/chase`)
      await page.waitForLoadState('networkidle')
      await page.locator('body').click({ position: { x: 1, y: 1 } })
      if (!(await tabTo(page, 'Take A Guided Tour'))) throw new Error('Take A Guided Tour not reachable by Tab')
      await page.keyboard.press('Enter')
      await page.getByRole('dialog', { name: 'Take A Guided Tour?' }).waitFor()
      if (!(await tabTo(page, 'Start Tour', 20))) throw new Error('Start Tour not reachable by Tab')
      await page.keyboard.press('Enter')
      const expected = STEPS[persona]
      for (const [i, step] of expected.entries()) {
        errors = []
        await page.waitForTimeout(1200)
        const s = await page.evaluate(({ target, caption }) => {
          const { document, innerHeight, innerWidth, location, getComputedStyle } = globalThis
          const t = document.querySelector(target)
          const ring = document.querySelector('[data-tour-focus]')
          const veils = document.querySelectorAll('[data-tour-veil]')
          const masked = [...veils].every((v) => getComputedStyle(v).maskImage.startsWith('url("data:image/svg+xml'))
          const veil = masked ? veils.length : -veils.length
          const outlined = [...document.querySelectorAll('[data-tour-overlay]')].some(
            (el) => getComputedStyle(el).borderTopWidth !== '0px' && el.matches('[aria-hidden="true"]')
          )
          const bookmark = [...document.querySelectorAll('button')].some((b) =>
            /^Tour, Step \d+ Of \d+$/.test(b.textContent?.trim() ?? '')
          )
          const card = document.querySelector('section[data-tour-overlay]')
          const tr = t?.getBoundingClientRect()
          const rr = ring?.getBoundingClientRect()
          const onScreen =
            !!tr &&
            tr.width > 0 &&
            tr.height > 0 &&
            tr.top < innerHeight &&
            tr.bottom > 0 &&
            tr.left < innerWidth &&
            tr.right > 0
          const lit =
            !!tr &&
            !!rr &&
            rr.left <= tr.left + 1 &&
            rr.top <= tr.top + 1 &&
            rr.right >= tr.right - 1 &&
            rr.bottom >= tr.bottom - 1
          const cr = card?.getBoundingClientRect()
          const tab = [...document.querySelectorAll('button')].find((x) =>
            /^Tour, Step/.test(x.textContent?.trim() ?? '')
          )
          const br = tab?.getBoundingClientRect()
          const cross = (a, z) =>
            !!a && !!z && a.left < z.right && a.right > z.left && a.top < z.bottom && a.bottom > z.top
          // The caption may sit over a target only when the target leaves no room above or below it.
          // Same room rule as the placement: 12 px gap, 16 px margin, 44 px kept for the bookmark tab.
          const ch = cr?.height ?? 0
          const cw = cr?.width ?? 0
          const roomy =
            !!tr &&
            (innerHeight - 44 - 16 - (tr.bottom + 12) >= ch ||
              tr.top - 12 - 16 >= ch ||
              Math.max(tr.left, innerWidth - tr.right) - 12 - 16 >= cw)
          const captionOverTarget = roomy && cross(cr, tr)
          const tabOverCaption = cross(br, cr)
          const topHidden = !!tr && tr.height > innerHeight && tr.top < 0
          const text = card?.innerText.replace(/\s+/g, ' ') ?? ''
          return {
            path: location.pathname + location.search,
            veil,
            captionOverTarget,
            tabOverCaption,
            topHidden,
            outlined,
            bookmark,
            found: !!t,
            onScreen,
            lit,
            captionOk: text.includes(caption),
            card: text.slice(0, 120)
          }
        }, step)
        const row = { n: i + 1, label: step.label, ...s, errors: [...errors] }
        run.steps.push(row)
        const optional = step.target === '[data-tour="legal-no-appointment"]' && !s.found
        if (!optional && !(s.found && s.onScreen && s.lit))
          run.problems.push(
            `step ${i + 1} ${step.label}: target found=${s.found} onScreen=${s.onScreen} lit=${s.lit} at ${s.path}`
          )
        if (s.found && (s.veil !== 1 || s.outlined))
          run.problems.push(`step ${i + 1} ${step.label}: veil panels=${s.veil} outlined=${s.outlined}`)
        if (!s.bookmark) run.problems.push(`step ${i + 1} ${step.label}: no bookmark tab`)
        if (s.captionOverTarget) run.problems.push(`step ${i + 1} ${step.label}: caption covers the target`)
        if (s.tabOverCaption) run.problems.push(`step ${i + 1} ${step.label}: bookmark tab covers the caption`)
        if (s.topHidden) run.problems.push(`step ${i + 1} ${step.label}: tall target's top is above the screen`)
        if (!s.captionOk) run.problems.push(`step ${i + 1} ${step.label}: caption mismatch, card reads "${s.card}"`)
        if (errors.length) run.problems.push(`step ${i + 1} ${step.label}: console ${errors.join(' | ')}`)
        await page.keyboard.press('ArrowRight')
      }
    } catch (e) {
      run.problems.push(`aborted: ${e.message.split('\n')[0]}`)
    }
    await ctx.close()
  }
}
// The Take A Guided Tour button stays on top and clickable over every layer the app opens.
const LAYERS = [
  { name: 'nothing open', route: '/chase' },
  { name: 'page scrolled', route: '/chase', scroll: true },
  { name: 'Add menu', route: '/chase', open: '[data-tour="add-menu"]' },
  { name: 'profile menu', route: '/chase', open: '[data-tour="profile-menu"]' },
  { name: 'notifications', route: '/chase', open: '[data-tour="notifications"]' },
  { name: 'Ask Mortar AI', route: '/chase', open: '[data-tour="ask-mortar"]', modal: true },
  { name: 'Find A Booking', route: '/chase', open: '[data-tour="header-search"]', modal: true },
  { name: 'quick view', route: '/chase', open: '[data-tour="today-quick-view"]', modal: true },
  { name: 'toast', route: '/forecast', open: '[data-tour="forecast-copy-summary"]', toast: true }
]
const BUTTON = '[data-tour-button]'

async function buttonState(page) {
  return page.evaluate((sel) => {
    const { document, getComputedStyle } = globalThis
    const button = document.querySelector(sel)
    if (!button) return { found: false }
    const r = button.getBoundingClientRect()
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return {
      found: true,
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      onTop: !!top && button.contains(top),
      covers: top && !button.contains(top) ? `${top.tagName}.${String(top.className).slice(0, 60)}` : '',
      clickable: getComputedStyle(button).pointerEvents !== 'none'
    }
  }, BUTTON)
}

for (const [w, h] of [
  [1024, 600],
  [1280, 720],
  [1440, 900],
  [1920, 1080]
]) {
  const ctx = await b.newContext({
    viewport: { width: w, height: h },
    permissions: ['clipboard-read', 'clipboard-write']
  })
  const page = await ctx.newPage()
  const run = { profile: 'tour button (manager)', viewport: `${w}x${h}`, steps: [], problems: [] }
  results.push(run)
  try {
    await page.request.post(`${base}/api/session`, { data: { profileId: 'manager' } })
    await page.goto(`${base}/sign-in`)
    await page.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('mortar.profile', 'manager')
    })
    for (const layer of LAYERS) {
      await page.goto(`${base}${layer.route}`)
      await page.waitForTimeout(1500)
      if (layer.scroll)
        await page.evaluate(() => {
          const main = globalThis.document.querySelector('[data-content-shell]')
          main?.scrollTo(0, main.scrollHeight)
        })
      if (layer.open) {
        const opener = page.locator(layer.open).first()
        if (!(await opener.count())) {
          run.problems.push(`${layer.name}: nothing to open at ${layer.open}`)
          continue
        }
        await opener.click()
        await page.waitForTimeout(700)
      }
      const s = await buttonState(page)
      run.steps.push({ layer: layer.name, ...s })
      if (!s.found) run.problems.push(`${layer.name}: no tour button`)
      else if (!s.onTop || !s.clickable)
        run.problems.push(`${layer.name}: button onTop=${s.onTop} clickable=${s.clickable} covered by ${s.covers}`)
      if (layer.modal && s.found) {
        // A real click at the button's centre: the modal closes and the tour dialog opens, with focus inside it.
        const r = s.rect
        await page.mouse.click((r.left + r.right) / 2, (r.top + r.bottom) / 2)
        const tour = page.getByRole('dialog', { name: 'Take A Guided Tour?' })
        const opened = await tour.waitFor({ timeout: 2000 }).then(
          () => true,
          () => false
        )
        const dialogs = await page.getByRole('dialog').count()
        const focusInside = opened && (await tour.evaluate((d) => d.contains(globalThis.document.activeElement)))
        if (!opened || dialogs !== 1 || !focusInside)
          run.problems.push(
            `${layer.name}: click opened tour=${opened}, dialogs open=${dialogs}, focus in tour=${focusInside}`
          )
        if (opened) await page.keyboard.press('Escape')
      } else if (layer.open && !layer.toast) await page.keyboard.press('Escape')
    }
    // Starting the tour with a modal open: the modal goes, step 1 shows, and Next works.
    for (const opener of ['[data-tour="today-quick-view"]', '[data-tour="ask-mortar"]']) {
      await page.goto(`${base}/chase`)
      await page.waitForTimeout(1500)
      await page.locator(opener).first().click()
      await page.waitForTimeout(700)
      await page.locator(BUTTON).click()
      await page.getByRole('button', { name: 'Start Tour' }).click()
      await page.waitForTimeout(1500)
      const left = await page.getByRole('dialog').count()
      const next = page.getByRole('alert').getByRole('button', { name: 'Next' })
      const clicked = await next.click({ timeout: 2000 }).then(
        () => true,
        () => false
      )
      await page.waitForTimeout(800)
      const moved = await page.getByRole('button', { name: /^Tour, Step 2 Of/ }).count()
      if (left !== 0 || !clicked || !moved)
        run.problems.push(`start over ${opener}: dialogs left=${left}, Next clicked=${clicked}, on step 2=${moved > 0}`)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(500)
    }
    // During a tour the button hides; the bookmark tab and bar must stay clear of where it sits.
    const home = await buttonState(page)
    await page.locator(BUTTON).click()
    await page.getByRole('button', { name: 'Start Tour' }).click()
    await page.waitForTimeout(1200)
    await page.getByRole('button', { name: /^Tour, Step/ }).hover()
    await page.waitForTimeout(600)
    const overlap = await page.evaluate((r) => {
      const hit = (el) => {
        const o = el.getBoundingClientRect()
        return o.width > 0 && o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top
      }
      const bar = globalThis.document.querySelector('[aria-label="Walkthrough Progress"]')
      const tab = [...globalThis.document.querySelectorAll('button')].find((x) =>
        /^Tour, Step/.test(x.textContent ?? '')
      )
      return { bar: !!bar && hit(bar), tab: !!tab && hit(tab) }
    }, home.rect)
    if (overlap.bar || overlap.tab)
      run.problems.push(`bookmark bar overlaps the button's place: ${JSON.stringify(overlap)}`)
    for (const name of ['Restart', 'Skip'])
      if (!(await page.getByRole('button', { name }).count())) run.problems.push(`bar has no ${name}`)
    if (!(await page.getByRole('combobox', { name: 'Switch Role' }).count()))
      run.problems.push('bar has no Switch Role')
    run.steps.push({ layer: 'bookmark bar', ...overlap })
  } catch (e) {
    run.problems.push(`aborted: ${e.message.split('\n')[0]}`)
  }
  await ctx.close()
}

await b.close()
for (const r of results) {
  console.log(
    `${r.problems.length ? 'FAIL' : 'PASS'} ${r.profile} ${r.viewport}: ${r.steps.length} ${r.profile.startsWith('tour button') ? 'checks' : 'steps'}`
  )
  for (const p of r.problems) console.log(`   - ${p}`)
}
process.exitCode = results.some((r) => r.problems.length) ? 1 : 0
