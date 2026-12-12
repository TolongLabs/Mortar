type McpClient = 'claude-code' | 'claude-desktop' | 'cursor' | 'chatgpt' | 'other'

interface McpClientSetup {
  label: string
  steps: string[]
  snippet: string | null
  snippetLabel: string | null
}

export function mcpAddress(origin = window.location.origin): string {
  return `${origin}/api/mcp`
}

export function mcpClientSetup(client: McpClient, address: string, key: string | null): McpClientSetup {
  const accessKey = key ?? 'YOUR_KEY'
  const authorization = `Bearer ${accessKey}`
  switch (client) {
    case 'claude-code':
      return {
        label: 'Claude Code',
        steps: [
          'Open a terminal on your computer.',
          'Paste the command below and press Enter.',
          'Start Claude Code and ask one of the questions under Try Asking.'
        ],
        snippet: `claude mcp add --transport http mortar ${address} --header "Authorization: ${authorization}"`,
        snippetLabel: 'Command'
      }
    case 'claude-desktop':
      return {
        label: 'Claude Desktop',
        steps: [
          'Extra step: Claude Desktop reaches Mortar through a small bridge program, so install Node.js from nodejs.org first if you do not have it.',
          'In Claude Desktop, open Settings, then Developer, then Edit Config.',
          'Paste the text below into the file, save it and restart Claude Desktop.'
        ],
        snippet: JSON.stringify(
          {
            mcpServers: {
              mortar: {
                command: 'npx',
                args: ['mcp-remote', address, '--header', 'Authorization:${AUTH_HEADER}'],
                env: { AUTH_HEADER: authorization }
              }
            }
          },
          null,
          2
        ),
        snippetLabel: 'Config File'
      }
    case 'cursor':
      return {
        label: 'Cursor',
        steps: [
          'Open the file mcp.json in the .cursor folder in your home folder. Create the folder and the file if they are not there.',
          'Paste the text below into the file and save it. If the file already lists servers, add the mortar entry beside them.',
          'Restart Cursor.'
        ],
        snippet: JSON.stringify(
          { mcpServers: { mortar: { url: address, headers: { Authorization: authorization } } } },
          null,
          2
        ),
        snippetLabel: 'Config File'
      }
    case 'chatgpt':
      return {
        label: 'ChatGPT',
        steps: [
          'ChatGPT can only connect to servers that use a sign-in, not an access key, so it cannot connect to Mortar yet.',
          'Use Claude Code, Claude Desktop or Cursor instead.'
        ],
        snippet: null,
        snippetLabel: null
      }
    case 'other':
      return {
        label: 'Other App',
        steps: [
          'In your app, add a remote MCP (Model Context Protocol) server that uses HTTP.',
          'Set the address and the header below.',
          'Save, then ask one of the questions under Try Asking.'
        ],
        snippet: `Address: ${address}\nHeader: Authorization: ${authorization}`,
        snippetLabel: 'Address And Header'
      }
  }
}

export const TRY_ASKING = [
  'Which bookings are stalled over 10 days?',
  'Who is holding up BK-9001?',
  'How many SPAs are expected to be signed this month?'
]

export const SLACK_WEBHOOK_HELP_URL = 'https://api.slack.com/messaging/webhooks'

/** A Slack incoming webhook address the server will take: https on hooks.slack.com, no sign-in in it, 500 characters at most. */
export function isHttpsAddress(text: string): boolean {
  if (text.length > 500) return false
  try {
    const url = new URL(text)
    return url.protocol === 'https:' && url.hostname === 'hooks.slack.com' && url.username === '' && url.password === ''
  } catch {
    return false
  }
}
