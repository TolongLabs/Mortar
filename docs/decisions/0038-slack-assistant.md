# 0038. Slack's signed request and one Manager-chosen profile decide what the Slack assistant may read

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff want to ask Mortar questions in Slack and get answers from Mortar's data. Slack sends each mention, direct message and slash command to the app as an HTTP request. Slack cannot hold Mortar's signed session cookie ([0008](0008-signed-profile-sessions.md)), and a Slack user is not a Mortar profile. Ask Mortar AI already answers through scoped, read-only tools ([0019](0019-ask-mortar-ai-read-only-tools.md)), and the MCP door already reads as one configured profile ([0033](0033-mcp-agent-access.md)).

## Decision

`POST /api/slack/events` is a third door that does not use the session cookie. It exists only when Slack is set up, by `SLACK_SIGNING_SECRET` and `SLACK_BOT_TOKEN` or from Settings by a Manager ([0037](0037-connections-from-settings.md)), and the environment wins. A request passes only with a valid Slack signature: HMAC-SHA256 of the timestamp and the raw body with the signing secret, compared in constant time, and a timestamp within 5 minutes. The route answers Slack at once, then runs the existing assistant, with its guardrails and read-only tools, as the one profile the Manager chose (default `manager`), and posts the answer back with the bot token.

## Consequences

- Everyone in the Slack workspace sees what the chosen profile sees. There is no per-person scope. Settings and the runbook say so.
- Nothing from Slack writes to Mortar. A person still confirms every change in the app.
- The signing secret and the bot token must stay usable, so they are stored server side in plaintext, like the channel address in 0037. They never appear in a response, an error, a log or `/api/health`.
- Outgoing text has IC and phone patterns replaced and booking links turned into plain booking IDs, because Slack is outside Mortar's masking boundary.
- Duplicate deliveries are dropped in process memory for 10 minutes: events by `event_id`, `/mortar` commands by `trigger_id`, so a captured signed request replayed inside the 5-minute window is answered once. A restart forgets them, so a retry or replay that arrives across a restart can be answered twice.
- Slack questions share the assistant's daily allowance and are rate-limited per Slack workspace.
- A deploy that restarts the server drops an answer still in progress.

## Alternatives

| Option                                    | Why not                                                                                        |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Per-person access mapped from Slack users | Needs a Slack-user-to-profile mapping and its own trust rules; out of scope for this pass.     |
| Socket Mode instead of an HTTP route      | Needs a long-lived outbound connection per server and a second token type.                     |
| An AI client in Slack calling `/api/mcp`  | Works only on clients that send a fixed header, and the answers come from that client's model. |
| Store the secrets encrypted               | The encryption key would live beside them on the same server, so it adds no protection.        |

## References

- [Issue #450](https://github.com/TolongLabs/Mortar/issues/450)
- [ADR 0033](0033-mcp-agent-access.md), [ADR 0037](0037-connections-from-settings.md)
- [Connections runbook](/docs/operations/connections-runbook.md)
