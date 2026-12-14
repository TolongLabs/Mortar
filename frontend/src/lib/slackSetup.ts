export const SLACK_APPS_URL = 'https://api.slack.com/apps?new_app=1'

export const SLACK_BOT_TOKEN_PATTERN = /^xoxb-[A-Za-z0-9-]{10,200}$/
export const SLACK_SIGNING_SECRET_PATTERN = /^[a-f0-9]{32}$/

export function slackManifest(requestUrl: string): string {
  return JSON.stringify(
    {
      display_information: { name: 'Mortar', description: 'Ask Mortar about bookings' },
      features: {
        app_home: { messages_tab_enabled: true, messages_tab_read_only_enabled: false },
        bot_user: { display_name: 'Mortar', always_online: true },
        slash_commands: [
          {
            command: '/mortar',
            url: requestUrl,
            description: 'Ask Mortar a question',
            usage_hint: 'Which bookings are stalled over 10 days?',
            should_escape: false
          }
        ]
      },
      oauth_config: { scopes: { bot: ['app_mentions:read', 'im:history', 'chat:write', 'commands'] } },
      settings: {
        interactivity: { is_enabled: true, request_url: requestUrl.replace(/events$/, 'interactions') },
        event_subscriptions: { request_url: requestUrl, bot_events: ['app_mention', 'message.im'] },
        org_deploy_enabled: false,
        socket_mode_enabled: false,
        token_rotation_enabled: false
      }
    },
    null,
    2
  )
}
