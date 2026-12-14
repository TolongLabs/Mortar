import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import * as api from '@/lib/api'
import { mcpAddress } from '@/lib/mcpSetup'
import { ConnectionsCard } from '../ConnectionsCard'

vi.mock('@/lib/api', () => ({
  fetchEmailIntake: vi.fn(),
  fetchConnections: vi.fn(),
  saveChannel: vi.fn(),
  createMcpKey: vi.fn(),
  testChannel: vi.fn(),
  testMcp: vi.fn(),
  turnOffChannel: vi.fn(),
  turnOffMcp: vi.fn(),
  saveSlack: vi.fn(),
  turnOffSlack: vi.fn(),
  testSlack: vi.fn()
}))
const off = { status: 'off', source: null, updatedAt: null } as const
const channel = { ...off, hint: null, lastTest: null }
const mcp = { ...off, keyHint: null, profileId: null }
const active = { ...mcp, status: 'on', source: 'settings', keyHint: 'wxyz', profileId: 'manager' } as const
const slack = {
  status: 'off',
  source: null,
  profileId: null,
  tokenHint: null,
  updatedAt: null,
  requestUrl: 'https://mortar.example.com/api/slack/events'
} as const
const activeSlack = {
  ...slack,
  status: 'on',
  source: 'settings',
  profileId: 'manager',
  tokenHint: '...ab12'
} as const
const validSecret = 'a'.repeat(32)
const validToken = `xoxb-${'x'.repeat(14)}`

function card(title: string) {
  return within(screen.getByText(title).closest('article') as HTMLElement)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.fetchConnections).mockResolvedValue({ channel, mcp, slack })
})

