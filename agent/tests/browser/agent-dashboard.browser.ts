import { mkdirSync } from 'node:fs'
import { AxeBuilder } from '@axe-core/playwright'
import { chromium, expect, type Page } from 'playwright/test'
import { it } from 'vitest'
import { OWNER_TOKEN, startAgentBookingsStub, startAgentDashboard } from '../support/agent-dashboard.js'

// The dashboard of the two Mortar children, through the gateway's own server and the built site.

const shots = process.env['AGENT_SHOTS']
async function shot(page: Page, name: string) {
  if (!shots) return
  mkdirSync(shots, { recursive: true })
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true })
}

async function signIn(page: Page, origin: string, path = '/chats') {
  await page.goto(origin + path)
  await page.getByLabel('Owner token').fill(OWNER_TOKEN)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

it('walks the agent dashboard, switches scope and forgets a chat', async () => {
  const { origin } = await startAgentDashboard()
  const browser = await chromium.launch()
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(origin + '/overview')
    await page.getByLabel('Owner token').fill(OWNER_TOKEN)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('Needs Attention')).toBeVisible()
    const nav = page.getByRole('navigation', { name: 'Main navigation' }).first()
    await expect(nav.getByRole('link')).toHaveText(['Overview', 'Chats', 'Memory', 'System'])
    await expect(page.locator('body')).not.toContainText('AIRA')
    await shot(page, 'overview')

    await nav.getByRole('link', { name: 'Chats' }).click()
    const group = page.getByRole('region', { name: 'External group' })
    await expect(group).toContainText('BK-9009')
    await expect(group.getByRole('row', { name: /Gin Tan Jia Yi/ })).toContainText('…7890')
    const mute = group.getByRole('switch', { name: '/mute', exact: true })
    await mute.click()
    await expect(mute).toHaveAttribute('aria-checked', 'false')
    await shot(page, 'chats')

    await nav.getByRole('link', { name: 'Memory' }).click()
    await expect(page.getByText('[NAME_1] asks which papers are missing')).toBeVisible()
    await shot(page, 'memory')
    await page.getByRole('group', { name: 'Scope' }).getByText('Internal').click()
    await expect(page.getByText('What needs me today?')).toBeVisible()
    await page.getByRole('button', { name: 'Forget' }).click()
    await shot(page, 'forget')
    await page.getByRole('dialog').getByRole('button', { name: 'Forget' }).click()
    await expect(page.getByText('Nothing remembered.')).toBeVisible()
    await page.getByRole('group', { name: 'Scope' }).getByText('External').click()
    await expect(page.getByText('[NAME_1] asks which papers are missing')).toBeVisible()

    await nav.getByRole('link', { name: 'System' }).click()
    await expect(page.getByText('Ready', { exact: true })).toBeVisible()
    await shot(page, 'health')
    await page.getByRole('link', { name: 'System Settings' }).click()
    await expect(page.getByRole('searchbox')).toBeVisible()
    await shot(page, 'settings')
    await page.goto(origin + '/system/appearance')
    await expect(page.getByRole('heading', { level: 1, name: 'Appearance' })).toBeVisible()

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(origin + '/chats')
    await expect(page.getByRole('region', { name: 'Internal group' })).toBeVisible()
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)
    await page.evaluate("localStorage.setItem('tolongai-theme', 'dark')")
    await page.reload()
    await expect(page.getByRole('region', { name: 'Internal group' })).toBeVisible()
    await shot(page, 'phone-dark')
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})

