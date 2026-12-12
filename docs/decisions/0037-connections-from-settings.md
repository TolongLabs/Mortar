# 0037. Managers configure the team channel and MCP access in Settings when the environment leaves them unset

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

A Manager needs to connect a Slack channel and an agent without access to the server environment. Deployment operators can also configure these connections for the whole deployment. The agent uses the read-only, profile-scoped endpoint in [ADR 0033](0033-mcp-agent-access.md).

## Decision

Mortar lets signed-in Managers save the incoming webhook address and create or replace an MCP key in Settings, with `MORTAR_CHANNEL_WEBHOOK_URL` and `MORTAR_MCP_TOKEN` taking precedence for their connections. The server generates the MCP key with 256 random bits, stores its SHA-256 hash and displays the key once in the create or replace response to the signed-in Manager. The Manager chooses the MCP profile, which defaults to `manager`. This replaces the rule in ADR 0033 and the invariants that the token never appears in a response.

## Consequences

- The one-time create or replace response is the disclosure boundary for the Settings key under ADR 0033. The key stays out of errors, logs, health, snapshots and assistant responses.
- The webhook address stays server side in plaintext. Its encryption key would live in the same database, so encryption would add no protection.
- An address saved from Settings must be a Slack incoming webhook on `hooks.slack.com`, so a signed-in Manager cannot make the server post to any other host. The environment address may be any https address.
- Plain SHA-256 is sufficient for the MCP key because it contains 256 random bits.
- The audit trail holds the connection kind, action, acting profile and time.

## Alternatives

| Option                         | Why not                                                                     |
| ------------------------------ | --------------------------------------------------------------------------- |
| Environment configuration only | A Manager would need deployment access to change either connection.         |
| Manager-supplied MCP keys      | Server generation guarantees 256 bits of randomness for every Settings key. |

## References

- [Issue #441](https://github.com/TolongLabs/Mortar/issues/441)
- [ADR 0033](0033-mcp-agent-access.md)
- [Connections API](/docs/architecture/api.md#connections)
