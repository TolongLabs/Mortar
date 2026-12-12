import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import * as api from '@/lib/api'
import { mcpAddress } from '@/lib/mcpSetup'
import { ConnectionsCard } from '../ConnectionsCard'

vi.mock('@/lib/api', () => ({
  fetchConnections: vi.fn(),
  saveChannel: vi.fn(),
  createMcpKey: vi.fn(),
  testChannel: vi.fn(),
  testMcp: vi.fn(),
  turnOffChannel: vi.fn(),
  turnOffMcp: vi.fn()
}))
const off = { status: 'off', source: null, updatedAt: null } as const
const channel = { ...off, hint: null, lastTest: null }
const mcp = { ...off, keyHint: null, profileId: null }
const active = { ...mcp, status: 'on', source: 'settings', keyHint: 'wxyz', profileId: 'manager' } as const
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.fetchConnections).mockResolvedValue({ channel, mcp })
})

it('shows two off connections and three steps for each', async () => {
  render(<ConnectionsCard manager />)
  expect(await screen.findByText('Team Channel (Slack)')).toBeTruthy()
  expect(screen.getByText('AI Agent (MCP)')).toBeTruthy()
  expect(screen.getAllByText('Off')).toHaveLength(2)
  expect(Array.from(document.querySelectorAll('ol'), (list) => list.children.length)).toEqual([3, 3])
})
it('checks the address locally and clears it after saving', async () => {
  vi.mocked(api.saveChannel).mockResolvedValue({ ...channel, status: 'on', source: 'settings', hint: 'ab12' })
  render(<ConnectionsCard manager />)
  const input = await screen.findByLabelText('Slack Address')
  fireEvent.change(input, { target: { value: 'http://example.com' } })
  fireEvent.click(screen.getByText('Save'))
  expect(screen.getByText(/starts with https:\/\/hooks\.slack\.com\//)).toBeTruthy()
  expect(api.saveChannel).not.toHaveBeenCalled()
  fireEvent.change(input, { target: { value: 'https://example.com/hook' } })
  fireEvent.click(screen.getByText('Save'))
  expect(api.saveChannel).not.toHaveBeenCalled()
  const address = 'https://hooks.slack.com/services/T000/B000/ab12'
  fireEvent.change(input, { target: { value: address } })
  fireEvent.click(screen.getByText('Save'))
  expect(await screen.findByText('Ends in ab12')).toBeTruthy()
  expect(api.saveChannel).toHaveBeenCalledWith(address)
  expect(screen.queryByDisplayValue(address)).toBeNull()
})
it('uses the new key in Cursor only for this visit and confirms replacement', async () => {
  const key = 'sample-wxyz'
  vi.mocked(api.createMcpKey).mockResolvedValue({ key, mcp: active })
  const view = render(<ConnectionsCard manager />)
  fireEvent.click(await screen.findByText('Create Connection'))
  expect(await screen.findByDisplayValue(key)).toBeTruthy()
  expect(api.createMcpKey).toHaveBeenCalledWith('manager')
  expect(screen.getByText('Copy it now. It will not show again.')).toBeTruthy()
  fireEvent.mouseDown(screen.getByText('Cursor'), { button: 0 })
  const panel = screen.getByRole('tabpanel')
  expect(panel.textContent).toContain(key)
  expect(panel.textContent).toContain(mcpAddress())
  fireEvent.mouseDown(screen.getByText('ChatGPT'), { button: 0 })
  expect(document.querySelector('code')).toBeNull()
  view.unmount()
  vi.mocked(api.fetchConnections).mockResolvedValue({ channel, mcp: active })
  render(<ConnectionsCard manager />)
  expect(await screen.findByText('Ends in wxyz')).toBeTruthy()
  expect(screen.queryByDisplayValue(key)).toBeNull()
  expect(document.body.textContent).not.toContain(key)
  fireEvent.click(screen.getByText('Replace Key'))
  expect(within(screen.getByRole('dialog')).getByText('The old key stops working at once.')).toBeTruthy()
  expect(api.createMcpKey).toHaveBeenCalledTimes(1)
})
it('allows only tests for server connections', async () => {
  vi.mocked(api.fetchConnections).mockResolvedValue({
    channel: { ...channel, source: 'env' },
    mcp: { ...active, source: 'env' }
  })
  render(<ConnectionsCard manager />)
  expect(await screen.findAllByText('Set by the server')).toHaveLength(2)
  expect(screen.getAllByText('On')).toHaveLength(2)
  for (const button of screen.getAllByRole('button', { name: /Save|Create Connection|Replace Key|Turn Off|Test/ }))
    expect(button.hasAttribute('disabled')).toBe(!button.textContent?.includes('Test'))
  expect(screen.queryByLabelText('Slack Address')).toBeNull()
  expect(screen.getByLabelText('Answers As').hasAttribute('disabled')).toBe(true)
  // A styled listbox, not a native select (DESIGN.md bans native controls).
  expect(screen.getByRole('combobox', { name: 'Answers As' }).tagName).toBe('BUTTON')
})
it('shows only status and purpose to other staff', async () => {
  render(<ConnectionsCard manager={false} />)
  expect(await screen.findAllByText('Off')).toHaveLength(2)
  expect(screen.queryByRole('button')).toBeNull()
  expect(screen.queryByRole('textbox')).toBeNull()
})