it('persists changed settings to the child, handles stale revisions and queues quick changes', async () => {
  const stub = await startAgentBookingsStub()
  const { origin } = await startAgentDashboard({ mortarUrl: stub.url })
  const auth = { 'x-tolongai-token': OWNER_TOKEN }
  const browser = await chromium.launch()
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))

    await signIn(page, origin, '/chats')
    const replies = page.getByRole('region', { name: 'Replies' })
    const replyLength = replies.getByRole('group', { name: 'Reply Length' }).first()
    const effort = replies.getByRole('group', { name: 'Effort' }).first()
    await expect(replyLength.getByRole('button', { name: 'Auto' })).toHaveAttribute('aria-pressed', 'true')

    // A changed setting persists after reload and reached the child.
    await replyLength.getByRole('button', { name: 'Short' }).focus()
    await replyLength.getByRole('button', { name: 'Short' }).press('Enter')
    await expect(page.getByText('Saved Reply Length.')).toBeVisible()
    await expect(replyLength.getByRole('button', { name: 'Short' })).toBeFocused()

    const childChats = (await (await fetch(`${origin}/api/external/chats`, { headers: auth })).json()) as {
      chats: { waId: string; settings: Record<string, { value: unknown }> }[]
    }
    expect(childChats.chats.find((chat) => chat.waId === 'external')?.settings['replyLength']?.value).toBe('short')

    await page.reload()
    await expect(
      page
        .getByRole('region', { name: 'Replies' })
        .getByRole('group', { name: 'Reply Length' })
        .first()
        .getByRole('button', { name: 'Short' })
    ).toHaveAttribute('aria-pressed', 'true')

    // Two quick changes both land without reusing the same revision.
    const sentRevisions: string[] = []
    let releaseFirst!: () => void
    const firstHeld = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })
    let putCount = 0
    await page.route('**/api/external/options', async (route) => {
      if (route.request().method() !== 'PUT') return route.continue()
      putCount += 1
      const body = route.request().postDataJSON() as { expectedRevision: string }
      sentRevisions.push(body.expectedRevision)
      if (putCount === 1) await firstHeld
      return route.continue()
    })

    const lengthLong = replies.getByRole('button', { name: 'Long' })
    const effortDeep = effort.getByRole('button', { name: 'Deep' })
    await lengthLong.click()
    await expect(lengthLong).toBeDisabled()
    await effortDeep.click()
    await expect(effortDeep).toBeDisabled()
    releaseFirst()
    await expect(lengthLong).toBeEnabled()
    await expect(effortDeep).toBeEnabled()
    expect(sentRevisions).toHaveLength(2)
    expect(sentRevisions[0]).not.toBe(sentRevisions[1])
    await page.unroute('**/api/external/options')

    await page.reload()
    await expect(replies.getByRole('button', { name: 'Long' })).toHaveAttribute('aria-pressed', 'true')
    await expect(replies.getByRole('button', { name: 'Deep' })).toHaveAttribute('aria-pressed', 'true')

    // A stale revision shows the conflict message and refreshes the current value.
    const current = (await (await fetch(`${origin}/api/external/options`, { headers: auth })).json()) as {
      revision: string
    }
    const outOfBand = await fetch(`${origin}/api/external/options`, {
      method: 'PUT',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ key: 'replyLength', value: 'default', expectedRevision: current.revision })
    })
    expect(outOfBand.status).toBe(200)

    await replies.getByRole('button', { name: 'Short' }).click()
    await expect(replies.getByRole('alert')).toContainText('Changed elsewhere. Check the value and try again.')
    await expect(replies.getByRole('button', { name: 'Default' })).toHaveAttribute('aria-pressed', 'true')

    // Recent Chat hides Recent Messages when switched off.
    await expect(replies.getByRole('spinbutton', { name: 'Recent Messages' })).toBeVisible()
    await replies.getByRole('switch', { name: 'Recent Chat' }).click()
    await expect(replies.getByRole('spinbutton', { name: 'Recent Messages' })).toBeHidden()
    await expect(page.getByText('Saved Recent Chat.')).toBeVisible()

    // Mute switch persists across reload.
    const extGroup = page.getByRole('region', { name: 'External group' })
    const groupMute = extGroup.getByRole('switch', { name: 'Mute', exact: true })
    await expect(groupMute).toHaveAttribute('aria-checked', 'false')
    await groupMute.click()
    await expect(groupMute).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByText('Group muted.')).toBeVisible()
    await page.reload()
    await expect(
      page.getByRole('region', { name: 'External group' }).getByRole('switch', { name: 'Mute', exact: true })
    ).toHaveAttribute('aria-checked', 'true')

    // Locked disclosure is closed by default and has no controls inside its list.
    const lockedSection = page.getByRole('region', { name: 'Locked settings' })
    const details = lockedSection.locator('details')
    await expect(details).not.toHaveAttribute('open')
    await lockedSection.locator('summary').click()
    await expect(lockedSection).toContainText('Fixed in code. No one can change these here.')
    await expect(lockedSection).toContainText('expressions')
    expect(
      await lockedSection
        .locator(
          'dl button, dl input, dl select, dl textarea, dl [role="switch"], dl [role="combobox"], dl [role="listbox"]'
        )
        .count()
    ).toBe(0)

    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})

