// Keyboard-only new-user walk of the Guided Tour: one story, every step, in a real browser.
// Usage: node scripts/demo/tour-walk.mjs <base-url>
// Set TOUR_SCREENSHOTS=<dir> to save 1440x900 and 390x844 screenshots of every step.
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function loadChromium() {
  const candidates = [
    join(process.env.DEMO_DIR || join(tmpdir(), 'mortar-demo'), 'package.json'),
    '/home/user/.cache/r2-mortar/pw/package.json',
    import.meta.url
  ]
  for (const from of candidates) {
    try {
      const req = createRequire(from)
      try {
        return req('playwright').chromium
      } catch {
        return req('playwright-core').chromium
      }
    } catch {
      // try next candidate
    }
  }
  throw new Error('Could not load playwright or playwright-core')
}
const chromium = loadChromium()
const executablePath =
  process.env.PLAYWRIGHT_EXECUTABLE_PATH ||
  '/home/user/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'

if (!process.argv[2]) {
  console.error('Usage: node scripts/demo/tour-walk.mjs <base-url>')
  process.exit(2)
}
const base = new URL(process.argv[2]).origin
const shotDir = process.env.TOUR_SCREENSHOTS || ''
if (shotDir) mkdirSync(shotDir, { recursive: true })

// Runs light and dark at 1440x900, 1280x720 and 390x844, plus a reduced-motion pass.
const RUNS = [
  { profile: 'sales-nurul-aina', w: 1440, h: 900, theme: 'light', reducedMotion: 'no-preference', shots: true },
  { profile: 'sales-nurul-aina', w: 1440, h: 900, theme: 'dark', reducedMotion: 'no-preference' },
  { profile: 'sales-nurul-aina', w: 1280, h: 720, theme: 'light', reducedMotion: 'no-preference' },
  { profile: 'sales-nurul-aina', w: 1280, h: 720, theme: 'dark', reducedMotion: 'no-preference' },
  { profile: 'sales-nurul-aina', w: 390, h: 844, theme: 'light', reducedMotion: 'no-preference', shots: true },
  { profile: 'sales-nurul-aina', w: 390, h: 844, theme: 'dark', reducedMotion: 'no-preference' },
  { profile: 'manager', w: 1440, h: 900, theme: 'light', reducedMotion: 'reduce' }
]
// What a step's words are about, where that is only part of what it lights.
const SHOWN = {
  'Nobody Had To Tell Him': '[data-tour="legal-no-appointment"] tr[aria-label*="BK-9004"] [data-tour="legal-days"]',
  'A Date For The Signing': '[data-tour="legal-appointment-set"] tr[aria-label*="BK-9004"] [data-tour="legal-date"]',
  'Just Ask': '[data-tour="analysis-bars"]',
  'Does Comparing Homes Really Help?': '[data-tour="what-works-verdict"]',
  'Keep What Works': '[data-tour="what-works-verdict"]'
}
const results = []
const b = await chromium.launch(process.env.USE_SYSTEM_CHROMIUM ? {} : { executablePath })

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

