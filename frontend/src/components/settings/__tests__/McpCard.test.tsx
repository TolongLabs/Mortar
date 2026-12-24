import { useState } from 'react'
import { within, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Connections } from '@/lib/connections'
import { McpCard } from '../McpCard'

const url = 'https://site.example/api/mcp'
const mcp = {
  status: 'on',
  source: 'env',
  keyHint: null,
  profileId: null,
  updatedAt: null,
  signIn: { available: true, url, status: 'off' }
} as const
function Card({ manager = true, available = true, status = 'off' as 'on' | 'off' }) {
  const [data, set] = useState({ mcp: { ...mcp, signIn: { ...mcp.signIn, available, status } } } as Connections)
  const [busy, wait] = useState(false)
  return <McpCard {...{ manager, data, set, busy, wait }} />
}
function setup() {
  const fetch = vi.fn(async (path: string, init: RequestInit) => {
    if (path === '/api/oauth/apps')
      return Response.json({
        apps: [
          {
            id: 'one',
            clientName: 'My App',
            profileName: 'Robert Khoo',
            profileId: 'manager',
            connectedAt: '2026-01-01',
            lastUsedAt: null
          }
        ]
      })
    if (path === '/api/connections/mcp/sign-in')
      return Response.json({ ...mcp, signIn: { ...mcp.signIn, status: init.method === 'POST' ? 'on' : 'off' } })
    return Response.json({ ok: true })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}
afterEach(() => vi.unstubAllGlobals())
it('lets a Manager switch sign-in independently of the locked key', async () => {
  const fetch = setup()
  render(<Card />)
  await screen.findByText('My App')
  const controls = within(screen.getByText('Sign In From Your AI App').closest('header')!)
  expect(controls.getByText('Off')).toBeTruthy()
  expect(screen.queryByText('Copy Setup Prompt')).toBeNull()
  fireEvent.click(controls.getByRole('button', { name: 'Turn On' }))
  fireEvent.click(await controls.findByRole('button', { name: 'Turn Off' }))
  expect(fetch).not.toHaveBeenCalledWith('/api/connections/mcp/sign-in', expect.objectContaining({ method: 'DELETE' }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Turn Off' }))
  await controls.findByRole('button', { name: 'Turn On' })
  expect(fetch).toHaveBeenLastCalledWith('/api/connections/mcp/sign-in', expect.objectContaining({ method: 'DELETE' }))
  const toggle = screen.getByRole('button', { name: 'Use A Connection Key Instead' })
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText('Set by the server')).toBeTruthy()
})
it('shows staff the five setups and lets them revoke', async () => {
  const fetch = setup()
  const writeText = vi.fn()
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  render(<Card manager={false} status="on" />)
  await screen.findByText('My App')
  expect(screen.queryByRole('button', { name: /Turn/ })).toBeNull()
  expect(screen.getByText(/Last used Never/)).toBeTruthy()
  for (const [name, text] of [
    ['Claude Code', 'claude mcp add --transport http mortar ' + url],
    ['Claude Desktop And claude.ai', url],
    ['Codex', 'codex mcp add mortar --url ' + url],
    ['Cursor', url],
    ['Other App', url]
  ]) {
    fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0 })
    fireEvent.click(screen.getByText('Copy'))
    expect(writeText).toHaveBeenLastCalledWith(text)
  }
  fireEvent.click(screen.getByText('Copy Setup Prompt'))
  expect(writeText).toHaveBeenLastCalledWith(expect.stringContaining(url))
  fireEvent.click(screen.getByRole('button', { name: 'Revoke My App' }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Revoke' }))
  await waitFor(() => expect(screen.queryByText('My App')).toBeNull())
  expect(fetch).toHaveBeenLastCalledWith('/api/oauth/apps/one', expect.objectContaining({ method: 'DELETE' }))
})
it('hides unavailable sign-in', async () => {
  setup()
  render(<Card available={false} />)
  await screen.findByText('My App')
  expect(screen.queryByText('Sign In From Your AI App')).toBeNull()
  expect(screen.queryByText('Use A Connection Key Instead')).toBeNull()
})