it('shows bookings, fetches papers once on open and passes axe at desktop and 390 px', async () => {
  const stub = await startAgentBookingsStub()
  const { origin } = await startAgentDashboard({ mortarUrl: stub.url })
  const browser = await chromium.launch()
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))

    const paperRequests: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/bookings?id=')) paperRequests.push(request.url())
    })

    // External scope at 1440 and 390 px.
    await signIn(page, origin, '/chats')
    const externalBookings = page.getByRole('region', { name: 'Bookings This Group Can See' })
    await expect(externalBookings).toContainText('BK-9009')
    await expect(externalBookings).toContainText('Payslip')
    await shot(page, 'chats-external-1440')

    const desktopExtAudit = await new AxeBuilder({ page })
      .include('.agent-chats-page')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(
      desktopExtAudit.violations.map((row) => `${row.id}: ${row.nodes.map((n) => n.target.join(' ')).join(', ')}`)
    ).toEqual([])

    await page.setViewportSize({ width: 390, height: 844 })
    await expect(externalBookings).toContainText('BK-9009')
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)
    await shot(page, 'chats-external-390')
    const phoneExtAudit = await new AxeBuilder({ page })
      .include('.agent-chats-page')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(
      phoneExtAudit.violations.map((row) => `${row.id}: ${row.nodes.map((n) => n.target.join(' ')).join(', ')}`)
    ).toEqual([])

    // Internal scope at 1440 and 390 px.
    await page.setViewportSize({ width: 1440, height: 810 })
    await page.evaluate("localStorage.setItem('mortar-agent-scope', 'internal')")
    await page.reload()

    const internalBookings = page.getByRole('region', { name: 'Bookings This Group Can See' })
    await expect(internalBookings).toContainText('2 of 78')
    await expect(internalBookings).toContainText('BK-9009')
    await expect(internalBookings).toContainText('Loan Applied')
    expect(paperRequests).toHaveLength(0)
    expect(stub.calls.filter((entry) => entry.startsWith('get_case:'))).toHaveLength(0)

    // Opening a booking requests its missing papers only once.
    const rowToggle = internalBookings.getByRole('button', { name: /Show missing papers for BK-9009/ })
    await rowToggle.click()
    await expect(internalBookings).toContainText('Payslip')
    await expect(internalBookings).toContainText('EPF Statement')
    expect(paperRequests).toHaveLength(1)
    expect(stub.calls.filter((entry) => entry === 'get_case:BK-9009')).toHaveLength(1)

    await internalBookings.getByRole('button', { name: /Hide missing papers for BK-9009/ }).click()
    await internalBookings.getByRole('button', { name: /Show missing papers for BK-9009/ }).click()
    await expect(internalBookings).toContainText('Payslip')
    expect(paperRequests).toHaveLength(1)
    expect(stub.calls.filter((entry) => entry === 'get_case:BK-9009')).toHaveLength(1)

    await shot(page, 'chats-internal-1440')

    const desktopIntAudit = await new AxeBuilder({ page })
      .include('.agent-chats-page')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(
      desktopIntAudit.violations.map((row) => `${row.id}: ${row.nodes.map((n) => n.target.join(' ')).join(', ')}`)
    ).toEqual([])

    await page.setViewportSize({ width: 390, height: 844 })
    await expect(internalBookings).toContainText('2 of 78')
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)
    await shot(page, 'chats-internal-390')
    const phoneIntAudit = await new AxeBuilder({ page })
      .include('.agent-chats-page')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(
      phoneIntAudit.violations.map((row) => `${row.id}: ${row.nodes.map((n) => n.target.join(' ')).join(', ')}`)
    ).toEqual([])

    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})