it('shows three off connections and steps for each', async () => {
  render(<ConnectionsCard manager />)
  expect(await screen.findByText('Team Channel (Slack)')).toBeTruthy()
  expect(screen.getByText('AI Agent (MCP)')).toBeTruthy()
  expect(screen.getByText('Slack Assistant')).toBeTruthy()
  expect(screen.getAllByText('Off')).toHaveLength(3)
  expect(Array.from(document.querySelectorAll('ol'), (list) => list.children.length)).toEqual([3, 3, 6])
})
it('checks the address locally and clears it after saving', async () => {
  vi.mocked(api.saveChannel).mockResolvedValue({ ...channel, status: 'on', source: 'settings', hint: 'ab12' })
  render(<ConnectionsCard manager />)
  await screen.findByText('Team Channel (Slack)')
  const channelCard = card('Team Channel (Slack)')
  const input = await screen.findByLabelText('Slack Address')
  fireEvent.change(input, { target: { value: 'http://example.com' } })
  fireEvent.click(channelCard.getByText('Save'))
  expect(screen.getByText(/starts with https:\/\/hooks\.slack\.com\//)).toBeTruthy()
  expect(api.saveChannel).not.toHaveBeenCalled()
  fireEvent.change(input, { target: { value: 'https://example.com/hook' } })
  fireEvent.click(channelCard.getByText('Save'))
  expect(api.saveChannel).not.toHaveBeenCalled()
  const address = 'https://hooks.slack.com/services/T000/B000/ab12'
  fireEvent.change(input, { target: { value: address } })
  fireEvent.click(channelCard.getByText('Save'))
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
  expect(document.querySelectorAll('code')).toHaveLength(0)
  view.unmount()
  vi.mocked(api.fetchConnections).mockResolvedValue({ channel, mcp: active, slack })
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
    mcp: { ...active, source: 'env' },
    slack: { ...activeSlack, source: 'env', tokenHint: null }
  })
  render(<ConnectionsCard manager />)
  expect(await screen.findAllByText('Set by the server')).toHaveLength(3)
  expect(screen.getAllByText('On')).toHaveLength(3)
  for (const button of screen.getAllByRole('button', { name: /Save|Create Connection|Replace Key|Turn Off|Test/ }))
    expect(button.hasAttribute('disabled')).toBe(!button.textContent?.includes('Test'))
  expect(screen.queryByLabelText('Slack Address')).toBeNull()
  for (const select of screen.getAllByLabelText('Answers As')) expect(select.hasAttribute('disabled')).toBe(true)
  // Styled listboxes, not native selects (DESIGN.md bans native controls).
  for (const select of screen.getAllByRole('combobox', { name: 'Answers As' })) expect(select.tagName).toBe('BUTTON')
  const slackCard = card('Slack Assistant')
  expect(slackCard.queryByLabelText('Signing Secret')).toBeNull()
  expect(slackCard.queryByLabelText('Bot Token')).toBeNull()
  expect(slackCard.queryByText('Choose Copy Manifest below.')).toBeNull()
  expect(slackCard.queryByLabelText('Answers As')).toBeNull()
  expect(slackCard.queryByText('Copy Manifest')).toBeNull()
  expect(
    slackCard.getByText(
      'Mortar answers from every booking. It hides IC and phone numbers. Only the linked person who asked can approve a change.'
    )
  ).toBeTruthy()
})
it('shows only status and purpose to other staff', async () => {
  render(<ConnectionsCard manager={false} />)
  expect(screen.queryByText('Email Intake')).toBeNull()
  expect(await screen.findAllByText('Off')).toHaveLength(3)
  expect(screen.queryByRole('button')).toBeNull()
  expect(screen.queryByRole('textbox')).toBeNull()
  const slackCard = card('Slack Assistant')
  expect(
    slackCard.getByText(
      'Mortar answers from every booking. It hides IC and phone numbers. Only the linked person who asked can approve a change.'
    )
  ).toBeTruthy()
  expect(slackCard.queryByLabelText('Signing Secret')).toBeNull()
  expect(slackCard.queryByLabelText('Bot Token')).toBeNull()
})
it('shows the Slack Assistant steps, fields and buttons to a Manager', async () => {
  render(<ConnectionsCard manager />)
  expect(await screen.findByText('Slack Assistant')).toBeTruthy()
  const slackCard = card('Slack Assistant')
  expect(
    slackCard.getByText(
      'Mortar answers from every booking. It hides IC and phone numbers. Only the linked person who asked can approve a change.'
    )
  ).toBeTruthy()
  expect(slackCard.getByText('Choose Copy Manifest below.')).toBeTruthy()
  expect(slackCard.getByText(/Choose Install to Workspace and allow it\./)).toBeTruthy()
  expect(slackCard.getByText(/choose Retry next to the Request URL/)).toBeTruthy()
  expect(slackCard.getByText(/mention @Mortar with a question\./)).toBeTruthy()
  const link = slackCard.getByRole('link', { name: 'api.slack.com/apps' })
  expect(link.getAttribute('href')).toBe('https://api.slack.com/apps?new_app=1')
  expect(link.getAttribute('target')).toBe('_blank')
  expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  const secret = slackCard.getByLabelText('Signing Secret')
  const token = slackCard.getByLabelText('Bot Token')
  expect(secret.getAttribute('type')).toBe('password')
  expect(secret.getAttribute('autocomplete')).toBe('off')
  expect(token.getAttribute('type')).toBe('password')
  expect(token.getAttribute('autocomplete')).toBe('off')
  expect(slackCard.queryByLabelText('Answers As')).toBeNull()
  expect(slackCard.getByText('Copy Manifest')).toBeTruthy()
  expect(slackCard.getByText('Show Manifest')).toBeTruthy()
  expect(slackCard.getByText('Save')).toBeTruthy()
  expect(slackCard.getByText('Test Connection')).toBeTruthy()
  expect(slackCard.getByText('Turn Off')).toBeTruthy()
  fireEvent.click(slackCard.getByText('Show Manifest'))
  expect(slackCard.getByText(/"request_url": "https:\/\/mortar\.example\.com\/api\/slack\/events"/)).toBeTruthy()
})
it('checks the Slack token and secret locally and clears both after saving', async () => {
  vi.mocked(api.saveSlack).mockResolvedValue(activeSlack)
  render(<ConnectionsCard manager />)
  expect(await screen.findByText('Slack Assistant')).toBeTruthy()
  const slackCard = card('Slack Assistant')
  const secret = slackCard.getByLabelText('Signing Secret')
  const token = slackCard.getByLabelText('Bot Token')
  const SECRET_HINT = 'Paste the signing secret from Basic Information'
  const TOKEN_HINT = 'Paste the bot token that starts with xoxb-'
  // Only the token bad: focus and the error go to Bot Token alone.
  fireEvent.change(secret, { target: { value: validSecret } })
  fireEvent.change(token, { target: { value: 'not-a-token' } })
  fireEvent.click(slackCard.getByText('Save'))
  expect(await slackCard.findByText(TOKEN_HINT)).toBeTruthy()
  expect(token.getAttribute('aria-invalid')).toBe('true')
  expect(token.getAttribute('aria-describedby')).toBe('slack-token-error')
  expect(secret.getAttribute('aria-invalid')).toBeNull()
  await waitFor(() => expect(document.activeElement).toBe(token))
  // Typing in the other field keeps this field's error.
  fireEvent.change(secret, { target: { value: `${validSecret} ` } })
  expect(token.getAttribute('aria-invalid')).toBe('true')
  // Both bad: both are marked, and focus goes to the first field.
  fireEvent.change(secret, { target: { value: 'nothex' } })
  fireEvent.click(slackCard.getByText('Save'))
  expect(await slackCard.findByText(SECRET_HINT)).toBeTruthy()
  expect(slackCard.getByText(TOKEN_HINT)).toBeTruthy()
  expect(secret.getAttribute('aria-invalid')).toBe('true')
  expect(token.getAttribute('aria-invalid')).toBe('true')
  await waitFor(() => expect(document.activeElement).toBe(secret))
  // Retyping a field clears its own mark and hint only.
  fireEvent.change(secret, { target: { value: 'nothe' } })
  expect(secret.getAttribute('aria-invalid')).toBeNull()
  expect(slackCard.queryByText(SECRET_HINT)).toBeNull()
  expect(slackCard.getByText(TOKEN_HINT)).toBeTruthy()
  fireEvent.change(token, { target: { value: validToken } })
  expect(slackCard.queryByText(TOKEN_HINT)).toBeNull()
  expect(api.saveSlack).not.toHaveBeenCalled()
  fireEvent.change(secret, { target: { value: validSecret } })
  fireEvent.click(slackCard.getByText('Save'))
  expect(await slackCard.findByText('Ends in ...ab12')).toBeTruthy()
  expect(api.saveSlack).toHaveBeenCalledWith({ signingSecret: validSecret, botToken: validToken })
  expect((secret as HTMLInputElement).value).toBe('')
  expect((token as HTMLInputElement).value).toBe('')
})
it('returns focus to Save when a well-formed Slack save fails', async () => {
  vi.mocked(api.saveSlack).mockRejectedValue(new Error('Slack refused the token.'))
  render(<ConnectionsCard manager />)
  expect(await screen.findByText('Slack Assistant')).toBeTruthy()
  const slackCard = card('Slack Assistant')
  fireEvent.change(slackCard.getByLabelText('Signing Secret'), { target: { value: validSecret } })
  fireEvent.change(slackCard.getByLabelText('Bot Token'), { target: { value: validToken } })
  const save = slackCard.getByText('Save')
  fireEvent.click(save)
  expect(await slackCard.findByText('Slack refused the token.')).toBeTruthy()
  await waitFor(() => expect(document.activeElement).toBe(save.closest('button')))
})
it('shows the Slack workspace and bot after a test', async () => {
  vi.mocked(api.fetchConnections).mockResolvedValue({ channel, mcp, slack: activeSlack })
  vi.mocked(api.testSlack).mockResolvedValue({ ok: true, team: 'Acme Workspace', bot: 'Mortar Bot' })
  render(<ConnectionsCard manager />)
  expect(await screen.findByText('Slack Assistant')).toBeTruthy()
  const slackCard = card('Slack Assistant')
  expect(slackCard.getByText('Ends in ...ab12')).toBeTruthy()
  fireEvent.click(slackCard.getByText('Test Connection'))
  expect(await slackCard.findByText('Working. Connected to Acme Workspace as Mortar Bot.')).toBeTruthy()
  expect(api.testSlack).toHaveBeenCalledTimes(1)
})
it('shows the server message when the Slack test is refused', async () => {
  vi.mocked(api.fetchConnections).mockResolvedValue({ channel, mcp, slack: activeSlack })
  vi.mocked(api.testSlack).mockResolvedValue({ ok: false, message: 'Slack did not accept the bot token.' })
  render(<ConnectionsCard manager />)
  expect(await screen.findByText('Slack Assistant')).toBeTruthy()
  fireEvent.click(card('Slack Assistant').getByText('Test Connection'))
  expect(await screen.findByText('Slack did not accept the bot token.')).toBeTruthy()
})
it('turns the Slack Assistant off', async () => {
  vi.mocked(api.fetchConnections).mockResolvedValue({ channel, mcp, slack: activeSlack })
  vi.mocked(api.turnOffSlack).mockResolvedValue(slack)
  render(<ConnectionsCard manager />)
  expect(await screen.findByText('Slack Assistant')).toBeTruthy()
  fireEvent.click(card('Slack Assistant').getByText('Turn Off'))
  expect(api.turnOffSlack).not.toHaveBeenCalled()
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText('The assistant will stop answering in Slack.')).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Turn Off' }))
  expect(await card('Slack Assistant').findByText('Off')).toBeTruthy()
  expect(api.turnOffSlack).toHaveBeenCalledTimes(1)
})

