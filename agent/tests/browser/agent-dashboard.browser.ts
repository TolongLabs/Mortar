import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AxeBuilder } from '@axe-core/playwright'
import { chromium, expect, type Locator, type Page } from 'playwright/test'
import { it } from 'vitest'
// The page's own drawing library, installed only for the site.
import { loadGroupConfig } from '../../src/group/config.js'
import { createLoginCode } from '../../src/group/login.js'
import {
  OWNER_TOKEN,
  type StubBridgeGroup,
  startAgentBookingsStub,
  startAgentDashboard,
  startStubBridge
} from '../support/agent-dashboard.js'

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

/** Chats shows one group's settings under tabs. The address keeps the tab through a reload. */
async function openTab(page: Page, name: 'Members' | 'Replies' | 'Commands' | 'Bookings' | 'Locked') {
  await page.getByRole('tab', { name, exact: true }).click()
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
    await expect(nav.getByRole('link')).toHaveText(['Overview', 'Phone', 'Chats', 'Characters', 'Memory', 'System'])
    await expect(page.locator('body')).not.toContainText('AIRA')
    await shot(page, 'overview')

    await nav.getByRole('link', { name: 'Chats' }).click()
    const group = page.getByRole('region', { name: 'External group' })
    await expect(group).toContainText('BK-9009')
    await expect(group.getByRole('listitem').filter({ hasText: 'Gin Tan Jia Yi' })).toContainText('…7890')
    await openTab(page, 'Commands')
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
    await page.getByRole('group', { name: 'Scope' }).getByText('Internal').click()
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
    await openTab(page, 'Replies')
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

    // Locked settings wait behind their own tab and have no controls inside their list.
    const lockedSection = page.getByRole('region', { name: 'Locked settings' })
    await expect(lockedSection).toBeHidden()
    await openTab(page, 'Locked')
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
    await openTab(page, 'Bookings')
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
    await openTab(page, 'Replies')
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
      async () => {
        await openTab(page, 'Commands')
        await help.click()
      }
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
    await scope.getByRole('button', { name: 'External' }).click()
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
    await openTab(page, 'Replies')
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
    // A phone's number pad may have no Enter key.
    await recent.fill('')
    await recent.blur()
    await expect(recent).toHaveValue('40')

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
    await openTab(page, 'Bookings')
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
      tab.getByRole('region', { name: 'Internal group' }).getByRole('switch', { name: 'Mute', exact: true })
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

type Dashboard = Awaited<ReturnType<typeof startAgentDashboard>>
interface ChildCard {
  inUse: string
  revision: string
  card: { displayName: string; coreIdentity: string }
  moods: { moods: Record<string, { tone: string }> }
}

const studio = 'owner-api/core/characters/mortar/studio'
const ownerJson = { 'x-tolongai-token': OWNER_TOKEN, 'content-type': 'application/json' }
const childCard = async (dashboard: Dashboard, index: 0 | 1) => {
  const url = new URL(studio, dashboard.config.groups[index]!.childApi)
  return (await (await fetch(url, { headers: ownerJson })).json()) as ChildCard
}
/** Saves to one child, behind the gateway's back. */
async function editChild(dashboard: Dashboard, index: 0 | 1, card: Record<string, unknown>) {
  const { revision } = await childCard(dashboard, index)
  const url = new URL(studio, dashboard.config.groups[index]!.childApi)
  const body = JSON.stringify({ expectedRevision: revision, patch: { card } })
  expect((await fetch(url, { method: 'PUT', headers: ownerJson, body })).status).toBe(200)
}

const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Editor sections' }).getByRole('link', { name })
const inUse = (page: Page) => page.getByRole('region', { name: 'Card in use' })
const saveButton = (page: Page) => page.getByRole('button', { name: 'Save Changes' })
const SAVED = 'Saved. Both groups use it from the next message.'
async function save(page: Page) {
  await tab(page, 'Review').click()
  await saveButton(page).click()
}

async function audit(page: Page) {
  const found = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(found.violations.map((row) => `${row.id}: ${row.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
}

async function onCardPage(dashboard: Dashboard, run: (page: Page) => Promise<void>) {
  const browser = await chromium.launch()
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await signIn(page, dashboard.origin, '/characters')
    await expect(inUse(page)).toBeVisible()
    await run(page)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}

it('edits the one card by keyboard, gives it to both children and goes back to the default', async () => {
  const dashboard = await startAgentDashboard()
  const before = await childCard(dashboard, 0)
  await onCardPage(dashboard, async (page) => {
    await expect(inUse(page)).toContainText('Default, from GitHub')
    await expect(page.getByRole('button', { name: 'Back To Default' })).toHaveCount(0)
    await expect(page.getByRole('group', { name: 'Scope' })).toHaveCount(0)
    for (const hidden of ['Aliases', 'Private instructions (optional)', 'Pack ID']) {
      await expect(page.getByLabel(hidden)).toHaveCount(0)
    }
    await page.getByLabel('Display name').fill('Mortar Helper')
    await tab(page, 'Moods').click()
    await expect(page.getByLabel('Stickers')).toHaveCount(0)
    await page.getByLabel('Tone guidance').fill('Calm and brief.')
    await page.getByLabel('New mood key').fill('cheerful')
    await page.getByRole('button', { name: 'Add mood' }).click()
    await page.getByLabel('Tone guidance').fill('Bright.')

    // Leaving with a draft asks first, and staying keeps it.
    let asked = ''
    page.once('dialog', (dialog) => {
      asked = dialog.type()
      void dialog.dismiss()
    })
    const nav = page.getByRole('navigation', { name: 'Main navigation' }).first()
    await nav.getByRole('link', { name: 'Memory' }).click()
    await expect.poll(() => asked).toBe('beforeunload')
    await expect(page.getByLabel('Tone guidance')).toHaveValue('Bright.')

    const sent: unknown[] = []
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/api/card', async (route) => {
      if (route.request().method() !== 'PUT') return route.continue()
      sent.push(route.request().postDataJSON())
      await held
      return route.continue()
    })
    await tab(page, 'Review').focus()
    await page.keyboard.press('Enter')
    await saveButton(page).focus()
    await page.keyboard.press('Enter')
    // While it saves, nothing can be changed.
    await expect(page.getByRole('button', { name: 'Saving…' })).toHaveAttribute('aria-disabled', 'true')
    await tab(page, 'Identity').click()
    await expect(page.getByLabel('Display name')).toBeDisabled()
    await tab(page, 'Review').click()
    await page.getByRole('button', { name: 'Saving…' }).focus()
    release()
    await expect(page.getByText(SAVED)).toBeVisible()
    await expect(saveButton(page)).toBeFocused()
    expect(sent).toEqual([
      {
        expectedRevision: before.revision,
        patch: {
          card: { displayName: 'Mortar Helper' },
          moods: {
            moods: {
              neutral: { tone: 'Calm and brief.' },
              cheerful: { patterns: [], tone: 'Bright.', openers: [], endings: [], faces: [] }
            }
          }
        }
      }
    ])
    await expect(inUse(page)).toContainText('Edited here')

    await page.reload()
    await tab(page, 'Identity').click()
    await expect(page.getByLabel('Display name')).toHaveValue('Mortar Helper')
    for (const index of [0, 1] as const) {
      const card = await childCard(dashboard, index)
      expect(card.card.displayName).toBe('Mortar Helper')
      expect(card.moods.moods['cheerful']?.tone).toBe('Bright.')
    }

    // The dialog is the page's own. Cancel returns to its button.
    const back = page.getByRole('button', { name: 'Back To Default' })
    await back.focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('The edited card will be removed.')
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await shot(page, 'card-back-dialog-1440')
    await page.keyboard.press('Enter')
    await expect(back).toBeFocused()
    await back.press('Enter')
    await dialog.getByRole('button', { name: 'Back To Default' }).click()
    await expect(inUse(page)).toContainText('Default, from GitHub')
    await expect(inUse(page).locator('p:focus')).toHaveText('Default, from GitHub')
    await expect(page.getByLabel('Display name')).toHaveValue(before.card.displayName)
    for (const index of [0, 1] as const) expect((await childCard(dashboard, index)).inUse).toBe('default')
  })
})

it('keeps the draft when someone saved first, and when a save fails', async () => {
  const dashboard = await startAgentDashboard()
  await onCardPage(dashboard, async (page) => {
    await page.getByLabel('Core identity').fill('My own words.')
    await page.route('**/api/card', (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({ status: 502, json: { error: 'child_unavailable' } })
        : route.continue()
    )
    await save(page)
    await expect(page.getByText('Not saved. Try again.')).toBeVisible()
    await tab(page, 'Identity').click()
    await expect(page.getByLabel('Core identity')).toHaveValue('My own words.')
    await page.unroute('**/api/card')

    for (const index of [0, 1] as const) await editChild(dashboard, index, { displayName: 'Saved Elsewhere' })
    await save(page)
    await expect(page.getByText('Someone else saved first.')).toBeVisible()
    const review = page.getByRole('region', { name: 'Review and save' })
    await expect(review).toContainText('card.coreIdentity')
    await expect(review).toContainText('Saved Elsewhere')
    await expect(review).not.toContainText('\u2014', { useInnerText: true })
    await shot(page, 'card-conflict-1440')
    await page.getByRole('button', { name: 'Rebase my edits onto latest' }).click()
    await saveButton(page).click()
    await expect(page.getByText(SAVED)).toBeVisible()
    expect((await childCard(dashboard, 1)).card).toMatchObject({
      displayName: 'Saved Elsewhere',
      coreIdentity: 'My own words.'
    })

    // Taking theirs drops the draft.
    await tab(page, 'Identity').click()
    await page.getByLabel('Display name').fill('Dropped')
    for (const index of [0, 1] as const) await editChild(dashboard, index, { displayName: 'Theirs' })
    await save(page)
    await page.getByRole('button', { name: 'Discard my changes' }).click()
    await tab(page, 'Identity').click()
    await expect(page.getByLabel('Display name')).toHaveValue('Theirs')
  })
})

it('saves nothing while an edit is left to choose, and names unknown files and cards left apart', async () => {
  const dashboard = await startAgentDashboard()
  await onCardPage(dashboard, async (page) => {
    await page.getByLabel('Display name').fill('Mine')
    // Beside the clash, so the draft still differs from the card and only the open choice holds the save back.
    await page.getByLabel('Core identity').fill('More words.')
    for (const index of [0, 1] as const) await editChild(dashboard, index, { displayName: 'Theirs' })
    await save(page)
    await page.getByRole('button', { name: 'Rebase my edits onto latest' }).click()
    await expect(saveButton(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByText('Choose between the edits below before saving.')).toBeVisible()
    let asked = ''
    page.once('dialog', (dialog) => {
      asked = dialog.type()
      void dialog.dismiss()
    })
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .first()
      .getByRole('link', { name: 'Memory' })
      .click()
    await expect.poll(() => asked).toBe('beforeunload')

    // Until it is chosen, no field takes an edit that a choice could undo, and the choice cannot be thrown away.
    await tab(page, 'Identity').click()
    await expect(page.getByText('Choose between the edits on Review first.')).toBeVisible()
    await expect(page.getByLabel('Core identity')).toBeDisabled()
    await tab(page, 'Moods').click()
    await expect(page.getByLabel('Tone guidance')).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Back To Default' })).toBeDisabled()
    await tab(page, 'Review').click()
    await expect(saveButton(page)).toHaveAttribute('aria-disabled', 'true')
    let puts = 0
    page.on('request', (request) => {
      if (request.method() === 'PUT') puts++
    })
    await saveButton(page).click({ force: true })
    await page.getByRole('button', { name: 'Use mine' }).click()
    expect(puts).toBe(0)

    // A save that leaves the two apart says so, and never that both use it.
    await page.route('**/api/card', async (route) => {
      const response = await route.fetch()
      const body = (await response.json()) as object
      await route.fulfill({ response, json: route.request().method() === 'PUT' ? { ...body, same: false } : body })
    })
    await saveButton(page).click()
    await expect(page.getByText('Saved, but the two groups use different cards.')).toBeVisible()
    await expect(inUse(page)).toContainText('The two groups use different cards.')
    await expect(page.getByText(SAVED)).toHaveCount(0)
    await page.unroute('**/api/card')

    // A good write whose card cannot be read back is not a failed save.
    await page.route('**/api/card', (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({ json: { revision: '0'.repeat(64), same: null } })
        : route.fulfill({ status: 502, json: { error: 'child_unavailable' } })
    )
    await page.getByRole('button', { name: 'Save Again' }).click()
    await expect(page.getByText('Saved. Could not check that both groups use it.')).toBeVisible()
    await page.unroute('**/api/card')
    // The replaced card is not left on the page.
    await expect(inUse(page)).toHaveCount(0)
    // Nor while the retry is on its way.
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/api/card', async (route) => {
      await held
      await route.fallback()
    })
    await page.getByRole('button', { name: 'Try Again' }).click()
    await page.waitForTimeout(300)
    await expect(inUse(page)).toHaveCount(0)
    release()
    await expect(inUse(page)).toBeVisible()
    await page.unroute('**/api/card')

    // An interrupted change that only a person can finish is named, and the draft stays.
    await page.route('**/api/card', (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({ status: 409, json: { error: 'needs_repair' } })
        : route.fallback()
    )
    await tab(page, 'Identity').click()
    await page.getByLabel('Display name').fill('Stuck')
    await save(page)
    await expect(inUse(page)).toContainText('An interrupted change needs a repair on the server.')
    await tab(page, 'Identity').click()
    await expect(page.getByLabel('Display name')).toHaveValue('Stuck')
    await page.unroute('**/api/card')
    page.once('dialog', (dialog) => void dialog.accept())
    await page.reload()
    await tab(page, 'Identity').click()

    const data = dashboard.children.internal.dataDir
    writeFileSync(join(data, 'characters', 'mortar', 'notes.txt'), 'made up')
    await tab(page, 'Identity').click()
    await page.getByLabel('Display name').fill('Refused')
    await save(page)
    await expect(page.getByText('Not saved.', { exact: true })).toBeVisible()
    await expect(inUse(page)).toContainText('The edited card holds files this page does not know.')
    expect((await childCard(dashboard, 0)).card.displayName).toBe('Mine')
  })
})

it('says when the two cards differ, do not load or have a newer default', async () => {
  const dashboard = await startAgentDashboard()
  const { external, internal } = dashboard.children
  const differ = 'The two groups use different cards.'
  await onCardPage(dashboard, async (page) => {
    // A card that cannot be read offers to try again.
    await page.route('**/api/card', (route) => route.fulfill({ status: 502, json: { error: 'child_unavailable' } }))
    await page.reload()
    await expect(page.getByRole('alert')).toContainText('The card is unavailable.')
    await page.unroute('**/api/card')
    await page.getByRole('button', { name: 'Try Again' }).click()
    await expect(inUse(page)).toContainText('Default, from GitHub')

    // The staff group's card alone was edited, and the default is shown: nothing here removes it unasked.
    await editChild(dashboard, 1, { displayName: 'Staff Only' })
    await page.reload()
    await expect(inUse(page)).toContainText(differ)
    await expect(inUse(page)).toContainText('One group uses an edited card.')
    await expect(page.getByRole('button', { name: 'Save Again' })).toHaveCount(0)
    await shot(page, 'card-differ-1440')
    await page.getByRole('button', { name: 'Back To Default' }).click()
    expect((await childCard(dashboard, 1)).inUse).toBe('edited')
    await page.getByRole('dialog').getByRole('button', { name: 'Back To Default' }).click()
    await expect(page.getByText('Back to the default.')).toBeVisible()
    await expect(inUse(page)).not.toContainText(differ)
    await expect(inUse(page).locator('p:focus')).toHaveText('Default, from GitHub')
    expect((await childCard(dashboard, 1)).inUse).toBe('default')

    // Nor when the buyer's copy is broken and the staff one is good.
    for (const index of [0, 1] as const) await editChild(dashboard, index, { displayName: 'Good' })
    writeFileSync(join(external.dataDir, 'characters', 'mortar', 'card.yml'), 'displayName: [\n')
    await page.reload()
    await expect(inUse(page)).toContainText('The edited card does not load, so the default is in use.')
    await expect(inUse(page)).toContainText('One group uses an edited card.')
    await expect(page.getByRole('button', { name: 'Save Again' })).toHaveCount(0)
    expect((await childCard(dashboard, 1)).card.displayName).toBe('Good')
    await page.getByRole('button', { name: 'Back To Default' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Back To Default' }).click()
    await expect(page.getByText('Back to the default.')).toBeVisible()

    // The buyer's card was edited, and it is shown.
    await editChild(dashboard, 0, { displayName: 'Buyer Only' })
    await page.reload()
    await expect(inUse(page)).toContainText('Edited here')
    await page.getByRole('button', { name: 'Save Again' }).click()
    await expect(page.getByText(SAVED)).toBeVisible()
    await expect(inUse(page)).not.toContainText(differ)
    expect((await childCard(dashboard, 1)).card.displayName).toBe('Buyer Only')

    // A refusal that leaves the cards apart shows the same state, over the draft.
    await page.route('**/api/card', (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({ status: 502, json: { error: 'cards_differ' } })
        : route.continue()
    )
    await tab(page, 'Identity').click()
    await page.getByLabel('Display name').fill('Half Saved')
    await save(page)
    await expect(inUse(page)).toContainText(differ)
    await expect(page.getByRole('button', { name: 'Save Again' })).toBeDisabled()
    await tab(page, 'Identity').click()
    await expect(page.getByLabel('Display name')).toHaveValue('Half Saved')
    await page.unroute('**/api/card')
    await save(page)
    await expect(page.getByText(SAVED)).toBeVisible()

    for (const child of [external, internal]) {
      writeFileSync(join(child.dataDir, 'characters', 'mortar.base'), `${'0'.repeat(64)}\n`)
    }
    await page.reload()
    await expect(inUse(page)).toContainText('The default has changed since.')

    for (const child of [external, internal]) {
      writeFileSync(join(child.dataDir, 'characters', 'mortar', 'card.yml'), 'displayName: [\n')
    }
    await page.reload()
    await expect(inUse(page)).toContainText('The edited card does not load, so the default is in use.')
    await shot(page, 'card-broken-1440')
    await page.getByRole('button', { name: 'Back To Default' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Back To Default' }).click()
    await expect(page.getByRole('button', { name: 'Back To Default' })).toHaveCount(0)
    await expect(inUse(page)).not.toContainText('does not load')
  })
})

it('shows each group its rules read-only, fits both widths and passes axe', async () => {
  const dashboard = await startAgentDashboard()
  for (const index of [0, 1] as const) await editChild(dashboard, index, { displayName: 'Edited Card' })
  await onCardPage(dashboard, async (page) => {
    for (const [width, height] of [
      [1440, 810],
      [390, 844]
    ] as const) {
      await page.setViewportSize({ width, height })
      for (const [name, file] of [
        ['Identity', 'identity'],
        ['Moods', 'moods'],
        ['Assembled Prompt', 'prompt'],
        ['Review', 'review']
      ] as const) {
        await tab(page, name).click()
        await expect(page.locator('main .studio-section h3')).toBeVisible()
        if (file === 'prompt') {
          await expect(page.locator('pre').first()).toContainText('Edited Card')
          const rules = page.locator('main details')
          await expect(rules.locator('summary')).toHaveText(['External', 'Internal'])
          await expect(page.getByText('These change only in the repository.')).toBeVisible()
          for (const details of await rules.all()) {
            await expect(details).not.toHaveAttribute('open')
            await details.locator('summary').focus()
            await page.keyboard.press('Enter')
            await expect(details.locator('pre')).toBeVisible()
            expect(await details.locator('input, textarea, [contenteditable]').count()).toBe(0)
          }
        }
        // The workspace scrolls, not the document.
        expect(
          await page.evaluate(
            "document.querySelector('#workspace').scrollWidth - document.querySelector('#workspace').clientWidth"
          )
        ).toBe(0)
        expect(await page.locator('#workspace').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
        await audit(page)
        await shot(page, `card-${file}-${width}`)
      }
    }
    await page.evaluate("localStorage.setItem('tolongai-theme', 'dark')")
    await page.reload()
    await tab(page, 'Identity').click()
    await expect(page.getByLabel('Display name')).toBeVisible()
    await audit(page)
    await shot(page, 'card-identity-390-dark')
    await page.getByRole('button', { name: 'Open navigation' }).click()
    await expect(page.getByRole('dialog').getByRole('link', { name: 'Characters' })).toBeVisible()
  })
})

it('keeps the newest state when reads, saves and tabs overlap', async () => {
  const { origin } = await startAgentDashboard()
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 810 } })
    const page = await context.newPage()
    await signIn(page, origin)
    await openTab(page, 'Replies')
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
    await openTab(page, 'Commands')
    await help.click()
    await expect(help).toHaveAttribute('aria-checked', 'false')
    await openTab(page, 'Replies')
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
    await openTab(other, 'Bookings')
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
    await expect(page).toHaveURL(/\/chats#replies$/)
  } finally {
    await browser.close()
  }
})

type MoodsPatch = Record<string, unknown>
const tone = (text: string) => ({ patterns: [], tone: text, openers: [], endings: [], faces: [] })

/** Another tab's save, through the gateway, which writes both children. */
async function elsewhere(dashboard: Dashboard, patch: Record<string, unknown>) {
  const url = `${dashboard.origin}/api/card`
  const { revision } = (await (await fetch(url, { headers: ownerJson })).json()) as { revision: string }
  const body = JSON.stringify({ expectedRevision: revision, patch })
  expect((await fetch(url, { method: 'PUT', headers: ownerJson, body })).status).toBe(200)
}
/** Both children back to one known card: two moods, the second the default, a face group and a beat. */
async function reset(dashboard: Dashboard, page: Page) {
  const url = `${dashboard.origin}/api/card`
  const { revision } = (await (await fetch(url, { headers: ownerJson })).json()) as { revision: string }
  const body = JSON.stringify({ expectedRevision: revision })
  expect((await fetch(url, { method: 'DELETE', headers: ownerJson, body })).status).toBe(200)
  const moods = {
    default: 'cheerful',
    faceGroups: { soft: ['(^_^)'] },
    beats: [{ name: 'hum', line: 'Hum.' }],
    moods: { cheerful: tone('Base.') }
  }
  await elsewhere(dashboard, { moods })
  const leave = (dialog: { accept: () => Promise<void> }) => void dialog.accept()
  page.on('dialog', leave)
  await page.reload()
  page.off('dialog', leave)
  await tab(page, 'Moods').click()
  await expect(page.getByLabel('Tone guidance')).toHaveValue('Base.')
}
const moodsOf = async (dashboard: Dashboard, index: 0 | 1) =>
  (await childCard(dashboard, index)).moods as unknown as {
    default: string
    faceGroups?: Record<string, string[]>
    moods: Record<string, { tone: string } | undefined>
  }
/** Taking theirs can leave nothing of the draft, and then there is nothing to save. */
async function saveIfChanged(page: Page, changed: boolean) {
  if (!changed) return expect(saveButton(page)).toHaveAttribute('aria-disabled', 'true')
  await saveButton(page).click()
  await expect(page.getByText(SAVED)).toBeVisible()
}
const choices = (page: Page) => page.getByRole('button', { name: 'Use mine' })

async function toChoice(page: Page) {
  await save(page)
  await expect(page.getByText('Someone else saved first.')).toBeVisible()
  await page.getByRole('button', { name: 'Rebase my edits onto latest' }).click()
}

const removeMood = (page: Page) => page.getByRole('button', { name: 'Remove', exact: true }).first().click()
const retone = (page: Page) => page.getByLabel('Tone guidance').fill('Mine.')
const rename = async (page: Page) => {
  await page.getByLabel('Rename this mood key').fill('sunny')
  await page.getByRole('button', { name: 'Rename' }).click()
}
const removedThere: MoodsPatch = { default: 'neutral', moods: { cheerful: null } }
const retonedThere: MoodsPatch = { moods: { cheerful: { tone: 'Theirs.' } } }
const renamedThere: MoodsPatch = { default: 'sunny', moods: { cheerful: null, sunny: tone('Base.') } }

it('shows a mood removed or renamed on one side and edited on the other once, and applies the choice whole', async () => {
  const dashboard = await startAgentDashboard()
  await onCardPage(dashboard, async (page) => {
    // Each case: the edit here, the save elsewhere, and the clashing mood's tone on each side.
    const cases = [
      ['removed', removeMood, retonedThere, undefined, 'Theirs.'],
      ['edited', retone, removedThere, 'Mine.', undefined],
      ['renamed', rename, retonedThere, undefined, 'Theirs.'],
      ['retoned', retone, renamedThere, 'Mine.', undefined]
    ] as const
    for (const [name, here, there, mine, theirs] of cases)
      for (const [button, kept] of [
        ['Use mine', mine],
        ['Keep theirs', theirs]
      ] as const) {
        await reset(dashboard, page)
        await here(page)
        await elsewhere(dashboard, { moods: there })
        await toChoice(page)
        await expect(choices(page)).toHaveCount(1)
        await expect(choices(page)).toBeFocused()
        const row = page.locator('li', { has: choices(page) })
        await expect(row.locator('code')).toHaveText('moods.moods.cheerful')
        await expect(row).toContainText('Removed')
        await expect(row).toContainText(mine ?? theirs!)
        if (name === 'edited') {
          await shot(page, 'card-clash-1440')
          await page.setViewportSize({ width: 390, height: 844 })
          await shot(page, 'card-clash-390')
          expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)
          await page.setViewportSize({ width: 1440, height: 810 })
        }
        await page.getByRole('button', { name: button }).click()
        await expect(saveButton(page)).toBeFocused()
        await saveIfChanged(page, button === 'Use mine' || name === 'renamed' || name === 'removed')
        for (const index of [0, 1] as const)
          expect((await moodsOf(dashboard, index)).moods['cheerful']?.tone, `${name}, ${button}`).toBe(kept)
        await tab(page, 'Moods').click()
        await expect(page.getByRole('tab', { name: 'cheerful' })).toHaveCount(kept ? 1 : 0)
      }
  })
})

it('never crashes on what the other side removed, and says why it cannot save', async () => {
  const dashboard = await startAgentDashboard()
  await onCardPage(dashboard, async (page) => {
    const faults = page.getByRole('list', { name: 'Validation errors' })
    const rebaseAndSave = async () => {
      await toChoice(page)
      await saveButton(page).click()
    }

    // The default is set here to a mood removed there.
    await reset(dashboard, page)
    await page.getByLabel('Default mood').click()
    await page.getByRole('option', { name: 'neutral' }).click()
    await elsewhere(dashboard, { moods: { moods: { neutral: null } } })
    await rebaseAndSave()
    await expect(faults).toContainText('moods.default: "neutral" is not a defined mood.')
    await tab(page, 'Moods').click()
    await expect(page.getByLabel('Tone guidance')).toHaveValue('Base.')
    await tab(page, 'Assembled Prompt').click()
    await expect(page.locator('pre').first()).toBeVisible()

    // A beat given odds here is removed there: the odds stay in reach, to blank.
    await reset(dashboard, page)
    await page.getByLabel('hum odds').fill('0.5')
    await elsewhere(dashboard, { moods: { beats: [] } })
    await rebaseAndSave()
    await expect(faults).toContainText('unknown beat "hum"')
    await tab(page, 'Moods').click()
    await page.getByLabel('hum odds').fill('')
    await save(page)
    await expect(page.getByText(SAVED)).toBeVisible()

    // A face group removed on one side and edited on the other is one choice.
    for (const [button, faces] of [
      ['Use mine', ['(o_o)']],
      ['Keep theirs', undefined]
    ] as const) {
      await reset(dashboard, page)
      await page.getByLabel('Faces in group soft').fill('(o_o)')
      await elsewhere(dashboard, { moods: { faceGroups: { soft: null } } })
      await toChoice(page)
      await expect(choices(page)).toHaveCount(1)
      await page.getByRole('button', { name: button }).click()
      await saveIfChanged(page, button === 'Use mine')
      for (const index of [0, 1] as const) expect((await moodsOf(dashboard, index)).faceGroups?.['soft']).toEqual(faces)
    }

    // Keep Theirs applies their whole value, and nothing could be typed over it since the rebase.
    await reset(dashboard, page)
    await removeMood(page)
    await elsewhere(dashboard, { moods: retonedThere })
    await toChoice(page)
    await tab(page, 'Moods').click()
    await expect(page.getByLabel('Tone guidance')).toBeDisabled()
    await tab(page, 'Review').click()
    await page.getByRole('button', { name: 'Keep theirs' }).click()
    await tab(page, 'Moods').click()
    await page.getByRole('tab', { name: 'cheerful' }).click()
    await expect(page.getByLabel('Tone guidance')).toHaveValue('Theirs.')

    // Two choices: focus goes to the other one, and a discard leaves it on Save Changes.
    await reset(dashboard, page)
    await retone(page)
    await tab(page, 'Identity').click()
    await page.getByLabel('Display name').fill('Mine')
    await elsewhere(dashboard, { card: { displayName: 'Theirs' }, moods: removedThere })
    await toChoice(page)
    await expect(choices(page)).toHaveCount(2)
    await choices(page).last().click()
    await expect(choices(page)).toBeFocused()
    await reset(dashboard, page)
    await retone(page)
    await elsewhere(dashboard, { moods: removedThere })
    await save(page)
    await page.getByRole('button', { name: 'Discard my changes' }).click()
    await expect(saveButton(page)).toBeFocused()

    // A save that leaves the cards apart, over a card that lost the mood being edited, is a choice too.
    await reset(dashboard, page)
    await retone(page)
    await page.route('**/api/card', async (route) => {
      if (route.request().method() !== 'PUT') return route.continue()
      await elsewhere(dashboard, { moods: removedThere })
      return route.fulfill({ status: 502, json: { error: 'cards_differ' } })
    })
    await save(page)
    await expect(page.getByRole('button', { name: 'Rebase my edits onto latest' })).toBeVisible()
    await tab(page, 'Moods').click()
    await expect(page.getByLabel('Tone guidance')).toHaveValue('Mine.')
    await page.unroute('**/api/card')
  })
})

it('sees no clash in a blank line, and keeps what the other side wrote there', async () => {
  const dashboard = await startAgentDashboard()
  await onCardPage(dashboard, async (page) => {
    await reset(dashboard, page)
    await page.getByLabel('Openers').press('Enter')
    await tab(page, 'Identity').click()
    await page.getByLabel('Display name').fill('Mine')
    await elsewhere(dashboard, { moods: { moods: { cheerful: { openers: ['Theirs.'] } } } })
    await save(page)
    await page.getByRole('button', { name: 'Rebase my edits onto latest' }).click()
    await expect(choices(page)).toHaveCount(0)
    await saveButton(page).click()
    await expect(page.getByText(SAVED)).toBeVisible()
    for (const index of [0, 1] as const) {
      const { card, moods } = await childCard(dashboard, index)
      expect(card.displayName).toBe('Mine')
      expect(moods.moods['cheerful']).toMatchObject({ openers: ['Theirs.'] })
    }
  })
})

it('leaves blank lines out of a save without touching what is typed, and gives the reason for a refusal', async () => {
  const dashboard = await startAgentDashboard()
  await onCardPage(dashboard, async (page) => {
    await reset(dashboard, page)
    let puts = 0
    page.on('request', (request) => {
      if (request.method() === 'PUT') puts++
    })
    const openers = page.getByLabel('Openers')
    await openers.press('Enter')
    await openers.press('Space')
    await save(page)
    await expect(page.getByText('No changes to save.')).toBeVisible()
    expect(puts).toBe(0)

    await tab(page, 'Identity').click()
    const rules = page.getByLabel('Speech rules')
    await rules.fill('One.')
    for (const key of ['Enter', 'Enter', 'Space', 'Space', 'Enter']) await rules.press(key)
    await rules.pressSequentially('Two.')
    await rules.press('Enter')
    await expect(rules).toHaveValue('One.\n\n  \nTwo.\n')
    await tab(page, 'Moods').click()
    for (const label of [/^Detection patterns/, /^Openers/, /^Endings/, /^Faces(?! in)/]) {
      const faces = label.source.startsWith('^Faces')
      await page.getByLabel(label).fill(faces ? '(o_o)\n\n(^_^)\n' : 'one\n \ntwo\n')
    }
    await page.getByLabel('Faces in group soft').fill('(^_^)\n')
    await save(page)
    await expect(page.getByText(SAVED)).toBeVisible()
    for (const index of [0, 1] as const) {
      const { card, moods } = await childCard(dashboard, index)
      expect((card as unknown as { speechRules: string[] }).speechRules).toEqual(['One.', 'Two.'])
      expect(moods.moods['cheerful']).toMatchObject({
        patterns: ['one', 'two'],
        openers: ['one', 'two'],
        endings: ['one', 'two'],
        faces: ['(o_o)', '(^_^)']
      })
    }

    // A group no mood uses is checked too, and so is an emptied one.
    await tab(page, 'Moods').click()
    await page.getByLabel('Faces in group soft').fill('words')
    await save(page)
    const faults = page.getByRole('list', { name: 'Validation errors' })
    await expect(faults).toContainText('moods.faceGroups.soft: "words" is not one kaomoji')
    await tab(page, 'Moods').click()
    await page.getByLabel('Faces in group soft').fill('\n')
    await save(page)
    await expect(faults).toContainText('moods.faceGroups.soft: add a face, or remove the group.')

    await page.route('**/api/card', (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({ status: 400, json: { error: 'invalid_body', reason: 'prompt over the ceiling' } })
        : route.continue()
    )
    await tab(page, 'Moods').click()
    await page.getByLabel('Faces in group soft').fill('(^_^)')
    await retone(page)
    await save(page)
    await expect(page.getByText('Not saved: prompt over the ceiling')).toBeVisible()
    await page.unroute('**/api/card')
  })
})

it('says why a name was not added, and wraps long names on a phone', async () => {
  const dashboard = await startAgentDashboard()
  await onCardPage(dashboard, async (page) => {
    await reset(dashboard, page)
    const moods = page.getByRole('region', { name: 'Moods' })
    const says = (text: string) => expect(moods.getByRole('alert').filter({ hasText: text })).toBeVisible()
    const add = async (label: string, value: string, button: string) => {
      await page.getByLabel(label, { exact: label !== 'New mood key' && label !== 'Rename this mood key' }).fill(value)
      await page.getByRole('button', { name: button }).click()
    }
    await add('New mood key', '', 'Add mood')
    await says('Type a mood name.')
    await add('New mood key', 'Not Valid', 'Add mood')
    await says('"Not Valid" is not a valid mood name')
    await add('New mood key', 'constructor', 'Add mood')
    await says('"constructor" is not a valid mood name')
    await add('New mood key', 'cheerful', 'Add mood')
    await says('A mood named "cheerful" already exists.')
    await add('Rename this mood key', '', 'Rename')
    await says('Type a mood name.')
    await add('Rename this mood key', '9x', 'Rename')
    await says('"9x" is not a valid mood name')
    await add('Rename this mood key', 'neutral', 'Rename')
    await says('A mood named "neutral" already exists.')

    const group = page.getByPlaceholder('group name')
    for (const [value, text] of [
      ['', 'Type a face group name.'],
      ['No Good', '"No Good" is not a valid face group name'],
      ['soft', 'A face group named "soft" already exists.']
    ] as const) {
      await group.fill(value)
      await page.getByRole('button', { name: 'Add group' }).click()
      await says(text)
    }
    await expect(page.getByLabel('Faces in group soft')).toHaveValue('(^_^)')

    for (const [name, line, text] of [
      ['', '', 'Type a beat name.'],
      ['No Good', 'x', '"No Good" is not a valid beat name'],
      ['hum', 'Again.', 'A beat named "hum" already exists.'],
      ['sigh', '', 'Write the beat line']
    ] as const) {
      await page.getByLabel('New beat name').fill(name)
      await page.getByLabel('New beat line').fill(line)
      await page.getByRole('button', { name: 'Add beat' }).click()
      await says(text)
    }

    // Names as long as they can be, with nowhere to break.
    const long = 'm'.repeat(32)
    await elsewhere(dashboard, {
      card: { displayName: 'N'.repeat(200) },
      moods: {
        default: long,
        faceGroups: { ['g'.repeat(32)]: ['(^_^)'] },
        beats: [{ name: 'b'.repeat(32), line: 'x'.repeat(200) }],
        moods: { [long]: { ...tone('t'.repeat(200)), faceGroups: ['g'.repeat(32)] } }
      }
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()
    for (const name of ['Identity', 'Moods', 'Assembled Prompt', 'Review']) {
      await tab(page, name).click()
      await expect(page.locator('main .studio-section h3')).toBeVisible()
      expect(await page.evaluate('document.documentElement.scrollWidth'), name).toBeLessThanOrEqual(390)
      const wide = await page.evaluate(`[...document.querySelectorAll('#workspace *')]
        .filter((el) => el.getBoundingClientRect().right > 390)
        .map((el) => el.tagName + '.' + el.className)
        .slice(0, 8)`)
      expect(wide, name).toEqual([])
      expect(await page.locator('#workspace').evaluate((el) => el.scrollWidth - el.clientWidth), name).toBe(0)
      await shot(page, `card-long-${name.split(' ')[0]!.toLowerCase()}-390`)
    }
  })
})

// The Phone page, against a stub bridge: nothing here reaches WhatsApp.

const QR = '2@SECRET-QR-TEXT,made+up/key==,and=one'
const scanning = (seconds = 60, qr = QR) => ({
  state: 'waiting_for_scan',
  qr,
  qrExpiresAt: new Date(Date.now() + seconds * 1000).toISOString()
})

async function openPhone(width = 1440, height = 810) {
  const bridge = await startStubBridge()
  const dashboard = await startAgentDashboard({ bridgeUrl: bridge.url })
  const browser = await chromium.launch()
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage()
  const errors: string[] = []
  const logged: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => logged.push(message.text()))
  const card = page.getByRole('region', { name: 'Phone link' })
  return { bridge, browser, page, card, errors, logged, origin: dashboard.origin }
}

const button = (card: Locator, name: string) => card.getByRole('button', { name, exact: true })
const qrImage = (page: Page) => page.getByRole('img', { name: "QR code to link the bot's phone" })

/** Makes the page read now, by hiding the tab and showing it again. */
async function visibility(page: Page, hidden: boolean) {
  await page.evaluate(`
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} })
    document.dispatchEvent(new Event('visibilitychange'))
  `)
}
async function readNow(page: Page) {
  await visibility(page, true)
  await visibility(page, false)
}

async function axe(page: Page) {
  const audit = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(audit.violations.map((row) => `${row.id}: ${row.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
}

it('phone: says each state and reason, offers one action, and never presses by itself', async () => {
  const { bridge, browser, page, card, errors, origin } = await openPhone()
  try {
    // What the owner must be able to tell, not the wording of it.
    const restricted = /restrict/
    const unsaved = /not be saved/
    const states: [string, string | undefined, string, string, RegExp[]][] = [
      ['not_linked', undefined, 'Not Linked', 'Link', []],
      ['not_linked', 'qr_expired', 'Not Linked', 'Link', [/ran out/]],
      ['connected', undefined, 'Connected', 'Stop', []],
      ['disconnected', undefined, 'Connecting', 'Stop', []],
      ['disconnected', 'too_many_drops', 'Disconnected', 'Try Again', [/dropped/]],
      ['disconnected', 'too_many_attempts', 'Disconnected', 'Try Again', [/tries/]],
      ['disconnected', 'attempt_not_counted', 'Disconnected', 'Try Again', [/recorded/]],
      ['disconnected', 'new_raw_reason', 'Disconnected', 'Try Again', []],
      ['disconnected', 'stop_not_saved', 'Disconnected', 'Try Again', [unsaved]],
      ['refused', 'logged_out', 'Refused By WhatsApp', 'Try Again', [/no longer linked.*new code/]],
      ['refused', 'session_not_paired', 'Refused By WhatsApp', 'Try Again', [/saved link.*new code/]],
      ['refused', 'refused_403', 'Refused By WhatsApp', 'Try Again', [restricted]],
      ['refused', 'stop_not_saved', 'Refused By WhatsApp', 'Try Again', [unsaved, restricted]],
      ['stopped', 'stopped_by_owner', 'Stopped', 'Try Again', []],
      ['stopped', 'stop_file_unreadable', 'Stopped', 'Try Again', [/not be read/]],
      ['stopped', 'stop_not_saved', 'Stopped', 'Try Again', [unsaved]],
      ['not_linked', 'stop_not_saved', 'Not Linked', 'Link', [unsaved]]
    ]
    await signIn(page, origin, '/phone')
    await expect(card.getByRole('heading')).toHaveText('Not Linked')
    await expect(page.getByRole('group', { name: 'Scope' })).toHaveCount(0)
    for (const [state, reason, label, action, sentences] of states) {
      bridge.set({ state, ...(reason ? { reason } : {}) })
      await readNow(page)
      const status = card.getByRole('status')
      await expect(status.locator('p'), `${state} ${reason}`).toHaveText(sentences)
      await expect(status.getByRole('heading')).toHaveText(label)
      await expect(card.getByRole('button')).toHaveText([action])
      await expect(card.locator('.agent-phone-state > svg')).toHaveCount(1)
      await expect(card.locator('time')).toHaveAttribute('datetime', '2030-01-01T00:00:00.000Z')
      await expect(card).not.toContainText('raw_reason')
      await shot(page, `phone-${state}-${reason ?? 'plain'}-1440`)
    }
    bridge.set('unsupported')
    await readNow(page)
    await expect(card).toContainText("This bot's phone is linked on its host. This page works after the move")
    await expect(card.getByRole('button')).toHaveCount(0)

    // No answer: an error whose one button only reads.
    bridge.set('down')
    await readNow(page)
    await expect(card.getByRole('alert')).toContainText('Phone unavailable.')
    await expect(card.getByRole('button')).toHaveText(['Reload'])
    await shot(page, 'phone-down-1440')
    await button(card, 'Reload').click()
    await expect(card.getByRole('button')).toHaveText(['Reload'])
    bridge.set({ state: 'stopped' })
    await button(card, 'Reload').click()
    await expect(card.getByRole('heading')).toHaveText('Stopped')

    await page.reload()
    await expect(card.getByRole('heading')).toHaveText('Stopped')
    expect(bridge.presses()).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})

it('phone: draws the code, keeps its text nowhere, and drops it on scan, cancel, leaving and time', async () => {
  const { bridge, browser, page, card, errors, logged, origin } = await openPhone()
  try {
    // By a path the type check does not follow: its job installs no packages of the site.
    const uqr = '../../site/node_modules/uqr/dist/index.mjs'
    const { encode } = (await import(uqr)) as {
      encode: (text: string, options: { border: number }) => { size: number; data: boolean[][] }
    }
    const { size, data } = encode(QR, { border: 4 })
    const expected = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`${x},${y}`] : [])))
    const drawn = async () => {
      const path = (await qrImage(page).locator('path').getAttribute('d')) ?? ''
      return [...path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((m) => `${m[1]},${m[2]}`)
    }
    const nowhere = async () => {
      const held = await page.evaluate(
        `[document.documentElement.outerHTML, document.title, location.href, JSON.stringify(history.state),
          JSON.stringify(localStorage), JSON.stringify(sessionStorage), document.cookie].join(' ')`
      )
      expect(held).not.toContain('SECRET-QR')
      expect(logged.join(' ')).not.toContain('SECRET-QR')
    }

    bridge.set(scanning())
    await signIn(page, origin, '/phone')
    await expect(qrImage(page)).toBeVisible()
    await expect(card.getByRole('heading')).toHaveText('Waiting For Scan')
    await expect(card).toContainText("On the bot's phone, open WhatsApp, Linked Devices, Link A Device.")
    await expect(card).toContainText(/This code has (60|5\d) seconds left\./)
    await expect(card.getByRole('button')).toHaveText(['Cancel'])
    await expect(qrImage(page)).toHaveAttribute('viewBox', `0 0 ${size} ${size}`)
    expect(await drawn()).toEqual(expected)
    await expect(qrImage(page).locator('rect')).toHaveAttribute('fill', '#fff')
    await expect(qrImage(page).locator('path')).toHaveAttribute('fill', '#000')
    expect((await qrImage(page).boundingBox())!.width).toBeGreaterThanOrEqual(240)
    // The countdown is outside what is announced.
    await expect(card.getByRole('status')).toHaveText('Waiting For Scan')
    await nowhere()
    await shot(page, 'phone-qr-1440')
    await axe(page)
    await page.evaluate("localStorage.setItem('tolongai-theme', 'dark')")
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()
    await expect(qrImage(page)).toBeVisible()
    const box = (await qrImage(page).boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(240)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)
    await expect(qrImage(page).locator('rect')).toHaveAttribute('fill', '#fff')
    await shot(page, 'phone-qr-390-dark')
    await axe(page)
    await page.evaluate("localStorage.setItem('tolongai-theme', 'light')")
    await page.setViewportSize({ width: 1440, height: 810 })
    await page.reload()
    await expect(qrImage(page)).toBeVisible()

    // Scanned.
    bridge.set({ state: 'connected' })
    await expect(card.getByRole('heading')).toHaveText('Connected')
    await expect(qrImage(page)).toHaveCount(0)
    await nowhere()

    // Cancelled: gone before the answer comes.
    bridge.set(scanning())
    await readNow(page)
    await expect(qrImage(page)).toBeVisible()
    let release = bridge.hold()
    await button(card, 'Cancel').click()
    await expect(qrImage(page)).toHaveCount(0)
    await expect(button(card, 'Cancel')).toBeDisabled()
    release()
    await expect(card.getByRole('heading')).toHaveText('Stopped')
    await expect(card.getByRole('heading')).toBeFocused()

    // Out of sight: gone at once, and an answer already on its way does not bring it back.
    bridge.set(scanning())
    await readNow(page)
    await expect(qrImage(page)).toBeVisible()
    release = bridge.hold()
    const asked = bridge.reads()
    await expect.poll(() => bridge.reads()).toBeGreaterThan(asked)
    await visibility(page, true)
    await expect(qrImage(page)).toHaveCount(0)
    release()
    await page.waitForTimeout(500)
    await expect(qrImage(page)).toHaveCount(0)
    await visibility(page, false)
    await expect(qrImage(page)).toBeVisible()

    // Nor does the answer to a press.
    release = bridge.hold()
    bridge.onPress(scanning())
    await button(card, 'Cancel').click()
    await visibility(page, true)
    release()
    await expect(button(card, 'Cancel')).toBeEnabled()
    await expect(qrImage(page)).toHaveCount(0)
    bridge.onPress(undefined)
    await visibility(page, false)
    await expect(qrImage(page)).toBeVisible()

    // An answer that took long has used up part of the code's time.
    bridge.set(scanning(4))
    release = bridge.hold()
    await readNow(page)
    await page.waitForTimeout(3_500)
    const drew: string[] = []
    await page.exposeFunction('drew', () => drew.push('code'))
    await page.evaluate(`new MutationObserver(() => document.querySelector('.agent-qr') && window.drew())
      .observe(document.querySelector('#workspace'), { subtree: true, childList: true })`)
    release()
    await expect(card).toContainText('A new code is coming.')
    await page.waitForTimeout(500)
    expect(drew).toEqual([])

    // Left.
    bridge.set(scanning())
    await readNow(page)
    await expect(qrImage(page)).toBeVisible()
    release = bridge.hold()
    await page.evaluate("window.dispatchEvent(new Event('pagehide'))")
    await expect(qrImage(page)).toHaveCount(0)
    release()
    await readNow(page)
    await expect(qrImage(page)).toBeVisible()
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .first()
      .getByRole('link', { name: 'Overview' })
      .click()
    await expect(page.getByText('Service Health')).toBeVisible()
    await expect(qrImage(page)).toHaveCount(0)
    await nowhere()

    // Ran out, with the same code still served: it is not drawn again.
    bridge.set(scanning(4))
    await page.getByRole('link', { name: 'WhatsApp bridge' }).click()
    await expect(qrImage(page)).toBeVisible()
    // No answer comes meanwhile: the page's own clock drops it.
    const answer = bridge.hold()
    await expect(qrImage(page)).toHaveCount(0, { timeout: 7_000 })
    await expect(card).toContainText('A new code is coming.')
    answer()
    await readNow(page)
    await expect(card).toContainText('A new code is coming.')
    await expect(qrImage(page)).toHaveCount(0)
    await shot(page, 'phone-qr-over-1440')
    bridge.set(scanning(60, QR + '-next'))
    await expect(qrImage(page)).toBeVisible()
    expect(await drawn()).not.toEqual(expected)

    // The token is refused: the code goes, and the page asks to sign in.
    await page.evaluate("localStorage.setItem('tolongai-token', 'b'.repeat(64))")
    await expect(page.getByLabel('Owner token')).toBeVisible()
    await expect(qrImage(page)).toHaveCount(0)
    await nowhere()
    expect(bridge.presses()).toEqual(['POST /link/stop', 'POST /link/stop'])
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})