it('switches scope only after a change is saved, and stays when one fails', async () => {
  const { origin } = await startAgentDashboard()
  const browser = await chromium.launch()
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage()
    await signIn(page, origin)
    const scope = page.getByRole('group', { name: 'Scope' }).first()
    const internal = scope.getByRole('button', { name: 'Internal' })
    const replies = page.getByRole('region', { name: 'Replies' })
    const mute = page.getByRole('region', { name: 'External group' }).getByRole('switch', { name: 'Mute', exact: true })
    await expect(replies.getByRole('button', { name: 'Short' })).toHaveAttribute('aria-pressed', 'false')

    // Slow, then refused: the page and its message stay.
    let answer: 'refuse' | 'save' = 'refuse'
    for (const path of ['**/api/external/options', '**/api/gateway/mute', '**/api/gateway/command']) {
      await page.route(path, async (route) => {
        if (route.request().method() === 'GET') return route.continue()
        await new Promise((resolve) => setTimeout(resolve, 600))
        return answer === 'refuse'
          ? route.fulfill({ status: 502, json: { error: 'child_unavailable' } })
          : route.continue()
      })
    }
    const help = page
      .getByRole('region', { name: 'External group' })
      .getByRole('switch', { name: '/help', exact: true })
    for (const change of [
      () => replies.getByRole('button', { name: 'Short' }).click(),
      () => mute.click(),
      () => help.click()
    ]) {
      await change()
      await internal.click()
      await page.waitForTimeout(1200)
      await expect(internal).toHaveAttribute('aria-pressed', 'false')
    }
    await expect(mute).toHaveAttribute('aria-checked', 'false')

    // Slow, then saved: the switch waits for it.
    answer = 'save'
    await mute.click()
    await internal.click()
    await expect(internal).toHaveAttribute('aria-pressed', 'true')
    await expect(mute).toHaveAttribute('aria-checked', 'true')
  } finally {
    await browser.close()
  }
})