it('separates the one-time header, records a held sender and discards metadata', async () => {
  const row = {
    id: 'first',
    address: 'demo@example.com',
    subject: 'Loan update',
    bookingId: 'BK-9001',
    receivedAt: '2026-09-18T12:00:00Z',
    held: true,
    fromName: 'Demo Banker',
    reason: 'unknown_sender' as const
  }
  const settings = { enabled: false, locked: false, senders: [], rejects: [row] }
  const webhook = 'https://example.com/api/intake/email'
  const authorization = 'Basic ' + btoa('intake:' + crypto.randomUUID())
  vi.mocked(api.fetchEmailIntake)
    .mockResolvedValueOnce(settings)
    .mockResolvedValueOnce({ ...settings, enabled: true, webhook, authorization })
    .mockResolvedValueOnce({ ...settings, rejects: [{ ...row, id: 'second', held: false }] })
    .mockResolvedValueOnce({ ...settings, rejects: [] })
  render(<ConnectionsCard manager />)
  fireEvent.click(await screen.findByText('Manage Email Intake'))
  fireEvent.click(await screen.findByText('Create Key'))
  expect(await screen.findByText(webhook)).toBeTruthy()
  expect(screen.getByText(authorization)).toBeTruthy()
  fireEvent.click(screen.getByText('Hide Details'))
  expect(screen.queryByText(authorization)).toBeNull()
  expect(screen.getByText(/demo@example.com Loan update/)).toBeTruthy()
  expect(card('Email Intake').getByText(/BK-9001/).textContent).toContain(
    new Date(row.receivedAt)
      .toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      .replace('Sept', 'Sep')
  )
  expect(screen.getByDisplayValue(row.fromName)).toBeTruthy()
  fireEvent.click(screen.getByText('Add Sender And Record'))
  await waitFor(() =>
    expect(api.fetchEmailIntake).toHaveBeenCalledWith('/rejects/first/record', {
      method: 'POST',
      body: JSON.stringify({ name: row.fromName, role: 'banker' })
    })
  )
  expect(screen.queryByText('Add Sender And Record')).toBeNull()
  fireEvent.click(screen.getByText('Discard'))
  expect(await screen.findByText('No Held Or Skipped Emails')).toBeTruthy()
  expect(api.fetchEmailIntake).toHaveBeenLastCalledWith('/rejects/second', {
    method: 'DELETE',
    body: undefined
  })
})