it('phone: polls one at a time, rests while hidden, and never shows an older answer', async () => {
  const { bridge, browser, page, card, errors, origin } = await openPhone()
  try {
    bridge.set({ state: 'disconnected' })
    await signIn(page, origin, '/phone')
    await expect(card.getByRole('heading')).toHaveText('Connecting')
    const count = async (ms: number) => {
      const before = bridge.reads()
      await page.waitForTimeout(ms)
      return bridge.reads() - before
    }
    const fast = await count(5_000)
    expect(fast).toBeGreaterThanOrEqual(2)
    expect(fast).toBeLessThanOrEqual(3)

    // Hidden while a read is on its way: its end must not start the timer again.
    let release = bridge.hold()
    const asked = bridge.reads()
    await readNow(page)
    await expect.poll(() => bridge.reads()).toBeGreaterThan(asked)
    await visibility(page, true)
    release()
    await page.waitForTimeout(200)
    expect(await count(4_500)).toBe(0)
    await visibility(page, false)

    // Slower once nothing is about to change.
    bridge.set({ state: 'connected' })
    await expect(card.getByRole('heading')).toHaveText('Connected')
    expect(await count(5_000)).toBe(0)

    // One at a time: a read that does not come back holds the next one.
    release = bridge.hold()
    const before = bridge.reads()
    await readNow(page)
    await readNow(page)
    await page.waitForTimeout(2_500)
    expect(bridge.reads() - before).toBe(1)

    // That read began before the press and ends after it: it is thrown away.
    const free = release
    release = bridge.hold()
    bridge.onPress({ state: 'stopped' })
    await button(card, 'Stop').click()
    release()
    await page.getByRole('dialog').getByRole('button', { name: 'Stop' }).click()
    await expect(card.getByRole('heading')).toHaveText('Stopped')
    const seen: string[] = []
    await page.exposeFunction('seen', (text: string) => seen.push(text))
    await page.evaluate(`new MutationObserver(() => window.seen(document.querySelector('.agent-phone h2')?.textContent))
      .observe(document.querySelector('#workspace'), { subtree: true, childList: true, characterData: true })`)
    free()
    await page.waitForTimeout(1_000)
    await expect(card.getByRole('heading')).toHaveText('Stopped')
    expect(seen).not.toContain('Connected')
    expect(bridge.presses()).toEqual(['POST /link/stop'])
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})

it('phone: confirms stop and a refused retry, sends a double press once, and says when a press failed', async () => {
  const { bridge, browser, page, card, errors, origin } = await openPhone(390, 844)
  try {
    const dialog = page.getByRole('dialog')
    bridge.set({ state: 'connected' })
    await signIn(page, origin, '/phone')
    await expect(card.getByRole('heading')).toHaveText('Connected')
    await shot(page, 'phone-connected-390')
    await axe(page)

    // Stop, by keyboard: Cancel first, and focus returns.
    await button(card, 'Stop').focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toContainText('The bot stops answering in both groups until you press Try Again.')
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await shot(page, 'phone-stop-dialog-390')
    await axe(page)
    await page.keyboard.press('Enter')
    await expect(dialog).toHaveCount(0)
    await expect(button(card, 'Stop')).toBeFocused()
    expect(await page.evaluate('getComputedStyle(document.activeElement).outlineStyle')).not.toBe('none')
    expect(bridge.presses()).toEqual([])

    // A dialog left open over a changed state closes.
    await button(card, 'Stop').click()
    await expect(dialog).toBeVisible()
    bridge.set({ state: 'refused', reason: 'refused_403' })
    await readNow(page)
    await expect(dialog).toHaveCount(0)

    await button(card, 'Try Again').click()
    await expect(dialog).toContainText('Do not try again and again: WhatsApp can restrict the number.')
    await shot(page, 'phone-retry-dialog-390')
    await axe(page)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    expect(bridge.presses()).toEqual([])
    await button(card, 'Try Again').click()
    await dialog.getByRole('button', { name: 'Try Again' }).dblclick()
    await expect(card.getByRole('heading')).toHaveText('Connecting')
    await expect(card.getByRole('heading')).toBeFocused()
    expect(bridge.presses()).toEqual(['POST /link/start'])

    // A double click on Link sends one request, and its second click presses nothing that appears under it.
    bridge.set({ state: 'not_linked' })
    await readNow(page)
    await expect(card.getByRole('heading')).toHaveText('Not Linked')
    const release = bridge.hold()
    await button(card, 'Link').dblclick()
    await expect(button(card, 'Link')).toBeDisabled()
    release()
    await expect(card.getByRole('heading')).toHaveText('Connecting')
    expect(bridge.presses()).toEqual(['POST /link/start', 'POST /link/start'])
    bridge.set(scanning())
    await readNow(page)
    await button(card, 'Cancel').click({ clickCount: 1 })
    await expect(card.getByRole('heading')).toHaveText('Stopped')
    await button(card, 'Try Again').dispatchEvent('click', { detail: 2 })
    await page.waitForTimeout(500)
    expect(bridge.presses()).toHaveLength(3)

    // Pressed on a state that is over: nothing is sent on, and the page shows the present one.
    bridge.set({ state: 'refused', reason: 'refused_403', since: '2030-01-01T00:05:00.000Z' })
    await button(card, 'Try Again').click()
    await expect(card.getByRole('heading')).toHaveText('Refused By WhatsApp')
    bridge.set(scanning())
    await readNow(page)
    await expect(qrImage(page)).toBeVisible()
    bridge.set({ state: 'connected', since: '2030-01-01T00:06:00.000Z' })
    await button(card, 'Cancel').click()
    await expect(card.getByRole('heading')).toHaveText('Connected')
    await expect(card.getByRole('alert')).toHaveCount(0)
    expect(bridge.presses()).toHaveLength(3)
    bridge.set({ state: 'stopped' })
    await readNow(page)

    // A failed press says so, reads the true state, and is not sent again.
    bridge.onPress('fail')
    const reads = bridge.reads()
    await button(card, 'Try Again').click()
    await expect(card.getByRole('alert')).toHaveText('Not done. Try again.')
    await expect(card.getByRole('heading')).toHaveText('Stopped')
    // One read is the press's own.
    await expect.poll(() => bridge.reads()).toBeGreaterThan(reads + 1)
    await shot(page, 'phone-failed-390')
    await page.waitForTimeout(2_500)
    expect(bridge.presses()).toHaveLength(4)
    await axe(page)
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)

    // A press that worked while its answer was lost: once the state shows it, the message goes.
    bridge.set({ state: 'connected' })
    await readNow(page)
    await expect(card.getByRole('heading')).toHaveText('Connected')
    await expect(card.getByRole('alert')).toHaveCount(0)

    // No answer while a button here has the focus: it moves to Reload.
    await button(card, 'Stop').focus()
    bridge.set('down')
    await readNow(page)
    await expect(button(card, 'Reload')).toBeFocused()
    bridge.set({ state: 'stopped' })
    await button(card, 'Reload').click()
    await expect(card.getByRole('heading')).toHaveText('Stopped')

    // A press refused for its token is not sent again after signing in.
    bridge.onPress(undefined)
    await page.evaluate("localStorage.setItem('tolongai-token', 'b'.repeat(64))")
    await button(card, 'Try Again').click()
    await page.getByLabel('Owner token').fill(OWNER_TOKEN)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(card.getByRole('alert')).toHaveText('Not done. Try again.')
    await page.waitForTimeout(1_000)
    expect(bridge.presses()).toHaveLength(4)

    // Overview leads here from the bridge's health, and to System from the rest of the card.
    await page.goto(origin + '/overview')
    await expect(page.getByText('Needs Attention').or(page.getByText('Healthy', { exact: true }))).toBeVisible()
    await shot(page, 'phone-overview-390')
    await axe(page)
    await page.getByRole('link', { name: 'WhatsApp bridge' }).click()
    await expect(card.getByRole('heading')).toHaveText('Stopped')
    await page.getByRole('button', { name: 'Open navigation' }).click()
    await expect(page.getByRole('dialog').getByRole('link')).toHaveText([
      'Overview',
      'Phone',
      'Chats',
      'Characters',
      'Memory',
      'System'
    ])
    await shot(page, 'phone-menu-390')
    await page.keyboard.press('Escape')
    await page.goto(origin + '/overview')
    const ring = (await page.locator('.insight-health .readiness-ring').boundingBox())!
    await page.mouse.click(ring.x + ring.width / 2, ring.y + ring.height / 2)
    await expect(page).toHaveURL(origin + '/system/health')
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})

const MEMBERS_EXT = '1234567890123456@g.us'
const MEMBERS_INT = '12345678901234567@g.us'
const MEMBERS_NEXT = '123456789012345678@g.us'
const M_BOT = '000000000@s.whatsapp.net'
const M_BUYER = '1234567890@s.whatsapp.net'
const M_BUYER_LID = '12345678901234@lid'
const M_AGENT = '12345678901@s.whatsapp.net'
const M_STRANGER = '1234567890123@s.whatsapp.net'
const M_NEW = '12345678901234@s.whatsapp.net'
const M_DUAL = '123456789012@s.whatsapp.net'

const membersCard = (page: Page) => page.getByRole('region', { name: 'Members', exact: true })

function noSecrets(text: string) {
  expect(text).not.toContain('@')
  expect(text).not.toMatch(/\bmember-\d+\b/)
  expect(text).not.toMatch(/\bbuyer-\d+\b/)
  expect(text).not.toMatch(/\bagent-\d+\b/)
  expect(text).not.toMatch(/[0-9a-f]{32}/)
}

it('shows members, validates and edits in place, saves to config, and handles stale and failed saves', async () => {
  const initialGroups: StubBridgeGroup[] = [
    {
      id: MEMBERS_EXT,
      name: 'Buyers Group',
      people: [
        { ids: [M_BUYER, M_BUYER_LID], bot: false },
        { ids: [M_AGENT], bot: false },
        { ids: [M_STRANGER], bot: false },
        { ids: [M_BOT], bot: true }
      ]
    },
    {
      id: MEMBERS_INT,
      name: 'Staff Group',
      people: [
        { ids: [M_AGENT], bot: false },
        { ids: [M_BOT], bot: true }
      ]
    }
  ]
  const bridge = await startStubBridge({ groups: initialGroups })
  const dashboard = await startAgentDashboard({ bridgeUrl: bridge.url, withGateway: true })
  const browser = await chromium.launch()
  try {
    // Queue a stranger so WhatsApp display name is known for M_STRANGER.
    bridge.queue.push({
      unknown: true,
      chatId: MEMBERS_EXT,
      senderId: M_STRANGER,
      senderName: 'Ben Loan Officer',
      ids: [M_STRANGER]
    })

    const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))

    await signIn(page, dashboard.origin, '/chats')
    const card = membersCard(page)
    await expect(card).toContainText('Buyers Group')
    await expect(card).toContainText('Gin Tan Jia Yi')
    await expect(card).toContainText('…7890')
    await expect(card).toContainText('Not In The Group')
    await expect(card).toContainText('Ben Loan Officer')
    await expect(card).toContainText('This Bot')
    await expect(card).toContainText('stays silent')
    noSecrets(((await card.textContent()) ?? '').toLowerCase())

    // No aggressive polling of GET /groups.
    await page.waitForTimeout(400)
    const readsAfterLoad = bridge.groupReads()
    await page.waitForTimeout(2_500)
    expect(bridge.groupReads()).toBe(readsAfterLoad)

    // Bot row has no controls.
    const botRow = card.locator('.agent-member-row', { hasText: 'This Bot' })
    expect(await botRow.locator('button, input, select, textarea').count()).toBe(0)

    await card.scrollIntoViewIfNeeded()
    await shot(page, 'members-read-1440')
    await audit(page)

    // Open Edit Members by keyboard, check Remove + Undo focus, Add focus, validation.
    await card.getByRole('button', { name: 'Edit Members' }).focus()
    await page.keyboard.press('Enter')
    await shot(page, 'members-edit-1440')
    await audit(page)

    // Leaving with unsaved changes triggers beforeunload.
    const firstName = card.getByLabel('Name', { exact: true }).first()
    await firstName.fill('Gin Updated')
    let asked = ''
    page.once('dialog', (dialog) => {
      asked = dialog.type()
      void dialog.dismiss()
    })
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .first()
      .getByRole('link', { name: 'Memory' })
      .click()
    await expect.poll(() => asked).toBe('beforeunload')

    // Validation catches short name, bad address, invalid other name, and last member removed without sending PUT.
    let invalidPuts = 0
    await page.route('**/api/gateway/members', (route) => {
      invalidPuts += 1
      return route.continue()
    })
    await firstName.fill('G')
    await card.getByRole('button', { name: 'Save' }).click()
    await expect(firstName).toHaveAttribute('aria-invalid', 'true')
    const nameErrId = await firstName.getAttribute('aria-describedby')
    expect(nameErrId).toBeTruthy()
    await expect(page.locator(`#${nameErrId}`)).toContainText('2 to 80')

    await firstName.fill('Gin Tan')
    const firstAddr = card.getByLabel('What The Bot Calls Them').first()
    await firstAddr.fill('X')
    await card.getByRole('button', { name: 'Save' }).click()
    await expect(firstAddr).toHaveAttribute('aria-invalid', 'true')
    await firstAddr.fill('Gin')

    const firstOther = card.getByLabel('Other Names').first()
    await firstOther.fill('G\n')
    await card.getByRole('button', { name: 'Save' }).click()
    await expect(firstOther).toHaveAttribute('aria-invalid', 'true')
    await firstOther.fill('  Gina  \n\n  Ginny \n')

    // Remove all three members -> last member check.
    const removeButtons = card.getByRole('button', { name: 'Remove' })
    await removeButtons.first().click()
    await expect(card.getByRole('button', { name: 'Undo' }).first()).toBeFocused()
    await card.getByRole('button', { name: 'Remove' }).first().click()
    await card.getByRole('button', { name: 'Remove' }).first().click()
    await card.getByRole('button', { name: 'Save' }).click()
    await expect(card).toContainText('at least one')
    await page.waitForTimeout(200)
    expect(invalidPuts).toBe(0)
    await page.unroute('**/api/gateway/members')

    // Undo first two (leave absent banker removed), and add Ben from Not Added.
    await card.getByRole('button', { name: 'Undo' }).first().click()
    await expect(card.getByRole('button', { name: 'Remove' }).first()).toBeFocused()
    await card.getByRole('button', { name: 'Undo' }).first().click()

    await card.getByRole('button', { name: 'Add' }).click()
    await expect(card.getByLabel('Name', { exact: true }).nth(2)).toBeFocused()
    // Neither the role nor the real name is guessed. The WhatsApp name is hidden too, as another name.
    await expect(card.getByLabel('Name', { exact: true }).nth(2)).toHaveValue('')
    await expect(card.getByLabel('Other Names').nth(2)).toHaveValue('Ben Loan Officer')
    await card.getByLabel('Name', { exact: true }).nth(2).fill('Ben Lim')
    await card.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(card.getByRole('combobox', { name: 'Role' }).nth(2)).toBeFocused()
    await expect(card.getByRole('combobox', { name: 'Role' }).nth(2)).toHaveAccessibleDescription(/role/)
    // Choose Banker role via keyboard on the Radix select.
    const thirdRole = card.getByRole('combobox', { name: 'Role' }).nth(2)
    await thirdRole.focus()
    await thirdRole.press('Enter')
    await page.getByRole('option', { name: 'Banker', exact: true }).press('Enter')

    // Double press Save sends one request while disabled.
    let puts = 0
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/api/gateway/members', async (route) => {
      puts += 1
      await held
      return route.continue()
    })
    await card.getByRole('button', { name: 'Save' }).dblclick()
    await expect(card.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    release()
    await expect(card).toContainText('Saved. It counts from the next message.')
    expect(puts).toBe(1)
    await page.unroute('**/api/gateway/members')

    // Focus kept in card after save.
    await expect(card.getByRole('button', { name: 'Edit Members' })).toBeFocused()
    await expect(card).not.toContainText('stays silent')
    await expect(card).not.toContainText('Not In The Group')
    await expect(card).not.toContainText('Not Added')

    // Verify real config file on disk, including dropped blank lines and preserved roles.
    const saved = loadGroupConfig(dashboard.configFile).groups[0]!
    expect(saved.members.map((m) => ({ role: m.role, names: m.names, address: m.address }))).toEqual([
      { role: 'buyer', names: ['Gin Tan', 'Gina', 'Ginny'], address: 'Gin' },
      { role: 'agent', names: ['Nurul Aina'], address: undefined },
      { role: 'banker', names: ['Ben Lim', 'Ben Loan Officer'], address: undefined }
    ])

    expect(saved.members.map((m) => [m.key, m.ids])).toEqual([
      ['buyer-1', [M_BUYER, M_BUYER_LID]],
      ['agent-2', [M_AGENT]],
      ['member-1', [M_STRANGER]]
    ])

    // Reload shows what the server holds.
    await page.reload()
    await expect(membersCard(page)).toContainText('Ben Lim')
    await expect(membersCard(page)).toContainText('Gin')

    // 409 stale_revision keeps draft, loads latest list, never overwrites in silence.
    await membersCard(page).getByRole('button', { name: 'Edit Members' }).click()
    await membersCard(page).getByLabel('Name', { exact: true }).first().fill('My Draft Name')
    const latestRoster = (await (
      await fetch(`${dashboard.origin}/api/gateway/roster?chat=external`, {
        headers: { 'x-tolongai-token': OWNER_TOKEN }
      })
    ).json()) as { revision: string }
    const outOfBand = await fetch(`${dashboard.origin}/api/gateway/members`, {
      method: 'PUT',
      headers: { 'x-tolongai-token': OWNER_TOKEN, 'content-type': 'application/json' },
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: latestRoster.revision,
        members: [
          { key: saved.members[0]!.key, role: 'buyer', names: ['Elsewhere Name'], address: 'Gin' },
          { key: saved.members[1]!.key, role: 'agent', names: ['Nurul Aina'] },
          { key: saved.members[2]!.key, role: 'banker', names: ['Ben Lim'] }
        ]
      })
    })
    expect(outOfBand.status).toBe(200)

    await membersCard(page).getByRole('button', { name: 'Save' }).click()
    await expect(membersCard(page)).toContainText('changed elsewhere')
    await expect(membersCard(page)).toContainText('Elsewhere Name')
    await expect(membersCard(page).getByLabel('Name', { exact: true }).first()).toHaveValue('My Draft Name')
    expect(loadGroupConfig(dashboard.configFile).groups[0]!.members[0]!.names[0]).toBe('Elsewhere Name')

    // 502 not_saved keeps draft.
    await page.route('**/api/gateway/members', (route) => route.fulfill({ status: 502, json: { error: 'not_saved' } }))
    await membersCard(page).getByRole('button', { name: 'Save' }).click()
    await expect(membersCard(page)).toContainText('Not saved. Try again.')
    await expect(membersCard(page).getByLabel('Name', { exact: true }).first()).toHaveValue('My Draft Name')
    await page.unroute('**/api/gateway/members')

    // Internal scope shows Role as plain text Agent only.
    page.once('dialog', (dialog) => void dialog.accept())
    await page.getByRole('group', { name: 'Scope' }).first().getByRole('button', { name: 'Internal' }).click()
    await expect(membersCard(page)).toContainText('Staff Group')
    await membersCard(page).getByRole('button', { name: 'Edit Members' }).click()
    await expect(membersCard(page).getByRole('combobox', { name: 'Role' })).toHaveCount(0)
    await expect(membersCard(page).locator('.agent-member-static-role')).toHaveText('Agent')
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})

