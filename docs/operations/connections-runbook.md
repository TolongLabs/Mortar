# Connections runbook

How a Manager connects Mortar to an inbound email provider, a Slack channel, the Slack assistant and an AI agent from Settings, how each AI app uses the agent key, and what to do when a connection fails. Read the plain steps first. The client sections after them are for the person who sets up the AI app.

Never paste the email webhook URL, the agent key, the Slack address, the Slack signing secret or the bot token into chat, an issue, a screenshot, a commit or a log. This page uses `<your-mortar-key>`, `<your-mortar-address>` and `<your-slack-address>` in their place.

Contents:

1.  [What each connection does](#what-each-connection-does)
1.  [Set up email intake](#set-up-email-intake)
1.  [Set up the Slack channel](#set-up-the-slack-channel)
1.  [Set up the Slack assistant](#set-up-the-slack-assistant)
1.  [Connect an AI app](#connect-an-ai-app)
    1.  [Turn on sign-in](#turn-on-sign-in)
    1.  [Connect and allow](#connect-and-allow)
    1.  [Claude Code](#claude-code)
    1.  [Claude Desktop and claude.ai](#claude-desktop-and-claudeai)
    1.  [Codex](#codex)
    1.  [Cursor](#cursor)
    1.  [Other app](#other-app)
    1.  [ChatGPT](#chatgpt)
    1.  [Connected apps and revoke](#connected-apps-and-revoke)
    1.  [Sign-in problems](#sign-in-problems)
1.  [Advanced: use a connection key](#advanced-use-a-connection-key)
    1.  [Create the agent key](#create-the-agent-key)
    1.  [Claude Code with a key](#claude-code-with-a-key)
    1.  [Codex with a key](#codex-with-a-key)
    1.  [Hermes Agent](#hermes-agent)
    1.  [Cursor with a key](#cursor-with-a-key)
    1.  [Claude Desktop and claude.ai with a key](#claude-desktop-and-claudeai-with-a-key)
1.  [Test the connection](#test-the-connection)
1.  [Troubleshooting](#troubleshooting)
1.  [Mortar in Slack](#mortar-in-slack)
    1.  [What Mortar does in Slack](#what-mortar-does-in-slack)
    1.  [Claude Tag](#claude-tag)
    1.  [Hermes Agent in Slack](#hermes-agent-in-slack)
    1.  [What does not work](#what-does-not-work)

## What each connection does

Find Connections in Settings. Only a Manager can change connections or see the Email Intake card.

| Card                 | What it does                                                                                                   | What it never does                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Email Intake         | Records plain text from known senders on a matching booking                                                    | Confirm a proposal or store attachments         |
| Team Channel (Slack) | Posts the weekly summary to one Slack channel when a Manager chooses Send Weekly Summary on the Forecast page  | Read Slack, or answer a question in Slack       |
| Slack Assistant      | Answers from every booking and proposes changes for linked members                                             | Run a change without the requester approving it |
| AI Agent (MCP)       | Lets an AI app read Mortar through five read-only tools, as the person who allowed it, or as the key's profile | Change a booking, a task or a status            |

If the server environment sets a connection, the card says "Set by the server". The buttons that change it are off, and the server answers 409 if a change reaches it. The variables are `MORTAR_CHANNEL_WEBHOOK_URL` for the channel, `SLACK_SIGNING_SECRET` and `SLACK_BOT_TOKEN` for the assistant, and `MORTAR_MCP_TOKEN` for the agent key. Ask whoever runs the server to change them. The variables are listed in [environments.md](/docs/operations/environments.md).

## Set up email intake

1. Create an inbound address with your provider. For example, in CloudMailin choose **JSON (Normalised)** and copy the address, shown here as `<hash>@cloudmailin.net`.
2. As Manager, open Settings, Connections, Email Intake, then Manage Email Intake. Choose **Create Key**.
3. Set the provider destination to the HTTPS webhook URL. Copy the one-time header value into the separate `Authorization` field. If the server sets `EMAIL_INTAKE_KEY`, use `https://<host>/api/intake/email` and `Basic <base64(intake:<key>)>`. Keep credentials out of the URL.
4. Enter the sender's email, name and role in one row. Choose **Save Sender**. Use synthetic data only in the demo.
5. Send plain text from that address. Copy the inbound address and put `BK-9001` in the subject, or copy `<hash>+BK-9001@cloudmailin.net`. The suffix wins. Check the case for **Email** and review the proposal.

Choose **Refresh List** to see the last 20 held and skipped emails. Verify an unknown sender independently within 30 minutes. Check the name and role (initially banker), then choose **Add Sender And Record** to save the sender and send the message to the case and Jev. **Discard** removes the entry and body immediately.

Mortar clears expired bodies on intake and review and removes metadata after seven days. For an expired email, missing booking match or email over 1 MB, paste the message into the right case. Repeat deliveries are ignored. **Replace Key** requires updating the provider header. **Turn Off** removes the Settings key.

## Set up the Slack channel

You need the Manager profile and a Slack account that can add an app to the channel.

1.  Open Settings, then Connections. Find the Team Channel (Slack) card.
1.  Choose Open Slack's Incoming Webhooks Page. It opens [Slack's webhook guide](https://api.slack.com/messaging/webhooks).
1.  Follow the guide. Pick the channel for the summary. Slack gives you an address that starts with `https://hooks.slack.com/`.
1.  Copy the address. Paste it into Slack Address on the card.
1.  Choose Save. The card shows On and "Ends in" the last four characters of the address.
1.  Choose Send Test Message. Slack shows "Mortar test: this channel will receive the weekly summary." The card says "Test message sent."
1.  Open the Forecast page and choose Send Weekly Summary. That button shows only when a channel is set up. It posts once a minute at most.

Mortar accepts only addresses on `hooks.slack.com`. Any other address gets "Paste the full Slack address that starts with https://hooks.slack.com/". The server never shows the saved address again, only its last four characters.

To stop the posts, choose Turn Off and confirm. To use another channel, make a new address in Slack and save it over the old one.

## Set up the Slack assistant

The Slack assistant answers questions in Slack from Mortar's data. People mention `@Mortar` in a channel, send it a direct message, or type `/mortar` and a question. Only a linked member can request a change and approve it. Mortar runs the change as that member’s linked profile.

Everyone in your Slack workspace can ask Mortar about every booking. Mortar hides IC and phone numbers. The same scope applies when the server sets the connection.

You need the Manager profile in Mortar and a Slack account that can install apps in your workspace. The Mortar address must be public, because Slack sends each question to it. The live demo is public; a local run is not.

1.  In Mortar, open Settings, then Connections. Find the Slack Assistant card.
1.  Choose Copy Manifest. The manifest already holds your Mortar address.
1.  Open [Slack's app page](https://api.slack.com/apps?new_app=1). Choose Create New App, then From a manifest. Pick your workspace, paste the manifest and create the app. Slack may say the Request URL is not verified yet. That is expected until step 5.
1.  Choose Install to Workspace and allow it.
1.  Copy two values from Slack:
    - Basic Information, then App Credentials: the Signing Secret.
    - OAuth and Permissions: the Bot User OAuth Token. It starts with `xoxb-`.
1.  Paste both into the card. Choose Save. The card shows On.
1.  Choose Test Connection. The card names your workspace and the bot.
1.  Back in Slack, open Event Subscriptions. Choose Retry next to the Request URL until it shows Verified, then save.
1.  In a channel, type `/invite @Mortar`. Then write `@Mortar which bookings are stalled over 10 days?`

For an existing app, enable Interactivity in Interactivity & Shortcuts. Set the Request URL to `<your-mortar-address>/api/slack/interactions` and save. No new bot scope is needed.

To link a member, open their Slack profile and choose Copy member ID. As a Manager, paste the ID starting with U into Slack Member ID on the Slack Assistant card. Select the matching Mortar Profile and choose Link Member. This works with server credentials too. Choose Unlink to revoke access.

Mortar replies to mentions in a thread. Answers to `/mortar` stay private. Only the person who asked can choose Approve or Cancel. Each proposal expires after 10 minutes or on the next question from that member. Slack questions share Ask Mortar AI's daily allowance.

To stop it, choose Turn Off on the card and confirm. Mortar then refuses Slack's requests. If the server environment sets `SLACK_SIGNING_SECRET` and `SLACK_BOT_TOKEN`, the card says "Set by the server".

The manifest, for reference. Replace `<your-mortar-address>`:

```json
{
  "display_information": { "name": "Mortar", "description": "Ask Mortar about bookings" },
  "features": {
    "app_home": { "messages_tab_enabled": true, "messages_tab_read_only_enabled": false },
    "bot_user": { "display_name": "Mortar", "always_online": true },
    "slash_commands": [
      {
        "command": "/mortar",
        "url": "<your-mortar-address>/api/slack/events",
        "description": "Ask Mortar a question",
        "usage_hint": "Which bookings are stalled over 10 days?",
        "should_escape": false
      }
    ]
  },
  "oauth_config": { "scopes": { "bot": ["app_mentions:read", "im:history", "chat:write", "commands"] } },
  "settings": {
    "interactivity": { "is_enabled": true, "request_url": "<your-mortar-address>/api/slack/interactions" },
    "event_subscriptions": {
      "request_url": "<your-mortar-address>/api/slack/events",
      "bot_events": ["app_mention", "message.im"]
    },
    "org_deploy_enabled": false,
    "socket_mode_enabled": false,
    "token_rotation_enabled": false
  }
}
```

## Connect an AI app

Sign in from the AI app. You copy one line or the address, the browser opens Mortar, and you choose Allow. The app then reads Mortar as you, with your profile's access, and changes nothing. No key is copied. For an app that cannot sign in, use [a connection key](#advanced-use-a-connection-key).

| Value   | What to use                                                                                   |
| ------- | --------------------------------------------------------------------------------------------- |
| Address | `<your-mortar-address>/api/mcp`. The live demo is `https://mortar-d18f.onrender.com/api/mcp`. |

The server speaks MCP over Streamable HTTP. The tools are `find_bookings`, `get_case`, `get_my_queue`, `get_forecast_summary` and `search_playbooks`. All are read-only. The commands and settings below come from each app's own documentation. Check them again when an app changes.

### Turn on sign-in

1.  As Manager, open Settings, then Connections. Find the AI Agent (MCP) card.
1.  Next to Sign In From Your AI App, choose Turn On. The status shows On. Every staff profile can now connect its own app.

The card shows Sign In From Your AI App only when the server sets `MORTAR_PUBLIC_URL`. Ask whoever runs the server. Choosing Turn Off and confirming stops every token at once. Turning it on again restores tokens that have not expired.

### Connect and allow

1.  In Mortar, switch to the profile the app should act as.
1.  On the AI Agent (MCP) card, choose the tab for your app and Copy. Copy Setup Prompt copies a short prompt that you can paste into an agent instead.
1.  Follow the steps for your app below. The browser opens Mortar's Connect An AI App page. If you are not signed in, sign in first. Mortar brings you back.
1.  Check the app name, the profile and the address after "Return to". The app chooses its own name, so Mortar marks it "(unverified)". Deny a request that you did not start.
1.  Choose Allow. The request expires after 10 minutes.

### Claude Code

Source: [Claude Code MCP guide](https://code.claude.com/docs/en/mcp#authenticate-with-remote-mcp-servers).

```bash
claude mcp add --transport http mortar <your-mortar-address>/api/mcp
```

Start Claude Code, run `/mcp`, choose `mortar`, then Authenticate. From a shell, `claude mcp login mortar` does the same. The server is added to the current project only. Add `--scope user` to use it in every project. If `mortar` already exists with an `Authorization` header, run `claude mcp remove mortar` first, because Claude Code does not sign in while the header is set.

### Claude Desktop and claude.ai

Source: [custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

1.  Open Customize, then Connectors. Choose Add, then Add custom connector. On Team and Enterprise plans, an Owner adds it under Organization settings, then Connectors, and each member then chooses Connect.
1.  Enter `<your-mortar-address>/api/mcp`. Choose Continue.
1.  Set Sign-in method to "OAuth". Choose "Automatic registration (DCR)". Choose Add, then Connect.

Anthropic's servers make the call, so the Mortar address must be public on port 443. A Mortar that runs on `localhost` cannot be reached this way.

### Codex

Source: [Codex MCP guide](https://developers.openai.com/codex/mcp).

```bash
codex mcp add mortar --url <your-mortar-address>/api/mcp
codex mcp login mortar
```

If the first command already opens the browser, finish the sign-in there. In the Codex TUI, `/mcp` lists the active servers.

### Cursor

Source: [Cursor MCP guide](https://cursor.com/docs/mcp).

Add this to `~/.cursor/mcp.json`, then follow Cursor's sign-in prompt:

```json
{
  "mcpServers": {
    "mortar": {
      "url": "<your-mortar-address>/api/mcp"
    }
  }
}
```

Cursor's desktop app returns to `http://localhost:8787/callback`. A local Mortar server also uses port 8787 by default, so run it on another `PORT`, with `MORTAR_PUBLIC_URL` to match.

### Other app

Add `<your-mortar-address>/api/mcp` as a remote MCP server that uses HTTP and choose its sign-in (OAuth) option. The app must register itself with the server (Dynamic Client Registration) and use a `localhost`, `127.0.0.1`, `[::1]` or `https` return address.

### ChatGPT

Sign-in with ChatGPT is untested, so do not rely on it. ChatGPT on the web cannot use a connection key: its [custom MCP servers](https://developers.openai.com/api/docs/guides/custom-mcp-server) have no setting for a fixed bearer header.

### Connected apps and revoke

Connected Apps on the AI Agent (MCP) card lists each app with its profile, when it connected and when it was last used. Staff see their own apps. The Manager sees all of them. Choose Revoke and confirm to stop one app. It takes effect at once.

### Sign-in problems

| Sign                                                     | Cause                                                                                                                                | Fix                                                                                                                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The browser did not open                                 | The machine has no browser, or the app could not start it.                                                                           | Copy the address the app prints into a browser. Use `claude mcp login mortar --no-browser` or `codex mcp login mortar --no-browser`.                       |
| The browser shows "Invalid client or redirect URI"       | Redirect mismatch, or Mortar no longer knows the app. It forgets an app not allowed within 24 hours, and all apps on database reset. | Start again with a fresh registration: in Claude Code, choose Clear authentication in `/mcp`; in Codex, run `codex mcp logout mortar`. Then sign in again. |
| Sign-in is off: the app gets 401 or 404                  | A Manager turned it off, or the server does not set `MORTAR_PUBLIC_URL`.                                                             | Ask the Manager to choose Turn On. If the card has no Sign In From Your AI App, ask whoever runs the server.                                               |
| A connected app gets 401 after someone revoked it        | Revoke ends that app's tokens.                                                                                                       | Sign in again from the app and choose Allow.                                                                                                               |
| "This request is missing or expired" on the Connect page | The request is over 10 minutes old, or was already answered.                                                                         | Start the sign-in again in the app.                                                                                                                        |

## Advanced: use a connection key

A connection key is one shared secret for an app that cannot sign in. It answers as one chosen profile, whoever uses it. It works with sign-in on or off. On the card, choose Use A Connection Key Instead. A server without `MORTAR_PUBLIC_URL` shows the key controls directly.

### Create the agent key

1.  Open Settings, then Connections. On the AI Agent (MCP) card, choose Use A Connection Key Instead.
1.  Under Answers As, choose the profile the agent will act as. The agent sees exactly what that profile sees, and nothing more. The profile is fixed until you replace the key.
1.  Choose Create Connection.
1.  Mortar shows the Connection Key once. It starts with `mortar_`. Choose Copy now.
1.  Put the key in a password manager before you close the card. After you leave, only the last four characters show ("Ends in").
1.  Choose Test Connection. The card says "Working. The agent can use 5 read-only tools."

Where to keep the key:

- Keep it in a password manager, or in an environment variable on the machine that runs the AI app. Every client section below uses an environment variable where the client allows one.
- Do not keep it in a repository, a chat, a ticket, a screenshot or a shared document.
- Mortar stores only a hash and the last four characters. It cannot show the key again.

Replace the key when someone leaves, when you lose it, or when it leaks. Choose Replace Key and confirm. The old key stops at once. Update every AI app with the new key. To stop the key, choose Turn Off. The agent address then answers 404, unless sign-in is on.

Every app sends the key to `<your-mortar-address>/api/mcp` in this header: `Authorization: Bearer <your-mortar-key>`.

### Claude Code with a key

Source: [Claude Code MCP guide](https://code.claude.com/docs/en/mcp).

Set the key as an environment variable first, then add the server. The single quotes keep `${MORTAR_KEY}` as text, so the key stays out of your saved settings.

```bash
export MORTAR_KEY='<your-mortar-key>'
claude mcp add --transport http --scope user mortar <your-mortar-address>/api/mcp \
  --header 'Authorization: Bearer ${MORTAR_KEY}'
```

`--scope user` makes the server available in every project and keeps it private to you. Leave the flag out for the default, which is this project only. `--scope project` writes `.mcp.json` for the whole team, so use it only with the `${MORTAR_KEY}` form. Run `claude mcp list` to see the status.

### Codex with a key

Source: [Codex MCP guide](https://developers.openai.com/codex/mcp).

Add this to `~/.codex/config.toml`. The CLI, the desktop app and the IDE extension share the file.

```toml
[mcp_servers.mortar]
url = "<your-mortar-address>/api/mcp"
bearer_token_env_var = "MORTAR_KEY"
```

Then set the variable in the shell that starts Codex:

```bash
export MORTAR_KEY='<your-mortar-key>'
```

`bearer_token_env_var` names the variable that holds the token. Codex sends it as `Authorization: Bearer ...`.

### Hermes Agent

Source: [Hermes Agent MCP guide](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp).

Add this to `~/.hermes/config.yaml`:

```yaml
mcp_servers:
  mortar:
    url: '<your-mortar-address>/api/mcp'
    headers:
      Authorization: 'Bearer ${MORTAR_KEY}'
```

Hermes fills in `${MORTAR_KEY}` from the environment, which includes `~/.hermes/.env`. Add this line to that file:

```text
MORTAR_KEY=<your-mortar-key>
```

Restart Hermes. In a running chat, `/reload mcp` reloads the servers from the config.

### Cursor with a key

Source: [Cursor MCP guide](https://cursor.com/docs/mcp). The page now shows under the Grok Build name, and it still names `~/.cursor/mcp.json`.

Cursor can send a fixed header to a remote server, so it needs no bridge. Add this to `~/.cursor/mcp.json`, or to `.cursor/mcp.json` in one project:

```json
{
  "mcpServers": {
    "mortar": {
      "url": "<your-mortar-address>/api/mcp",
      "headers": {
        "Authorization": "Bearer ${env:MORTAR_KEY}"
      }
    }
  }
}
```

`${env:MORTAR_KEY}` reads the variable from the environment of the Cursor process. Start Cursor from a shell where you ran `export MORTAR_KEY='<your-mortar-key>'`, or set the variable for your user account. Restart Cursor after you save the file.

### Claude Desktop and claude.ai with a key

Sources: [custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) and [local servers in Claude Desktop](https://modelcontextprotocol.io/docs/develop/connect-local-servers).

Claude has two ways in. Pick one.

Option A, the connector. It works in claude.ai, Claude Desktop and the phone apps, and needs no extra software.

1.  Open Customize, then Connectors. Choose Add, then Add custom connector. On Team and Enterprise plans, an Owner adds it under Organization settings, then Connectors.
1.  Enter `<your-mortar-address>/api/mcp`. Choose Continue.
1.  Set Sign-in method to "API key". Set Send as to "Authorization: Bearer". Paste `<your-mortar-key>`.
1.  Choose Add, then Connect.

Anthropic's servers make the call, not your computer. The Mortar address must be public on port 443. The live demo is. A Mortar that runs on `localhost` is not. On Team and Enterprise plans, everyone who uses the connector shares the one key and the one profile. A Free plan allows one custom connector.

Option B, the `mcp-remote` bridge. Use it for a Mortar that Anthropic cannot reach, such as one on your own computer or network. It needs [Node.js](https://nodejs.org). In Claude Desktop, open Settings, then Developer, then Edit Config. The file is `claude_desktop_config.json`:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- Linux: `~/.config/Claude/claude_desktop_config.json`

Add this entry, save, and restart Claude Desktop:

```json
{
  "mcpServers": {
    "mortar": {
      "command": "npx",
      "args": ["mcp-remote", "<your-mortar-address>/api/mcp", "--header", "Authorization:${AUTH_HEADER}", "--no-oauth"],
      "env": {
        "AUTH_HEADER": "Bearer <your-mortar-key>"
      }
    }
  }
}
```

Write `Authorization:${AUTH_HEADER}` with no space after the colon. Some clients mangle a space inside `args`, so the space goes in `AUTH_HEADER` instead. `--no-oauth` makes a wrong key fail with an error and stops the bridge from opening a browser sign-in. This file holds the key as text, so keep it private. For a file the bridge reads instead, `mcp-remote` also takes `--header-file`; see its [README](https://github.com/geelen/mcp-remote#custom-headers).

## Test the connection

Ask the AI app: "Which bookings are stalled over 10 days?"

What should happen:

1.  The app asks to run a Mortar tool, `find_bookings`. Some apps put the server name in front, such as `mortar` or `mcp__mortar__find_bookings`. It is read-only, so allow it.
1.  The app calls it with `stalled` on and `minDaysStalled` set to 10. "Over 10 days" means 11 days or more.
1.  The answer starts with a count, such as "7 booking(s) match. Here are up to 6 of them, longest without an update first." One line follows for each booking, up to 6 by default and 12 at most. A line holds the booking id, unit and project, stage, price, booking age, days without an update, who the case waits on, the next step, and the stall reason.
1.  If nothing matches, the answer is "No booking matches that. Widen the filter or try different words."

The wording of the final answer changes by app. The tool and the booking lines do not. All data is synthetic on the live demo. Two more prompts to try: "Who is holding up BK-9001?" and "How many SPAs are expected to be signed this month?" They usually run `get_case` and `get_forecast_summary`.

If the app shows no tools after sign-in, check that it appears under Connected Apps on the card. With a connection key, choose Test Connection first. It checks the server side only.

## Troubleshooting

| Sign                                                                                | Cause                                                                                              | Fix                                                                                                                   |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| AI app says 401, or the body is `{"error":"unauthorized"}`                          | The key is wrong, or someone replaced it. The header may also lack `Bearer `.                      | Copy the key again from your password manager. If it is gone or old, replace the key and update every app.            |
| AI app says 404, or `no route POST /api/mcp`                                        | The connection is off, or the address is wrong.                                                    | Open the AI Agent (MCP) card. If it says Off, choose Create Connection. Check the address ends in `/api/mcp`.         |
| Settings answers 409 "set by the server environment"                                | The server environment sets the connection, and it wins over Settings.                             | Ask whoever runs the server to change `MORTAR_MCP_TOKEN` or `MORTAR_CHANNEL_WEBHOOK_URL`.                             |
| 429 "Too Many Questions At Once. Wait A Moment And Try Again."                      | One address sent over 60 requests in a minute, or over 8 tool calls in a minute.                   | Wait one minute. Ask fewer questions at once.                                                                         |
| 429 "Mortar AI has answered its daily allowance."                                   | The server reached 300 tool calls in a day.                                                        | Try again tomorrow.                                                                                                   |
| Settings answers 429 "Too many changes"                                             | One Manager made over 10 changes in 10 minutes from one address.                                   | Wait a few minutes. The Slack test also waits 10 seconds between tests.                                               |
| Settings answers 403 "manager profile required"                                     | The signed-in profile is not a Manager.                                                            | Switch to the Manager profile in the header.                                                                          |
| 403 "origin not allowed"                                                            | A web page on another site sent the call.                                                          | Use a desktop or command-line client, not a web page.                                                                 |
| Slack card says Needs Attention                                                     | The last test or weekly post failed.                                                               | Choose Send Test Message. If it fails, make a new address in Slack and save it. A good post clears the warning.       |
| Slack says "Paste the full Slack address that starts with https://hooks.slack.com/" | The address is not a `hooks.slack.com` address.                                                    | Copy the address again from Slack's Incoming Webhooks page.                                                           |
| Key lost                                                                            | Mortar cannot show a key again.                                                                    | Choose Replace Key. Save the new key. Update every app.                                                               |
| Key replaced                                                                        | The old key stopped at once.                                                                       | Update every AI app with the new key. Until then each one gets 401.                                                   |
| A change request gets a linking reminder                                            | The Slack member ID has no profile                                                                 | Ask a Manager to check the member ID and link it on the card.                                                         |
| Buttons fail to respond                                                             | Interactivity is off or points at the events route                                                 | Enable Interactivity and use `/api/slack/interactions`.                                                               |
| Only the requester can approve, or the proposal expired                             | The member or link changed, or the approval window closed                                          | Check the link and ask again from the linked Slack account.                                                           |
| Slack says the Request URL did not respond or failed                                | The secret is not saved yet, the Slack Assistant card is off, or the Mortar address is not public. | Save both values on the card first, then choose Retry in Event Subscriptions. A local run cannot be reached by Slack. |
| `@Mortar` gives no answer                                                           | The app is not in the channel, or Event Subscriptions is not verified.                             | Type `/invite @Mortar` in the channel. Check that Event Subscriptions shows Verified.                                 |
| Slack Assistant test says "Slack did not accept the bot token."                     | The token is wrong, or the app was removed from the workspace.                                     | Copy the Bot User OAuth Token again from OAuth and Permissions and save it with the signing secret.                   |
| Slack answers "Mortar is busy. Try again in a minute."                              | Over 8 questions in a minute from the workspace, or Ask Mortar AI's daily allowance is used up.    | Wait a minute, or try again tomorrow.                                                                                 |
| Slack answers "Mortar could not answer right now."                                  | Ask Mortar AI is not set up on the server, or the answer failed.                                   | Check `/api/health`: `assistant` must be true. Ask again.                                                             |

If a request fails in a way this table does not cover, check `/api/health`. Its `mcp`, `channelSummary` and `slackAssistant` fields say whether each connection is on. The incident steps are in [incident-runbook.md](/docs/operations/incident-runbook.md).

## Mortar in Slack

### What Mortar does in Slack

Mortar works with Slack in two ways. The Team Channel posts the weekly summary to one channel when a Manager chooses Send Weekly Summary on the Forecast page. The [Slack assistant](#set-up-the-slack-assistant) answers questions from every booking and hides IC and phone numbers. Mortar never posts on a schedule.

Another option is an AI app that lives in Slack and calls the agent key's read-only door. Two such apps accept a fixed bearer header on a remote MCP server. Their answers come from that app's own model. Whoever asks in the channel sees the answer, so choose the profile with that in mind.

### Claude Tag

Source: [Claude Tag overview](https://claude.com/docs/claude-tag/overview) and [custom connections](https://claude.com/docs/claude-tag/admins/connections/custom).

Claude Tag puts Claude in Slack channels. It needs a Team or Enterprise Claude plan, a paired Slack workspace, and a Claude Owner to set it up. Channel work bills by usage. The Mortar address must be public, because Claude reaches it from Anthropic's cloud.

1.  Create the agent key as above. Copy it.
1.  An Owner sets up Claude Tag at `claude.ai/admin-settings/claude-tag`.
1.  Open Organization settings, then Claude Tag. Under Claude's access, choose the Claude's connectors tab, then Add.
1.  Choose Custom connector and set Credential type to MCP Connector. Choose Add custom connector, enter `<your-mortar-address>/api/mcp`, and choose Verify connector.
1.  Select Fixed headers. Enter `Authorization` as the header name, `Bearer` as the prefix, and `<your-mortar-key>` as the token. Choose Connect.
1.  In a channel, write: `@Claude which bookings are stalled over 10 days?`

Adding the connector from the connectors tab turns it on in every channel. Add it to a bundle, or connect it for one channel, to narrow that. When you replace the key in Mortar, replace the token here too.

### Hermes Agent in Slack

Source: [Hermes Agent Slack guide](https://hermes-agent.nousresearch.com/docs/user-guide/messaging/slack).

Hermes Agent runs a messaging gateway that connects to Slack over Socket Mode. You host it, so it needs no public address. It reads the same `~/.hermes/config.yaml` as the [Hermes Agent section](#hermes-agent) above, so the Mortar tools are available in Slack too.

1.  Add the Mortar server to `~/.hermes/config.yaml` and `MORTAR_KEY` to `~/.hermes/.env`, as in the Hermes section.
1.  Make a Slack app. Hermes can write the manifest: `hermes slack manifest --agent-view --write`.
1.  Turn on Socket Mode. Install the app in the workspace. Copy the bot token (`xoxb-...`) and the app token (`xapp-...`).
1.  Add these to `~/.hermes/.env`, with the Slack Member IDs of the people who may use it:

    ```text
    SLACK_BOT_TOKEN=<your-slack-bot-token>
    SLACK_APP_TOKEN=<your-slack-app-token>
    SLACK_ALLOWED_USERS=<member-ids>
    ```

1.  Start the gateway with `hermes gateway`, or install it as a service with `hermes gateway install`.
1.  In a channel, write `@Hermes Agent which bookings are stalled over 10 days?` In a direct message, no mention is needed.

Follow the Hermes guide for the remaining Slack settings, such as the Messages tab and the event subscriptions.

### What does not work

- Slackbot, Slack's own assistant, can use a remote MCP server. It takes no authentication, Slack identity, or OAuth. It has no fixed bearer header, so it cannot use a connection key. Sign-in with Slackbot is untested. Source: [Slackbot MCP client](https://docs.slack.dev/ai/slackbot-mcp-client/).
- ChatGPT has the same limit. See [ChatGPT](#chatgpt).
