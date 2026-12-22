import { mkdirSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { OWNER_TOKEN, startAgentDashboard } from '../support/agent-dashboard.js'
import { tmpDir } from '../support/tmp.js'

const auth = { 'x-tolongai-token': OWNER_TOKEN }
const json = { ...auth, 'content-type': 'application/json' }

async function memory(origin: string, scope: string): Promise<string> {
  const { chats } = (await (await fetch(`${origin}/api/${scope}/chats`, { headers: auth })).json()) as {
    chats: { chatId: string; waId: string }[]
  }
  const id = chats.find((chat) => chat.waId === scope)?.chatId
  return (await fetch(`${origin}/api/${scope}/memory?chat=${id}`, { headers: auth })).text()
}

describe('the agent dashboard', () => {
  it('answers nothing without the owner token, from another site or under another host name', async () => {
    const { origin } = await startAgentDashboard()
    for (const path of ['gateway/groups', 'gateway/services', 'external/memory?chat=x', 'internal/chats']) {
      expect((await fetch(`${origin}/api/${path}`)).status).toBe(401)
      expect((await fetch(`${origin}/api/${path}`, { headers: { 'x-tolongai-token': 'b'.repeat(64) } })).status).toBe(
        401
      )
    }
    const foreign = { ...json, origin: 'https://other.example' }
    expect((await fetch(`${origin}/api/gateway/forget`, { method: 'POST', headers: foreign, body: '{}' })).status).toBe(
      403
    )
    const status = await new Promise((resolve) => {
      request(`${origin}/api/gateway/groups`, { headers: { ...auth, host: 'rebound.example:80' } }, (res) =>
        resolve(res.statusCode)
      ).end()
    })
    expect(status).toBe(403)
  })

  it('shows members by role with the last 4 digits only', async () => {
    const { origin } = await startAgentDashboard()
    const text = await (await fetch(`${origin}/api/gateway/groups`, { headers: auth })).text()
    expect(text).toContain('"about":"BK-9009"')
    expect(text).toContain('"ids":["…7890","…1234"]')
    expect(text).not.toMatch(/\d{5}/)
    expect(text).not.toContain('@')
  })

  it('reads each child apart and forgets one chat only', async () => {
    const { origin, config, state } = await startAgentDashboard()
    state.forModel(config.groups[0]!.id, 'Puan Salmah asked', [])
    expect(await memory(origin, 'external')).toContain('which papers are missing')
    expect(await memory(origin, 'internal')).not.toContain('which papers are missing')
    const body = JSON.stringify({ chat: 'external' })
    const forget = await fetch(`${origin}/api/gateway/forget`, { method: 'POST', headers: json, body })
    expect(await forget.json()).toEqual({ cleared: true })
    expect(JSON.parse(await memory(origin, 'external'))).toEqual({ items: [], messages: [] })
    expect(await memory(origin, 'internal')).toContain('What needs me today?')
    expect(state.restoreNames(config.groups[0]!.id, '[NAME_1]')).toBeUndefined()
  })

  it('switches a command for one group', async () => {
    const { origin, config, state } = await startAgentDashboard()
    const body = JSON.stringify({ chat: 'external', command: 'mute', on: false })
    await fetch(`${origin}/api/gateway/command`, { method: 'POST', headers: json, body })
    expect(state.enabled(config.groups[0]!.id, 'mute')).toBe(false)
    expect(state.enabled(config.groups[1]!.id, 'mute')).toBe(true)
  })

  it('passes on only the listed reads of a child', async () => {
    const { origin } = await startAgentDashboard()
    const status = async (path: string, method = 'GET') =>
      (
        await fetch(`${origin}/api/external/${path}`, {
          method,
          headers: json,
          ...(method === 'GET' ? {} : { body: '{}' })
        })
      ).status
    expect(await status('deployment-settings')).toBe(200)
    expect(await status('health')).toBe(200)
    expect(await status('settings', 'PUT')).toBe(404)
    expect(await status('chats', 'PUT')).toBe(405)
    expect(await status('characters')).toBe(404)
    expect(await status('chats/c_1/status')).toBe(404)
    expect(await status('..%2F..%2Fv1')).toBe(404)
  })

  it('does not ask the owner to sign in again when a child holds another token', async () => {
    const { origin } = await startAgentDashboard({ childToken: 'c'.repeat(64) })
    expect((await fetch(`${origin}/api/external/health`, { headers: auth })).status).toBe(502)
  })

  it('serves its own pages in agent mode and no other page', async () => {
    const siteDir = tmpDir()
    mkdirSync(join(siteDir, 'assets'))
    writeFileSync(join(siteDir, 'preview.html'), '<!doctype html><html lang="en"><title>x</title></html>')
    writeFileSync(join(siteDir, 'markets.html'), '<html ></html>')
    const { origin } = await startAgentDashboard({ siteDir })
    const page = await (await fetch(`${origin}/memory`)).text()
    expect(page).toContain('data-aira-install-mode="agent"')
    expect(page).toContain('<title>Mortar Agent</title>')
    for (const path of ['/characters', '/markets', '/automations/routines', '/library/graph', '/app/markets.html']) {
      expect((await fetch(origin + path)).status).toBe(404)
    }
    expect((await fetch(origin, { redirect: 'manual' })).headers.get('location')).toBe('/overview')
  })
})