it('changes a scope group in two steps, handles failures, and keeps dual-role person separate', async () => {
  const bridge = await startStubBridge({
    groups: [
      {
        id: MEMBERS_EXT,
        name: 'Old Buyers',
        people: [
          { ids: [M_DUAL], bot: false },
          { ids: [M_AGENT], bot: false },
          { ids: [M_BOT], bot: true }
        ]
      },
      {
        id: MEMBERS_INT,
        name: 'Staff Group',
        people: [
          { ids: [M_DUAL], bot: false },
          { ids: [M_AGENT], bot: false },
          { ids: [M_BOT], bot: true }
        ]
      },
      {
        id: MEMBERS_NEXT,
        name: 'Next Buyers',
        people: [
          { ids: [M_AGENT], bot: false },
          { ids: [M_NEW], bot: false },
          { ids: [M_BOT], bot: true }
        ]
      }
    ]
  })
  const dashboard = await startAgentDashboard({
    bridgeUrl: bridge.url,
    withGateway: true,
    groups: [
      {
        id: MEMBERS_EXT,
        scope: 'external',
        bookingId: 'BK-9009',
        chat: 'external',
        child: 'http://127.0.0.1:9',
        childApi: 'http://127.0.0.1:9',
        members: [
          { key: 'buyer-1', role: 'buyer', ids: [M_DUAL], names: ['Pat Buyer'], address: 'Pat' },
          { key: 'agent-2', role: 'agent', ids: [M_AGENT], names: ['Nurul Aina'] }
        ]
      },
      {
        id: MEMBERS_INT,
        scope: 'internal',
        profileId: 'sales-nurul-aina',
        chat: 'internal',
        child: 'http://127.0.0.1:9',
        childApi: 'http://127.0.0.1:9',
        members: [
          { key: 'agent-1', role: 'agent', ids: [M_DUAL], names: ['Pat Staff'], address: 'Pat' },
          { key: 'agent-2', role: 'agent', ids: [M_AGENT], names: ['Nurul Aina'] }
        ]
      }
    ]
  })
  const browser = await chromium.launch()
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage()
    await signIn(page, dashboard.origin, '/chats')
    const card = membersCard(page)
    await expect(card).toContainText('Pat Buyer')

    // Edit Pat Buyer in External -> Internal Pat Staff stays untouched.
    await card.getByRole('button', { name: 'Edit Members' }).click()
    await card.getByLabel('Name', { exact: true }).first().fill('Pat Buyer Two')
    await card.getByRole('button', { name: 'Save' }).click()
    await expect(card).toContainText('Saved. It counts from the next message.')
    const afterDualEdit = loadGroupConfig(dashboard.configFile).groups
    expect(afterDualEdit[0]!.members[0]!.names).toEqual(['Pat Buyer Two'])
    expect(afterDualEdit[1]!.members[0]!.names).toEqual(['Pat Staff'])

    // Open Change Group dialog, check Step 1 marks In Use and disables Internal's group.
    const trigger = card.getByRole('button', { name: 'Change Group' })
    await trigger.focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: /Old Buyers/ })).toBeDisabled()
    await expect(dialog.getByRole('button', { name: /Old Buyers/ })).toContainText('In Use')
    await expect(dialog.getByRole('button', { name: /Staff Group/ })).toBeDisabled()
    await expect(dialog.getByRole('button', { name: /Staff Group/ })).toContainText('Used By Internal')
    await shot(page, 'members-switch-step1-1440')
    await audit(page)

    // Cancel returns focus to Change Group trigger.
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toBeFocused()

    // Step 2: existing member Nurul Aina is pre-filled, M_NEW is left out to Add.
    await trigger.click()
    await dialog.getByRole('button', { name: /Next Buyers/ }).click()
    await expect(dialog.getByLabel('Name', { exact: true }).first()).toHaveValue('Nurul Aina')
    await expect(dialog).toContainText('forgets this group')
    await expect(dialog).toContainText('starts muted')
    await expect(dialog).toContainText('This Bot')
    await dialog.getByRole('button', { name: 'Add' }).click()
    await dialog.getByLabel('Name', { exact: true }).nth(1).fill('New Buyer')
    await dialog.getByRole('combobox', { name: 'Role' }).nth(1).click()
    await page.getByRole('option', { name: 'Buyer', exact: true }).click()
    await shot(page, 'members-switch-step2-1440')
    await audit(page)

    // not_cleared error keeps dialog open with exact message.
    await page.route('**/api/gateway/group', (route) => route.fulfill({ status: 502, json: { error: 'not_cleared' } }))
    await dialog.getByRole('button', { name: 'Change Group' }).click()
    await expect(dialog).toContainText('Nothing was changed. Try again.')
    await page.unroute('**/api/gateway/group')

    // not_saved error keeps dialog open with exact message.
    await page.route('**/api/gateway/group', (route) => route.fulfill({ status: 502, json: { error: 'not_saved' } }))
    await dialog.getByRole('button', { name: 'Change Group' }).click()
    await expect(dialog).toContainText('Not saved. The bot is muted and has forgotten this chat. Try again.')
    await page.unroute('**/api/gateway/group')

    // Successful switch saves new group id, members, and mutes the group.
    await dialog.getByRole('button', { name: 'Change Group' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(card).toContainText('Next Buyers')
    await expect(card).toContainText('New Buyer')
    const extMute = page
      .getByRole('region', { name: 'External group' })
      .getByRole('switch', { name: 'Mute', exact: true })
    await expect(extMute).toHaveAttribute('aria-checked', 'true')
    await expect(extMute).toBeInViewport()

    const switchedConfig = loadGroupConfig(dashboard.configFile).groups[0]!
    expect(switchedConfig.id).toBe(MEMBERS_NEXT)
    expect(switchedConfig.members.map((m) => m.names[0])).toEqual(['Nurul Aina', 'New Buyer'])
    expect(dashboard.state.muted(MEMBERS_NEXT)).toBe(true)
  } finally {
    await browser.close()
  }
})

