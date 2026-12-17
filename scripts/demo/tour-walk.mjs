// Keyboard-only new-user walk of the Guided Tour: one story, every step, in a real browser.
// Usage: node scripts/demo/tour-walk.mjs <base-url>
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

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
// Who is signed in does not change the story; the walk checks it starts the same for each.
const PROFILES = ['sales-nurul-aina', 'manager']
const VIEWPORTS = [
  [1440, 900, 'light'],
  [1280, 720, 'dark'],
  [390, 844, 'light']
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

for (const profile of PROFILES) {
  for (const [w, h, theme] of VIEWPORTS) {
    if (profile !== PROFILES[0] && w !== 1440) continue
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 600 })
    const page = await ctx.newPage()
    let errors = []
    let touring = false
    const calls = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
    page.on('request', (r) => touring && new URL(r.url()).pathname.startsWith('/api/') && calls.push(r.url()))
    const run = { profile, viewport: `${w}x${h} ${theme}`, steps: [], problems: [] }
    results.push(run)
    try {
      await page.request.post(`${base}/api/session`, { data: { profileId: profile } })
      await page.goto(`${base}/sign-in`)
      await page.evaluate(
        ([id, mode]) => {
          localStorage.clear()
          localStorage.setItem('mortar.profile', id)
          localStorage.setItem('theme', mode)
        },
        [profile, theme]
      )
      await page.goto(`${base}/bookings`)
      await page.waitForLoadState('networkidle')
      const stored = () =>
        page.evaluate(() => JSON.stringify([{ ...globalThis.localStorage }, { ...globalThis.sessionStorage }]))
      const saved = await stored()
      await page.locator('body').click({ position: { x: 1, y: 1 } })
      if (!(await tabTo(page, 'Take A Guided Tour'))) throw new Error('Take A Guided Tour not reachable by Tab')
      await page.keyboard.press('Enter')
      await page.getByRole('dialog', { name: 'Take A Guided Tour?' }).waitFor()
      if (!(await tabTo(page, 'Start Tour', 20))) throw new Error('Start Tour not reachable by Tab')
      touring = true
      errors = []
      await page.keyboard.press('Enter')
      await page.locator('[data-tour-card]').waitFor()
      const total = Number(
        (await page.getByRole('button', { name: /^The Booking · 1 Of \d+$/ }).innerText()).match(/Of (\d+)/)[1]
      )
      for (let i = 0; i < total; i++) {
        await page.waitForTimeout(1400)
        // A step whose target only appears once the page has worked, such as a sample's result, gets a while longer.
        if ((await page.locator('[data-tour-card]').getAttribute('data-tour-lights'))?.includes('target'))
          await page
            .locator('[data-tour-focus]')
            .waitFor({ timeout: 6000 })
            .catch(() => {})
        const s = await page.evaluate(() => {
          const { document, innerHeight, innerWidth } = globalThis
          const card = document.querySelector('[data-tour-card]')
          const focus = document.querySelector('[data-tour-focus]')
          const press = document.querySelector('[data-tour-press]')
          const tab = [...document.querySelectorAll('button')].find((x) => / · \d+ Of \d+$/.test(x.textContent ?? ''))
          const box = (el) => el?.getBoundingClientRect()
          const cr = box(card)
          const fr = box(focus)
          const pr = box(press)
          const br = box(tab)
          const cross = (a, z) =>
            !!a && !!z && a.left < z.right && a.right > z.left && a.top < z.bottom && a.bottom > z.top
          const inView = (r) =>
            !!r && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth
          return {
            title: card?.querySelector('h2')?.textContent ?? '',
            // A step on the page says what it lights; a step that lights nothing is a missing target.
            lights: card?.getAttribute('data-tour-lights') ?? '',
            words: (card?.querySelector('h2 + p')?.textContent ?? '').split(/\s+/).filter(Boolean).length,
            cardInView: inView(cr),
            lit: !!focus,
            litOnScreen: !fr || (fr.bottom > 0 && fr.top < innerHeight),
            ringed: !!press,
            pressCovered: cross(cr, pr),
            pressOnScreen: !pr || inView(pr),
            tabOverCard: cross(br, cr),
            focusInStory: !!document.activeElement?.closest('[data-tour-layer]')
          }
        })
        // Taken, not cleared before the step: an error logged while the step opened counts against it.
        const logged = errors.splice(0)
        run.steps.push({ n: i + 1, ...s, errors: logged })
        const at = `step ${i + 1} ${s.title}`
        if (!s.title) run.problems.push(`${at}: no card`)
        if (s.lights.includes('target') && !s.lit) run.problems.push(`${at}: it lights nothing on the page`)
        if (s.lights.includes('press') && !s.ringed) run.problems.push(`${at}: the button to press has no ring`)
        if (!s.cardInView) run.problems.push(`${at}: the card is not fully on screen`)
        if (!s.litOnScreen) run.problems.push(`${at}: what it lights is off screen`)
        if (s.pressCovered) run.problems.push(`${at}: the card covers the button it lights`)
        if (!s.pressOnScreen) run.problems.push(`${at}: the button it lights is off screen`)
        if (s.tabOverCard) run.problems.push(`${at}: the bookmark tab covers the card`)
        if (!s.focusInStory) run.problems.push(`${at}: keyboard focus left the story`)
        if (s.words > 45) run.problems.push(`${at}: ${s.words} words`)
        if (logged.length) run.problems.push(`${at}: console ${logged.join(' | ')}`)
        if (i < total - 1) await page.keyboard.press('ArrowRight')
        else {
          // From here the real app opens again and loads its own data, which is meant to reach the server.
          touring = false
          await page.keyboard.press('Enter')
        }
      }
      await page.locator('[data-tour-button]').waitFor()
      await page.waitForTimeout(800)
      const after = await page.evaluate(() => ({
        path: globalThis.location.pathname,
        card: !!globalThis.document.querySelector('[data-tour-card]')
      }))
      if (after.card) run.problems.push('the story is still on screen after Finish')
      if (after.path !== '/bookings') run.problems.push(`after Finish the app is on ${after.path}, not /bookings`)
      if ((await stored()) !== saved) run.problems.push('the tour changed what this browser saved')
      if (calls.length) run.problems.push(`the tour called the server: ${[...new Set(calls)].join(', ')}`)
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
      await page.getByRole('button', { name: /^Start (Tour|Again)$/ }).click()
      await page.waitForTimeout(1500)
      const left = await page.getByRole('dialog').count()
      const next = page.getByRole('alert').getByRole('button', { name: 'Next' })
      const clicked = await next.click({ timeout: 2000 }).then(
        () => true,
        () => false
      )
      await page.waitForTimeout(800)
      const moved = await page.getByRole('button', { name: /^The Booking · 2 Of/ }).count()
      if (left !== 0 || !clicked || !moved)
        run.problems.push(`start over ${opener}: dialogs left=${left}, Next clicked=${clicked}, on step 2=${moved > 0}`)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(500)
    }
    // During a tour the button hides; the bookmark tab and bar must stay clear of where it sits.
    const home = await buttonState(page)
    await page.locator(BUTTON).click()
    await page.getByRole('button', { name: /^Start (Tour|Again)$/ }).click()
    await page.waitForTimeout(1200)
    await page.getByRole('button', { name: /^The Booking · 1 Of/ }).hover()
    await page.waitForTimeout(600)
    const overlap = await page.evaluate((r) => {
      const hit = (el) => {
        const o = el.getBoundingClientRect()
        return o.width > 0 && o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top
      }
      const bar = globalThis.document.querySelector('[aria-label="Tour Chapters"]')
      const tab = [...globalThis.document.querySelectorAll('button')].find((x) =>
        /^The Booking · /.test(x.textContent ?? '')
      )
      return { bar: !!bar && hit(bar), tab: !!tab && hit(tab) }
    }, home.rect)
    if (overlap.bar || overlap.tab)
      run.problems.push(`bookmark bar overlaps the button's place: ${JSON.stringify(overlap)}`)
    for (const name of ['Sales', 'End Tour'])
      if (!(await page.getByRole('button', { name }).count())) run.problems.push(`bar has no ${name}`)
    if (await page.getByRole('button', { name: 'Switch Role' }).count())
      run.problems.push('bar still offers Switch Role')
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