it('reaches both groups on a phone, and keeps true values and focus', async () => {
  const stub = await startAgentBookingsStub()
  const { origin } = await startAgentDashboard({ mortarUrl: stub.url })
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    await signIn(page, origin)
    await expect(page.getByRole('region', { name: 'Replies' })).toBeVisible()
    await shot(page, 'phone-chats')

    // A refused number leaves the value in use.
    const recent = page.getByRole('spinbutton', { name: 'Recent Messages' })
    for (const bad of ['-1', '101', '1.5', '']) {
      await recent.fill(bad)
      await recent.press('Enter')
      await expect(page.getByRole('region', { name: 'Replies' }).getByRole('alert')).toBeVisible()
      await expect(recent).toHaveValue('40')
    }

    // A failed refresh after a clash offers to try again.
    const options = '**/api/external/options'
    await page.route(options, (route) =>
      route.fulfill(
        route.request().method() === 'GET'
          ? { status: 502, json: { error: 'child_unavailable' } }
          : { status: 409, json: { error: 'stale_revision' } }
      )
    )
    const replies = page.getByRole('region', { name: 'Replies' })
    await replies.getByRole('button', { name: 'Deep' }).click()
    await expect(replies.getByRole('button', { name: 'Try Again' })).toBeVisible()
    await page.unroute(options)

    await page.getByRole('group', { name: 'Scope' }).first().getByRole('button', { name: 'Internal' }).click()
    const stage = page.getByRole('combobox', { name: 'Stage' })
    await stage.focus()
    await stage.press('Enter')
    await page.getByRole('option', { name: 'Booked', exact: true }).press('Enter')
    await expect(page.getByText('1 of 1')).toBeVisible()
    await expect(stage).toBeFocused()

    // Muted in another tab: this one shows it once it is looked at again.
    const other = await context.newPage()
    await other.goto(origin + '/chats')
    const muteIn = (tab: Page) =>
      tab.getByRole('region', { name: 'External group' }).getByRole('switch', { name: 'Mute', exact: true })
    await muteIn(other).click()
    await expect(muteIn(other)).toHaveAttribute('aria-checked', 'true')
    await page.evaluate("window.dispatchEvent(new Event('focus'))")
    await expect(muteIn(page)).toHaveAttribute('aria-checked', 'true')

    await page
      .getByRole('button', { name: /menu|navigation/i })
      .first()
      .click()
    await expect(page.getByRole('link', { name: 'Memory' }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Chat Defaults' })).toHaveCount(0)
  } finally {
    await browser.close()
  }
})

it('keeps the newest state when reads, saves and tabs overlap', async () => {
  const { origin } = await startAgentDashboard()
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 810 } })
    const page = await context.newPage()
    await signIn(page, origin)
    const replies = page.getByRole('region', { name: 'Replies' })
    const short = replies.getByRole('button', { name: 'Short' })
    await expect(short).toBeVisible()
    const external = page.getByRole('region', { name: 'External group' })
    const mute = external.getByRole('switch', { name: 'Mute', exact: true })
    const internal = page.getByRole('group', { name: 'Scope' }).first().getByRole('button', { name: 'Internal' })
    const focus = () => page.evaluate("window.dispatchEvent(new Event('focus'))")
    /** Holds the next request to a path. The returned function lets it go, or refuses it. */
    const hold = async (path: string, method: string) => {
      let settle: (refuse: boolean) => void = () => undefined
      const settled = new Promise<boolean>((resolve) => {
        settle = resolve
      })
      let seen: () => void = () => undefined
      const arrived = new Promise<void>((resolve) => {
        seen = resolve
      })
      let used = false
      await page.route(path, async (route) => {
        if (used || route.request().method() !== method) return route.fallback()
        used = true
        // Answered now and delivered later, as a slow network does.
        const answer = method === 'GET' ? await route.fetch() : undefined
        seen()
        if (await settled) return route.fulfill({ status: 502, json: { error: 'child_unavailable' } })
        return answer ? route.fulfill({ response: answer }) : route.continue()
      })
      return { arrived, settle }
    }

    // An older read that ends after a mute does not undo it.
    const read = await hold('**/api/gateway/groups', 'GET')
    await focus()
    await read.arrived
    await mute.click()
    await expect(page.getByText('Group muted.')).toBeVisible()
    read.settle(false)
    await page.waitForTimeout(500)
    await expect(mute).toHaveAttribute('aria-checked', 'true')

    // A slow save of a setting holds back neither the groups nor a command.
    const save = await hold('**/api/external/options', 'PUT')
    await short.click()
    await save.arrived
    const auth = { 'x-tolongai-token': OWNER_TOKEN, 'content-type': 'application/json' }
    await fetch(`${origin}/api/gateway/mute`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ chat: 'external', on: false })
    })
    await focus()
    await expect(mute).toHaveAttribute('aria-checked', 'false')
    const help = external.getByRole('switch', { name: '/help', exact: true })
    await help.click()
    await expect(help).toHaveAttribute('aria-checked', 'false')
    save.settle(false)
    await expect(page.getByText('Saved Reply Length.')).toBeVisible()

    // A failed read says so, keeps the controls and can be tried again.
    const failed = await hold('**/api/gateway/groups', 'GET')
    failed.settle(true)
    await focus()
    await expect(page.getByText('The groups could not be read again.')).toBeVisible()
    await expect(mute).toBeVisible()
    await page.getByRole('alert').filter({ hasText: 'The groups could not be read again.' }).getByRole('button').click()
    await expect(page.getByText('The groups could not be read again.')).toHaveCount(0)

    // A switch of group in another tab leaves this page's controls on its own group.
    const other = await context.newPage()
    await other.goto(origin + '/chats')
    await other.getByRole('group', { name: 'Scope' }).first().getByRole('button', { name: 'Internal' }).click()
    await expect(other.getByRole('region', { name: 'Bookings This Group Can See' }).getByLabel('Stage')).toBeVisible()
    await other.close()
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    await focus()
    await expect.poll(() => asked.length).toBeGreaterThan(0)
    await replies.getByRole('button', { name: 'Long' }).click()
    await expect(replies.getByRole('button', { name: 'Long' })).toHaveAttribute('aria-pressed', 'true')
    await page.waitForTimeout(300)
    expect(asked.filter((url) => url.includes('/api/internal/'))).toEqual([])
    await expect(internal).toHaveAttribute('aria-pressed', 'false')

    // A change made while the switch already waits is waited for too, and stops it when it fails.
    const first = await hold('**/api/external/options', 'PUT')
    const second = await hold('**/api/gateway/mute', 'POST')
    await short.click()
    await first.arrived
    await internal.click()
    await mute.click()
    await second.arrived
    first.settle(false)
    await page.waitForTimeout(500)
    second.settle(true)
    await expect(page.getByText('Not saved. Try again.')).toBeVisible()
    await page.waitForTimeout(500)
    await expect(internal).toHaveAttribute('aria-pressed', 'false')
    await expect(page).toHaveURL(/\/chats$/)
  } finally {
    await browser.close()
  }
})
