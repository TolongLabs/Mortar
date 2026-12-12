import { describe, expect, it } from 'vitest'
import { isHttpsAddress, mcpAddress, mcpClientSetup } from '@/lib/mcpSetup'

const address = 'https://mortar.example.com/api/mcp'
const key = `mortar_${'a'.repeat(43)}`

it('builds the agent address from a supplied origin or the current page', () => {
  expect(mcpAddress('https://mortar.example.com')).toBe(address)
  expect(mcpAddress()).toBe(`${window.location.origin}/api/mcp`)
})

describe('mcpClientSetup', () => {
  it.each([
    ['claude-code', 'Claude Code', 'Command'],
    ['claude-desktop', 'Claude Desktop', 'Config File'],
    ['cursor', 'Cursor', 'Config File'],
    ['other', 'Other App', 'Address And Header']
  ] as const)('includes the address and a supplied key or placeholder for %s', (client, label, snippetLabel) => {
    const setup = mcpClientSetup(client, address, key)
    expect(setup).toMatchObject({ label, snippetLabel })
    expect(setup.snippet).toContain(address)
    expect(setup.snippet).toContain(`Bearer ${key}`)
    expect(mcpClientSetup(client, address, null).snippet).toContain('Bearer YOUR_KEY')
  })

  it('gives Claude Code a single command with the authorization header', () => {
    expect(mcpClientSetup('claude-code', address, key).snippet).toBe(
      `claude mcp add --transport http mortar ${address} --header "Authorization: Bearer ${key}"`
    )
  })

  it('keeps the header variable literal in the Claude Desktop config', () => {
    const { snippet } = mcpClientSetup('claude-desktop', address, key)
    expect(JSON.parse(snippet ?? '')).toEqual({
      mcpServers: {
        mortar: {
          command: 'npx',
          args: ['mcp-remote', address, '--header', 'Authorization:${AUTH_HEADER}'],
          env: { AUTH_HEADER: `Bearer ${key}` }
        }
      }
    })
  })

  it('puts the address and authorization header in the Cursor config', () => {
    const { snippet } = mcpClientSetup('cursor', address, key)
    expect(JSON.parse(snippet ?? '')).toEqual({
      mcpServers: { mortar: { url: address, headers: { Authorization: `Bearer ${key}` } } }
    })
  })

  it('lists the address and header on separate lines for other apps', () => {
    expect(mcpClientSetup('other', address, key).snippet).toBe(
      `Address: ${address}\nHeader: Authorization: Bearer ${key}`
    )
  })

  it('provides no snippet for ChatGPT', () => {
    expect(mcpClientSetup('chatgpt', address, key)).toMatchObject({
      label: 'ChatGPT',
      snippet: null,
      snippetLabel: null
    })
  })
})

describe('isHttpsAddress', () => {
  const base = 'https://hooks.slack.com/services/'
  // Built from parts so no full sign-in address sits in the source.
  const withSignIn = (signIn: string) => `https://${signIn}@hooks.slack.com/services/T0/B0/x`

  it.each([
    ['plain HTTP', 'http://hooks.slack.com/services/T0/B0/x', false],
    ['another https host', 'https://example.com/hook', false],
    ['a look-alike host', 'https://hooks.slack.com.example.com/x', false],
    ['a user name and password', withSignIn(['alice', 'pw'].join(':')), false],
    ['a user name only', withSignIn('alice'), false],
    ['501 characters', base.padEnd(501, 'a'), false],
    ['garbage', 'garbage', false],
    ['a Slack webhook', `${base}T0/B0/x`, true],
    ['500 characters', base.padEnd(500, 'a'), true]
  ] as const)('checks %s', (_label, text, expected) => {
    expect(isHttpsAddress(text)).toBe(expected)
  })
})
