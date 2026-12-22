import { mkdirSync } from 'node:fs'
import { chromium, expect, type Page } from 'playwright/test'
import { it } from 'vitest'
import { OWNER_TOKEN, startAgentDashboard } from '../support/agent-dashboard.js'

// The dashboard of the two Mortar children, through the gateway's own server and the built site.

const shots = process.env['AGENT_SHOTS']
async function shot(page: Page, name: string) {
  if (!shots) return
  mkdirSync(shots, { recursive: true })
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${shots}/${name}.png` })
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