it('saves email, name and role from the same sender form', async () => {
  const settings = { enabled: true, locked: true, senders: [], rejects: [] }
  vi.mocked(api.fetchEmailIntake).mockResolvedValue(settings)
  render(<ConnectionsCard manager />)
  fireEvent.click(await screen.findByText('Manage Email Intake'))
  const email = await screen.findByLabelText('Email Address')
  const name = screen.getByLabelText('Display Name')
  expect(email.closest('form')).toBe(name.closest('form'))
  expect(email.closest('form')).toBe(screen.getByLabelText('Sender Role').closest('form'))
  fireEvent.change(email, { target: { value: 'buyer@example.com' } })
  fireEvent.change(name, { target: { value: 'Demo Buyer' } })
  fireEvent.click(screen.getByText('Save Sender'))
  await waitFor(() =>
    expect(api.fetchEmailIntake).toHaveBeenLastCalledWith('/senders', {
      method: 'PUT',
      body: JSON.stringify({ address: 'buyer@example.com', name: 'Demo Buyer', role: 'buyer' })
    })
  )
})

it.each([
  ['Turn Off', 'DELETE'],
  ['Replace Key', 'POST']
])('confirms %s and shows the refusal', async (action, method) => {
  vi.mocked(api.fetchEmailIntake)
    .mockReset()
    .mockResolvedValueOnce({
      enabled: true,
      locked: false,
      rejects: [],
      senders: [{ name: 'Demo', address: 'demo@example.com', role: 'sales_agent' }]
    })
    .mockRejectedValueOnce(new Error('Settings changed. Refresh the list.'))
  render(<ConnectionsCard manager />)
  fireEvent.click(await screen.findByText('Manage Email Intake'))
  expect(await screen.findByText(/Demo · demo@example.com · Sales Agent/)).toBeTruthy()
  const button = card('Email Intake').getByText(action)
  fireEvent.click(button)
  fireEvent.click(within(screen.getByRole('dialog')).getByText('Cancel'))
  expect(api.fetchEmailIntake).toHaveBeenCalledTimes(1)
  fireEvent.click(button)
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: action }))
  expect(await screen.findByText('Settings changed. Refresh the list.')).toBeTruthy()
  expect(api.fetchEmailIntake).toHaveBeenLastCalledWith('', expect.objectContaining({ method }))
})

it('keeps the setup steps open after Save, since some come after it', async () => {
  vi.mocked(api.saveSlack).mockResolvedValue({ ...slack, status: 'on', source: 'settings', tokenHint: '...ab12' })
  render(<ConnectionsCard manager />)
  expect(await screen.findByText('Slack Assistant')).toBeTruthy()
  const slackCard = card('Slack Assistant')
  fireEvent.change(slackCard.getByLabelText('Signing Secret'), { target: { value: '0'.repeat(32) } })
  fireEvent.change(slackCard.getByLabelText('Bot Token'), { target: { value: 'xoxb-0000000000-demo' } })
  fireEvent.click(slackCard.getByText('Save'))
  expect(await slackCard.findByText('Ends in ...ab12')).toBeTruthy()
  expect(slackCard.getByText(/choose Retry next to the Request URL/).closest('details')).toBeNull()
})
