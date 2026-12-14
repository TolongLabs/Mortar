# 0038. Mortar answers signed Slack requests from a company-wide view and writes as the linked requester

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff want to ask Mortar questions in Slack and get answers from Mortar's data. Slack sends each mention, direct message and slash command to the app as an HTTP request. Slack cannot hold Mortar's signed session cookie ([0008](0008-signed-profile-sessions.md)), and a Slack user is not a Mortar profile. Ask Mortar AI already answers through scoped, read-only tools ([0019](0019-ask-mortar-ai-read-only-tools.md)), and the MCP door already reads as one configured profile ([0033](0033-mcp-agent-access.md)).

## Decision

`POST /api/slack/events` is a third door that does not use the session cookie. It exists only when Slack is set up, by `SLACK_SIGNING_SECRET` and `SLACK_BOT_TOKEN` or from Settings by a Manager ([0037](0037-connections-from-settings.md)), and the environment wins. A request passes only with a valid Slack signature: HMAC-SHA256 of the timestamp and the raw body with the signing secret, compared in constant time, and a timestamp within 5 minutes. The route acknowledges Slack at once, then runs Ask Mortar AI's read-only tools with the usual guardrails.

The team needs one answer across all desks. Both setup paths use a copy of the Manager demo profile named Mortar. This gives the bot access to every booking without adding a persona. The route ignores any saved `profileId`. A Manager links Slack member IDs to profiles in Settings. Only linked members get write tools. Proposal checks and execution use that linked profile.

`POST /api/slack/interactions` requires the same signed request. Mortar stores the workspace and asking member in the action conversation. Only that member’s Approve click can run a change, and the profile link must still match. The database claims each pending action once and excludes Slack actions from web approvals.

## Consequences

- Anyone in the workspace can ask about any booking, including bookings outside their own desk. Settings and the runbook explain this scope.
- Cancel closes the proposal without a write. Unlinked members can still read.
- The signing secret and the bot token must stay usable, so they are stored server side in plaintext, like the channel address in 0037. They never appear in a response, an error, a log or `/api/health`.
- Outgoing text has IC and phone patterns replaced and booking links turned into plain booking IDs, because Slack is outside Mortar's masking boundary.
- Duplicate deliveries are dropped in process memory for 10 minutes: events by `event_id`, `/mortar` commands by `trigger_id`, so a captured signed request replayed inside the 5-minute window is answered once. A restart forgets them, so a retry or replay that arrives across a restart can be answered twice.
- Slack questions share the assistant's daily allowance and are rate-limited per Slack workspace.
- A deploy that restarts the server drops an answer still in progress.

## Alternatives

| Option                                   | Why not                                                                                        |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| One profile chosen by a Manager          | A desk profile can omit bookings and makes team answers appear to come from a person.          |
| Per-person read scope                    | Would give staff different answers to the same company-wide question.                          |
| Socket Mode instead of an HTTP route     | Needs a long-lived outbound connection per server and a second token type.                     |
| An AI client in Slack calling `/api/mcp` | Works only on clients that send a fixed header, and the answers come from that client's model. |
| Store the secrets encrypted              | The encryption key would live beside them on the same server, so it adds no protection.        |

## References

- [Issue #503](https://github.com/TolongLabs/Mortar/issues/503)
- [Issue #450](https://github.com/TolongLabs/Mortar/issues/450)
- [ADR 0033](0033-mcp-agent-access.md), [ADR 0037](0037-connections-from-settings.md)
- [Connections runbook](/docs/operations/connections-runbook.md)
