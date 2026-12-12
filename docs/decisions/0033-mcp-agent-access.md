# 0033. An agent reads Mortar through a token-gated, read-only MCP endpoint as one profile

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff increasingly work through AI agents, and an agent client cannot hold Mortar's signed session cookie: it has no browser and no sign-in screen. The signed cookie is the only way into every other route ([0008](0008-signed-profile-sessions.md)), and Ask Mortar AI already reads through five scoped, read-only tools ([0019](0019-ask-mortar-ai-read-only-tools.md)). A second door must not widen what any caller can see or let anything write.

## Decision

`/api/mcp` serves the Model Context Protocol over Streamable HTTP (`@modelcontextprotocol/server`), registering exactly the tools in `server/src/assistant/tools.ts`, each marked read-only. It accepts a bearer token compared in constant time and runs every call as the configured profile through the same `scopeSnapshot` and masked snapshot as every other read. The credential comes from the environment or Settings, as specified in [0037](0037-connections-from-settings.md).

## Consequences

- An agent sees what that one profile sees, and nothing it can call writes; a person still confirms every change in the app.
- An environment token has at least 32 characters and rotation takes effect on restart. With demo actions on, its profile defaults to the Manager. With `MORTAR_DEMO_RESET=off`, enabling the environment credential requires `MORTAR_MCP_PROFILE`.
- The token opens `/api/mcp` only; every other route still requires the session cookie.
- The client must send a custom `Authorization` header. Claude Code is the tested client. Connectors that take only OAuth or no sign-in, such as ChatGPT, cannot use it; claude.ai and Claude Desktop custom connectors can, through their API key option, when the address is public.
- Per-person agent access would need OAuth, which this does not provide.

## Alternatives

| Option                                  | Why not                                                                                               |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| No agent access                         | Agents could not read Mortar at all, and the claim that they can would be untrue.                     |
| An agent signs in with a session cookie | Agent clients send headers, not cookies, and a cookie would carry every session route with it.        |
| OAuth per person                        | Real single sign-on is out of scope for this pass; a token and one profile is the smallest safe door. |
| The token in the address                | An address lands in logs and history; a bearer header does not.                                       |
| New agent-only tools                    | A second tool set could drift from the assistant's scope and masking.                                 |

## References

- Issue #264.
- [`server/src/mcp.ts`](/server/src/mcp.ts): `createMcpRoute`, `hasToken`, `readMcpOptions`.
- [`server/src/app.ts`](/server/src/app.ts): `/api/mcp` answered before the session check.
- [`server/src/__tests__/mcp.test.ts`](/server/src/__tests__/mcp.test.ts): 404, 401, scope, masking and tool-list tests.
- [`docs/architecture/api.md`](/docs/architecture/api.md) and [`docs/architecture/security-privacy.md`](/docs/architecture/security-privacy.md).