it('members: settles lost answers, late answers and lists that moved on', async () => {
  const people = (...ids: string[]) => [...ids.map((id) => ({ ids: [id], bot: false })), { ids: [M_BOT], bot: true }]
  const bridge = await startStubBridge({
    groups: [
      { id: MEMBERS_EXT, name: 'Old Buyers', people: people(M_BUYER, M_AGENT, M_STRANGER) },
      { id: MEMBERS_INT, name: 'Staff Group', people: people(M_AGENT) },
      { id: MEMBERS_NEXT, name: 'Next Buyers', people: people(M_AGENT, M_NEW) },
      { id: '1234567890123456789@g.us', name: 'Slow Buyers', people: people(M_BUYER) }
    ]
  })
  const dashboard = await startAgentDashboard({ bridgeUrl: bridge.url, withGateway: true })
  const stored = () => loadGroupConfig(dashboard.configFile).groups[0]!
  const api = async (path: string, body?: unknown) =>
    (await (
      await fetch(`${dashboard.origin}/api/gateway/${path}`, {
        ...(body ? { method: 'PUT', body: JSON.stringify(body) } : {}),
        headers: { 'x-tolongai-token': OWNER_TOKEN, 'content-type': 'application/json' }
      })
    ).json()) as { revision: string; people: { handle: string; memberKey: string | null; bot: boolean }[] }
  const browser = await chromium.launch()
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage()
    await signIn(page, dashboard.origin, '/chats')
    const card = membersCard(page)
    const names = card.getByLabel('Name', { exact: true })
    await expect(card).toContainText('Old Buyers')

    // The save lands and its answer is lost. The page reads the list and says what is true.
    await card.getByRole('button', { name: 'Edit Members' }).click()
    await names.first().fill('Gin Lost')
    // The banker of the fixture is not in this group, and has no name.
    await names.nth(2).fill('Old Banker')
    await page.route('**/api/gateway/members', async (route) => {
      await route.fetch()
      await route.abort()
    })
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let reads = 0
    await page.route('**/api/gateway/roster?chat=external', async (route) => {
      if (++reads > 1) await held
      await route.continue()
    })
    await card.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(card).toContainText('Saved. It counts from the next message.')
    // The rows on screen are still the old ones: no edit starts from them.
    await expect(card.getByRole('button', { name: 'Edit Members' })).toBeDisabled()
    release()
    await expect(card).toContainText('Gin Lost')
    await expect(card.getByRole('button', { name: 'Edit Members' })).toBeFocused()
    await page.unroute('**/api/gateway/members')
    await page.unroute('**/api/gateway/roster?chat=external')

    // No answer and nothing saved: the draft stays.
    await card.getByRole('button', { name: 'Edit Members' }).click()
    await names.first().fill('Gin Mine')
    await page.route('**/api/gateway/members', (route) => route.abort())
    await card.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(card).toContainText('Not saved. Try again.')
    await expect(names.first()).toHaveValue('Gin Mine')
    await page.unroute('**/api/gateway/members')

    // Meanwhile someone is added elsewhere. The first save is refused, and the second keeps both changes.
    const now = await api('roster?chat=external')
    const kept = stored().members.map(({ key, role, names }) => ({ key, role, names }))
    const found = now.people.find((person) => !person.bot && !person.memberKey)!
    await api('members', {
      chat: 'external',
      expectedRevision: now.revision,
      members: [...kept, { handle: found.handle, role: 'solicitor', names: ['Mei Wong'] }]
    })
    await card.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(card).toContainText('changed elsewhere')
    await expect(names).toHaveCount(4)
    await expect(names.nth(3)).toHaveValue('Mei Wong')
    await card.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(card).toContainText('Saved. It counts from the next message.')
    expect(stored().members.map((m) => [m.key, m.names[0]])).toEqual([
      ['buyer-1', 'Gin Mine'],
      ['agent-2', 'Nurul Aina'],
      ['banker-3', 'Old Banker'],
      ['member-1', 'Mei Wong']
    ])

    // One group is picked, then another. The first answer comes last and is not shown.
    const groups = (await api('found')) as unknown as { groups: { handle: string; name: string }[] }
    const slow = groups.groups.find((group) => group.name === 'Slow Buyers')!.handle
    let late!: () => void
    const answered = new Promise<void>((resolve) => {
      late = resolve
    })
    await page.route(`**/api/gateway/roster?chat=external&group=${slow}`, async (route) => {
      await answered
      await route.continue()
    })
    const dialog = page.getByRole('dialog')
    await card.getByRole('button', { name: 'Change Group' }).click()
    await dialog.getByRole('button', { name: /Slow Buyers/ }).click()
    await dialog.getByRole('button', { name: 'Back' }).click()
    await dialog.getByRole('button', { name: /Next Buyers/ }).click()
    const inDialog = dialog.getByLabel('Name', { exact: true })
    await expect(inDialog).toHaveCount(1)
    const lateAnswer = page.waitForResponse((response) => response.url().includes(slow))
    late()
    await lateAnswer
    await page.waitForTimeout(100)
    await expect(inDialog.first()).toHaveValue('Nurul Aina')
    await expect(dialog).toContainText('Next Buyers')

    // What was entered is not dropped by Esc, a click beside the dialog, or Back and the same group.
    await inDialog.first().fill('Aina Binti Demo')
    await inDialog.first().press('Escape')
    await expect(dialog).toContainText('Press Cancel to drop')
    await page.mouse.click(5, 5)
    await expect(inDialog.first()).toHaveValue('Aina Binti Demo')
    await dialog.getByRole('button', { name: 'Back' }).click()
    await dialog.getByRole('button', { name: /Next Buyers/ }).click()
    await expect(inDialog.first()).toHaveValue('Aina Binti Demo')
    await dialog.getByRole('button', { name: 'Back' }).click()
    await page.keyboard.press('Escape')
    await expect(dialog).toContainText('Press Cancel to drop')
    await dialog.getByRole('button', { name: /Next Buyers/ }).click()
    await inDialog.first().fill('🏠')
    await dialog.getByRole('button', { name: 'Change Group' }).click()
    await expect(inDialog.first()).toHaveAccessibleDescription(/letter/)
    await inDialog.first().fill('Aina Binti Demo')

    // Refused: the dialog stays, and so does the focus.
    await page.route('**/api/gateway/group', (route) => route.fulfill({ status: 502, json: { error: 'not_cleared' } }))
    await dialog.getByRole('button', { name: 'Change Group' }).click()
    await expect(dialog).toContainText('Nothing was changed')
    await expect(dialog.getByRole('button', { name: 'Change Group' })).toBeFocused()
    await page.unroute('**/api/gateway/group')

    // The change is made and its answer is lost.
    await page.route('**/api/gateway/group', async (route) => {
      await route.fetch()
      await route.abort()
    })
    await dialog.getByRole('button', { name: 'Change Group' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(card).toContainText('Next Buyers')
    expect(stored().id).toBe(MEMBERS_NEXT)
    expect(stored().members.map((m) => [m.key, m.names[0]])).toEqual([['agent-2', 'Aina Binti Demo']])
    await page.unroute('**/api/gateway/group')

    // Another tab makes the same change with another person of the same name: the entries go on in the card.
    await card.getByRole('button', { name: 'Change Group' }).click()
    await dialog.getByRole('button', { name: /Old Buyers/ }).click()
    await inDialog.first().fill('Aina Mine')
    await dialog.getByRole('button', { name: 'Add' }).first().click()
    await inDialog.nth(1).fill('Same Name')
    await dialog.getByLabel('Other Names').nth(1).fill('')
    await dialog.getByRole('combobox', { name: 'Role' }).nth(1).click()
    await page.getByRole('option', { name: 'Buyer', exact: true }).click()
    const old = groups.groups.find((group) => group.name === 'Old Buyers')!.handle
    const before = await api(`roster?chat=external&group=${old}`)
    const twin = before.people.filter((person) => !person.bot && !person.memberKey)[1]!
    await api('group', {
      chat: 'external',
      expectedRevision: before.revision,
      group: old,
      members: [
        { key: 'agent-2', role: 'agent', names: ['Aina Mine'] },
        { handle: twin.handle, role: 'buyer', names: ['Same Name'] }
      ]
    })
    await dialog.getByRole('button', { name: 'Change Group' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(card).toContainText('changed elsewhere')
    await expect(names).toHaveCount(3)
    await expect(names.first()).toHaveValue('Aina Mine')
    await expect(names.nth(2)).toHaveValue('Same Name')

    // The owner stays with the unsaved edit, so the next load is still this group.
    page.once('dialog', (ask) => void ask.dismiss())
    await page.getByRole('group', { name: 'Scope' }).first().getByRole('button', { name: 'Internal' }).click()
    await expect(names.first()).toHaveValue('Aina Mine')
    page.once('dialog', (ask) => void ask.accept())
    await page.reload()
    await expect(card).toContainText('Old Buyers')
  } finally {
    await browser.close()
  }
})

it('handles unsupported bridge, 502 load failure, scope switch race, and 12 people with 80-char names', async () => {
  // 1. Unsupported bridge: read-only from gateway/groups, no buttons.
  const oldBridge = await startStubBridge({ groups: 'unsupported' })
  const oldDash = await startAgentDashboard({ bridgeUrl: oldBridge.url })
  const browser = await chromium.launch()
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage()
    await signIn(page, oldDash.origin, '/chats')
    const card = membersCard(page)
    await expect(card).toContainText('Members can be changed here after the move to the new setup.')
    await expect(card).toContainText('Gin Tan Jia Yi')
    expect(await card.getByRole('button').count()).toBe(0)
    await card.scrollIntoViewIfNeeded()
    await shot(page, 'members-unsupported-1440')

    // 2. 502 load failure shows Try Again and recovers.
    oldBridge.setGroups('down')
    await page.reload()
    await expect(membersCard(page)).toContainText('Members unavailable.')
    await membersCard(page).getByRole('button', { name: 'Try Again' }).click()
    await expect(membersCard(page)).toContainText('Members unavailable.')

    // 3. Scope switch waits for running member save and stays if it fails.
    const longName = 'A'.repeat(80)
    const twelvePeople = Array.from({ length: 12 }, (_, i) => ({
      ids: [`100000000${String(i).padStart(2, '0')}@s.whatsapp.net`],
      bot: false
    }))
    const bigBridge = await startStubBridge({
      groups: [
        { id: MEMBERS_EXT, name: 'Big Group', people: [...twelvePeople, { ids: [M_BOT], bot: true }] },
        {
          id: MEMBERS_INT,
          name: 'Staff Group',
          people: [
            { ids: [M_AGENT], bot: false },
            { ids: [M_BOT], bot: true }
          ]
        }
      ]
    })
    const bigDash = await startAgentDashboard({
      bridgeUrl: bigBridge.url,
      withGateway: true,
      groups: [
        {
          id: MEMBERS_EXT,
          scope: 'external',
          bookingId: 'BK-9009',
          chat: 'external',
          child: 'http://127.0.0.1:9',
          childApi: 'http://127.0.0.1:9',
          members: [{ role: 'buyer', ids: [twelvePeople[0]!.ids[0]!], names: [longName], address: 'B'.repeat(40) }]
        },
        {
          id: MEMBERS_INT,
          scope: 'internal',
          profileId: 'sales-nurul-aina',
          chat: 'internal',
          child: 'http://127.0.0.1:9',
          childApi: 'http://127.0.0.1:9',
          members: [{ role: 'agent', ids: [M_AGENT], names: ['Nurul Aina'] }]
        }
      ]
    })

    const mobile = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
    await signIn(mobile, bigDash.origin, '/chats')
    const mCard = membersCard(mobile)
    await expect(mCard).toContainText('Big Group')
    await expect(mCard).toContainText(longName)
    expect(await mobile.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)
    await mCard.scrollIntoViewIfNeeded()
    await shot(mobile, 'members-390-long')
    await audit(mobile)

    await mobile.setViewportSize({ width: 1440, height: 810 })
    expect(await mobile.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(1440)
    await mCard.scrollIntoViewIfNeeded()
    await shot(mobile, 'members-1440-long')

    // Race: slow failed save holds Scope switch and keeps page on External.
    await mCard.getByRole('button', { name: 'Edit Members' }).click()
    let releaseFail!: () => void
    const failHeld = new Promise<void>((resolve) => {
      releaseFail = resolve
    })
    await mobile.route('**/api/gateway/members', async (route) => {
      await failHeld
      return route.fulfill({ status: 502, json: { error: 'not_saved' } })
    })
    await mCard.getByRole('button', { name: 'Save' }).click()
    const internalBtn = mobile.getByRole('group', { name: 'Scope' }).first().getByRole('button', { name: 'Internal' })
    await internalBtn.click()
    releaseFail()
    await expect(mCard).toContainText('Not saved. Try again.')
    await expect(internalBtn).toHaveAttribute('aria-pressed', 'false')
    await mobile.unroute('**/api/gateway/members')
    expect(loadGroupConfig(bigDash.configFile).groups[0]!.members[0]!.names[0]).toBe(longName)

    // Slow successful save: Scope switch waits, then switches to Internal.
    const sentChats: string[] = []
    let releaseOk!: () => void
    const okHeld = new Promise<void>((resolve) => {
      releaseOk = resolve
    })
    await mobile.route('**/api/gateway/members', async (route) => {
      sentChats.push((route.request().postDataJSON() as { chat: string }).chat)
      await okHeld
      return route.continue()
    })
    await mCard.getByLabel('Name', { exact: true }).first().fill('Short Name')
    await mCard.getByRole('button', { name: 'Save' }).click()
    await internalBtn.click()
    releaseOk()
    await expect(internalBtn).toHaveAttribute('aria-pressed', 'true')
    expect(sentChats).toEqual(['external'])
    expect(loadGroupConfig(bigDash.configFile).groups[0]!.members[0]!.names[0]).toBe('Short Name')
    expect(loadGroupConfig(bigDash.configFile).groups[1]!.members[0]!.names[0]).toBe('Nurul Aina')
  } finally {
    await browser.close()
  }
})

it('setup: signs in with a one-use link, shows empty state, picks both groups and passes axe at 1440 and 390 px', async () => {
  const bridgeGroups: StubBridgeGroup[] = [
    {
      id: '1234567890123456@g.us',
      name: 'Buyers Room',
      people: [
        { ids: ['1234567890@s.whatsapp.net'], bot: false },
        { ids: ['12345678901@s.whatsapp.net'], bot: false },
        { ids: ['123456789@s.whatsapp.net'], bot: true }
      ]
    },
    {
      id: '12345678901234567@g.us',
      name: 'Staff Room',
      people: [
        { ids: ['12345678901@s.whatsapp.net'], bot: false },
        { ids: ['123456789@s.whatsapp.net'], bot: true }
      ]
    }
  ]
  const bridge = await startStubBridge({ groups: bridgeGroups })
  bridge.set({ state: 'not_linked' })
  const dash = await startAgentDashboard({
    bridgeUrl: bridge.url,
    withGateway: true,
    setup: [
      {
        scope: 'external',
        bookingId: 'BK-9009',
        chat: 'external',
        child: 'http://127.0.0.1:9',
        childApi: 'http://127.0.0.1:9'
      },
      {
        scope: 'internal',
        profileId: 'sales-nurul-aina',
        chat: 'internal',
        child: 'http://127.0.0.1:9',
        childApi: 'http://127.0.0.1:9'
      }
    ]
  })
  const axeTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
  const checkAxe = async (page: Page, selector: string) => {
    const audit = await new AxeBuilder({ page }).include(selector).withTags(axeTags).analyze()
    expect(audit.violations.map((row) => `${row.id}: ${row.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual(
      []
    )
  }

  const browser = await chromium.launch()
  try {
    // 1. One-use sign-in link: hash stripped at once, token stored, opens Overview.
    const validCode = createLoginCode(dash.loginFile)
    const context = await browser.newContext({ viewport: { width: 1440, height: 810 } })
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))

    await page.goto(`${dash.origin}/#code=${validCode}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible()
    expect(page.url()).toBe(`${dash.origin}/overview`)
    expect(await page.evaluate(() => localStorage.getItem('tolongai-token'))).toBe(OWNER_TOKEN)
    expect(await page.evaluate('location.hash')).toBe('')

    // Overview empty state: shows all three missing items at 1440 and 390 px.
    const missingCard = page.getByRole('region', { name: 'Still Missing' })
    await expect(missingCard.getByRole('link', { name: 'Link Phone' })).toBeVisible()
    await expect(missingCard.getByRole('link', { name: 'Choose External Group' })).toBeVisible()
    await expect(missingCard.getByRole('link', { name: 'Choose Internal Group' })).toBeVisible()
    await checkAxe(page, '.agent-board')
    await shot(page, 'setup-overview-1440')

    await page.setViewportSize({ width: 390, height: 844 })
    await expect(missingCard).toBeVisible()
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)
    await checkAxe(page, '.agent-board')
    await page.setViewportSize({ width: 1440, height: 810 })

    // Chats empty state: Members card says "No group yet." with Choose Group button only.
    await missingCard.getByRole('link', { name: 'Choose External Group' }).click()
    const members = page.getByRole('region', { name: 'Members' })
    await expect(members).toContainText('No group yet.')
    await expect(members.getByRole('button', { name: 'Choose Group' })).toBeVisible()
    await expect(members.getByRole('button', { name: 'Edit Members' })).toBeHidden()
    const extCard = page.getByRole('region', { name: 'External group' })
    await expect(extCard.getByRole('switch', { name: 'Mute' })).toBeHidden()
    await checkAxe(page, '.agent-chats-page')
    await shot(page, 'setup-chats-1440')

    await page.setViewportSize({ width: 390, height: 844 })
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)
    await checkAxe(page, '.agent-chats-page')
    await page.setViewportSize({ width: 1440, height: 810 })

    // First pick for External group.
    bridge.set({ state: 'connected' })
    await members.getByRole('button', { name: 'Choose Group' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: 'Choose Group' })).toBeVisible()
    await dialog.getByRole('button', { name: /Buyers Room/ }).click()
    await dialog.getByRole('button', { name: 'Add' }).first().click()
    await dialog.getByRole('combobox', { name: 'Role' }).click()
    await page.getByRole('option', { name: 'Buyer' }).click()
    await dialog.getByLabel('Name', { exact: true }).fill('Gin Tan')
    await dialog.getByRole('button', { name: 'Choose Group' }).click()
    await expect(dialog).toBeHidden()
    await expect(members).toContainText('Buyers Room')
    await expect(extCard.getByRole('switch', { name: 'Mute', exact: true })).toHaveAttribute('aria-checked', 'false')

    // Overview now lists only Internal group.
    await page.goto(`${dash.origin}/overview`)
    await expect(missingCard.getByRole('link', { name: 'Choose Internal Group' })).toBeVisible()
    await expect(missingCard.getByRole('link', { name: 'Choose External Group' })).toBeHidden()
    await expect(missingCard.getByRole('link', { name: 'Link Phone' })).toBeHidden()

    // First pick for Internal group: completes setup, card disappears from Overview.
    await missingCard.getByRole('link', { name: 'Choose Internal Group' }).click()
    await expect(members).toContainText('No group yet.')
    await members.getByRole('button', { name: 'Choose Group' }).click()
    await dialog.getByRole('button', { name: /Staff Room/ }).click()
    await dialog.getByRole('button', { name: 'Add' }).first().click()
    await dialog.getByLabel('Name', { exact: true }).fill('Nurul Aina')
    await dialog.getByRole('button', { name: 'Choose Group' }).click()
    await expect(dialog).toBeHidden()
    await expect(
      page.getByRole('region', { name: 'Internal group' }).getByRole('switch', { name: 'Mute', exact: true })
    ).toHaveAttribute('aria-checked', 'false')

    await page.goto(`${dash.origin}/overview`)
    await expect(page.getByText('Healthy', { exact: false })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Still Missing' })).toBeHidden()

    // 2. Refused (already-used) sign-in link shows normal sign-in with short message.
    const freshCtx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const freshPage = await freshCtx.newPage()
    await freshPage.goto(`${dash.origin}/#code=${validCode}`)
    await expect(freshPage.getByText('Sign-in link refused.')).toBeVisible()
    expect(freshPage.url()).toBe(`${dash.origin}/overview`)
    expect(await freshPage.evaluate('location.hash')).toBe('')
    await checkAxe(freshPage, 'body')
    await shot(freshPage, 'setup-refused-390')
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
})

/** A line under or over something, inside a card. A box with a border all round is a control or a notice, not a line. */
const DIVIDERS = `Array.from(document.querySelectorAll('#workspace *'))
  .filter((el) => el.getClientRects().length > 0)
  .filter((el) => {
    const css = getComputedStyle(el)
    const on = (side) => css['border' + side + 'Style'] !== 'none' && parseFloat(css['border' + side + 'Width']) > 0
    const lines = ['Top', 'Bottom'].filter(on).length
    return el.tagName === 'HR' || (lines > 0 && !on('Left') && !on('Right'))
  })
  .map((el) => el.tagName + '.' + el.className)`

it.each([
  [1440, 'light'],
  [1440, 'dark'],
  [390, 'light'],
  [390, 'dark']
] as const)(
  'lays every page out at %i px, %s, with no divider line and no sideways scroll, and passes axe',
  async (width, theme) => {
    const stub = await startAgentBookingsStub()
    const bridge = await startStubBridge({
      groups: [
        {
          id: MEMBERS_EXT,
          name: 'Buyers Group',
          people: [
            { ids: [M_BUYER, M_BUYER_LID], bot: false },
            { ids: [M_AGENT], bot: false },
            { ids: [M_STRANGER], bot: false },
            { ids: [M_BOT], bot: true }
          ]
        }
      ]
    })
    bridge.set({ state: 'connected' })
    const dashboard = await startAgentDashboard({ mortarUrl: stub.url, bridgeUrl: bridge.url, withGateway: true })
    const pages = [
      ['overview', 'Healthy', 'Connected', 'BK-9009', 'Nurul Aina', 'inbound message'],
      ['phone', 'Replies On', 'Connected'],
      ['chats', 'Gin Tan'],
      ['chats#replies', 'Tools Per Message'],
      ['chats#commands', '/mute'],
      ['chats#bookings', 'BK-9009'],
      ['chats#locked', 'expressions'],
      ['characters', 'Core Identity'],
      ['memory', 'External Group'],
      ['system', 'Ready'],
      ['system/settings', 'Tool limits']
    ] as const
    const browser = await chromium.launch()
    try {
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage()
      await signIn(page, dashboard.origin, '/overview')
      await page.setViewportSize({ width, height: width === 390 ? 844 : 810 })
      await page.evaluate(`localStorage.setItem('tolongai-theme', '${theme}')`)
      for (const [path, ...loaded] of pages) {
        await page.goto('about:blank')
        await page.goto(`${dashboard.origin}/${path}`)
        for (const text of loaded)
          await expect(
            page.locator('#workspace').getByText(text, { exact: false }).filter({ visible: true }).first()
          ).toBeVisible()
        expect(await page.evaluate(DIVIDERS), `${path} at ${width}`).toEqual([])
        // The workspace scrolls, not the document.
        expect(
          await page.evaluate(
            "document.querySelector('#workspace').scrollWidth - document.querySelector('#workspace').clientWidth"
          )
        ).toBe(0)
        await audit(page)
        await shot(page, `layout-${path.replace(/[/#]/g, '-')}-${width}-${theme}`)
      }
    } finally {
      await browser.close()
    }
  }
)