async function walk(cfg) {
  const { profile, w, h, theme, reducedMotion } = cfg
  const label = `${w}x${h} ${theme}${reducedMotion === 'reduce' ? ' reduced-motion' : ''}`
  const ctx = await b.newContext({
    viewport: { width: w, height: h },
    hasTouch: w < 600,
    reducedMotion
  })
  const page = await ctx.newPage()
  let errors = []
  let touring = false
  const calls = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
  page.on('request', (r) => {
    if (touring && new URL(r.url()).pathname.startsWith('/api/')) calls.push(r.url())
  })
  const run = { profile, viewport: label, steps: [], problems: [] }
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
    await page.goto(`${base}/ai`)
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
      await page.waitForTimeout(reducedMotion === 'reduce' ? 500 : 1200)
      if ((await page.locator('[data-tour-card]').getAttribute('data-tour-lights'))?.includes('target'))
        await page
          .locator('[data-tour-focus]')
          .waitFor({ state: 'attached', timeout: 6000 })
          .catch(() => {})
      // Give What Works / Ask answers a moment to settle before measuring and snapping.
      await page.waitForTimeout(300)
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
          !!r && r.width > 0 && r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1
        return {
          title: card?.querySelector('h2')?.textContent ?? '',
          lights: card?.getAttribute('data-tour-lights') ?? '',
          words: (card?.querySelector('h2 + p')?.textContent ?? '').split(/\s+/).filter(Boolean).length,
          cardInView: inView(cr),
          lit: !!focus,
          litOnScreen: !fr || (fr.bottom > 0 && fr.top < innerHeight),
          ringed: !!press,
          pressCovered: cross(cr, pr),
          pressOnScreen: !pr || inView(pr),
          tabOverCard: cross(br, cr),
          focusInStory: !!document.activeElement?.closest('[data-tour-layer]'),
          sidewaysOverflow: document.documentElement.scrollWidth > innerWidth + 1
        }
      })
      if (shotDir && cfg.shots) {
        const file = `step-${String(i + 1).padStart(2, '0')}-${w}x${h}-${theme}.png`
        await page.screenshot({ path: join(shotDir, file) })
      }
      if (s.title === 'Ask, Then Approve') {
        const approve = async () => {
          await page.keyboard.press('Enter')
          await page.locator('[data-proposal]').getByText('Approved').waitFor({ timeout: 5000 })
        }
        await approve()
        // Coming back asks again, and that approval works too.
        await page.keyboard.press('ArrowLeft')
        await page.waitForTimeout(500)
        await page.keyboard.press('ArrowRight')
        await page.locator('[data-tour-press]').waitFor({ state: 'attached', timeout: 6000 })
        await approve()
      }
      if (s.title === 'What Lim Was Looking At') {
        const map = page.locator('[data-tour="forecast-map"]')
        const marker = map.locator('button', { hasText: w < 600 ? 'Aster Heights' : 'Kelisa Walk' })
        if (w < 600) await marker.tap()
        else await marker.hover()
        await page.getByRole('tooltip').first().waitFor({ state: 'attached', timeout: 3000 })
        if (shotDir) await page.screenshot({ path: join(shotDir, `map-${w}x${h}-${theme}.png`) })
        await map.click({ position: { x: 8, y: 8 } })
        if (!(await page.evaluate(() => !!globalThis.document.activeElement?.closest('[data-tour-layer]'))))
          run.problems.push(`step ${i + 1} ${s.title}: a press on the map took focus from the story`)
      }
      const logged = errors.splice(0)
      run.steps.push({ n: i + 1, ...s, errors: logged })
      const at = `step ${i + 1} ${s.title}`
      if (!s.title) run.problems.push(`${at}: no card`)
      if (s.lights.includes('target') && !s.lit) run.problems.push(`${at}: it lights nothing on the page`)
      if (s.lights.includes('press') && !s.ringed) run.problems.push(`${at}: the button to press has no ring`)
      if (!s.cardInView) run.problems.push(`${at}: the card is not fully on screen`)
      if (SHOWN[s.title]) {
        const shown = await page.evaluate((selector) => {
          const { document, getComputedStyle, innerHeight, innerWidth } = globalThis
          const part = document.querySelector(selector)
          const r = part?.getBoundingClientRect()
          const c = document.querySelector('[data-tour-card]').getBoundingClientRect()
          if (!r || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return 'off screen'
          for (let parent = part.parentElement; parent; parent = parent.parentElement) {
            if (!/auto|scroll/.test(getComputedStyle(parent).overflow)) continue
            const p = parent.getBoundingClientRect()
            if (r.top < p.top - 1 || r.bottom > p.bottom + 1 || r.left < p.left - 1 || r.right > p.right + 1)
              return 'scrolled out of sight'
          }
          return r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top ? 'under the card' : ''
        }, SHOWN[s.title])
        if (shown) run.problems.push(`${at}: the part its words are about is ${shown}`)
      }
      if (!s.litOnScreen) run.problems.push(`${at}: what it lights is off screen`)
      if (s.pressCovered) run.problems.push(`${at}: the card covers the button it lights`)
      if (s.pressOnScreen === false) run.problems.push(`${at}: the button it lights is off screen`)
      if (s.tabOverCard) run.problems.push(`${at}: the bookmark tab covers the card`)
      if (!s.focusInStory) run.problems.push(`${at}: keyboard focus left the story`)
      if (s.sidewaysOverflow) run.problems.push(`${at}: sideways overflow`)
      if (s.words > 45) run.problems.push(`${at}: ${s.words} words`)
      if (logged.length) run.problems.push(`${at}: console ${logged.join(' | ')}`)
      if (i < total - 1) await page.keyboard.press('ArrowRight')
      else {
        touring = false
        await page.keyboard.press('Enter')
      }
    }
    await page.locator('[data-tour-button]').waitFor()
    await page.waitForTimeout(600)
    const after = await page.evaluate(() => ({
      path: globalThis.location.pathname,
      card: !!globalThis.document.querySelector('[data-tour-card]')
    }))
    if (after.card) run.problems.push('the story is still on screen after Finish')
    if (after.path !== '/ai') run.problems.push(`after Finish the app is on ${after.path}, not /ai`)
    if ((await stored()) !== saved) run.problems.push('the tour changed what this browser saved')
    if (calls.length) run.problems.push(`the tour called the server: ${[...new Set(calls)].join(', ')}`)
  } catch (e) {
    run.problems.push(`aborted: ${e.message.split('\n')[0]}`)
  }
  await ctx.close()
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

async function checkButton([w, h]) {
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
        const r = s.rect
        await page.mouse.click((r.left + r.right) / 2, (r.top + r.bottom) / 2)
        const tour = page.getByRole('dialog', { name: 'Take A Guided Tour?' })
        const opened = await tour.waitFor({ timeout: 2000 }).then(
          () => true,
          () => false
        )
        // The window below fades out before it goes.
        await page.waitForTimeout(400)
        const dialogs = await page.getByRole('dialog').count()
        const focusInside = opened && (await tour.evaluate((d) => d.contains(globalThis.document.activeElement)))
        if (!opened || dialogs !== 1 || !focusInside)
          run.problems.push(
            `${layer.name}: click opened tour=${opened}, dialogs open=${dialogs}, focus in tour=${focusInside}`
          )
        if (opened) await page.keyboard.press('Escape')
      } else if (layer.open && !layer.toast) await page.keyboard.press('Escape')
    }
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

// A few at a time: more would slow the pages enough to fail a wait.
async function inGroups(items, run) {
  for (let i = 0; i < items.length; i += 4) await Promise.all(items.slice(i, i + 4).map(run))
}
await inGroups(RUNS, walk)
await inGroups(
  [
    [1024, 600],
    [1280, 720],
    [1440, 900],
    [1920, 1080]
  ],
  checkButton
)

await b.close()
for (const r of results) {
  console.log(
    `${r.problems.length ? 'FAIL' : 'PASS'} ${r.profile} ${r.viewport}: ${r.steps.length} ${r.profile.startsWith('tour button') ? 'checks' : 'steps'}`
  )
  for (const p of r.problems) console.log(`   - ${p}`)
}
process.exitCode = results.some((r) => r.problems.length) ? 1 : 0
