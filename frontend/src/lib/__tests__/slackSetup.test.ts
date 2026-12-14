import { describe, expect, it } from 'vitest'
import { slackManifest } from '@/lib/slackSetup'

const requestUrl = 'https://mortar.example.com/api/slack/events'

describe('slackManifest', () => {
  it('builds pretty printed JSON with event, command and interaction URLs', () => {
    const manifest = slackManifest(requestUrl)
    expect(manifest.startsWith('{\n  "display_information"')).toBe(true)
    const parsed = JSON.parse(manifest) as {
      features: {
        app_home: { messages_tab_enabled: boolean }
        slash_commands: { url: string }[]
      }
      oauth_config: { scopes: { bot: string[] } }
      settings: {
        interactivity: { is_enabled: boolean; request_url: string }
        event_subscriptions: { request_url: string; bot_events: string[] }
      }
    }
    expect(parsed.features.slash_commands[0].url).toBe(requestUrl)
    expect(parsed.settings.event_subscriptions.request_url).toBe(requestUrl)
    expect(parsed.settings.interactivity).toEqual({
      is_enabled: true,
      request_url: 'https://mortar.example.com/api/slack/interactions'
    })
    expect(parsed.oauth_config.scopes.bot).toEqual(['app_mentions:read', 'im:history', 'chat:write', 'commands'])
    expect(parsed.settings.event_subscriptions.bot_events).toContain('message.im')
    expect(parsed.features.app_home.messages_tab_enabled).toBe(true)
  })
})
