# 0040. A person connects an AI app to the MCP door by signing in to Mortar with OAuth 2.1

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

A connection key reads as the one profile a Manager chose, so everyone who holds it sees the same cases ([0033](0033-mcp-agent-access.md)). AI apps expect MCP's standard authorization: discovery from a `401`, client registration, a browser consent and a short-lived token. A person's agent must see what that person sees and write nothing. The installed MCP SDK provides discovery metadata and bearer checks, and no authorization server.

## Decision

Mortar is its own OAuth 2.1 authorization server for `/api/mcp`: public clients register through Dynamic Client Registration, a person with a signed session allows the app, and PKCE (S256) codes are exchanged for opaque tokens bound to that person's profile and to the `<MORTAR_PUBLIC_URL>/api/mcp` resource. Access tokens last 1 hour, refresh tokens 30 days and rotate on every use, and only SHA-256 hashes are stored. Sign-in is off until `MORTAR_PUBLIC_URL` is set and a Manager turns it on.

## Consequences

- Each app reads with its person's scope, and that person or a Manager revokes it on its own.
- Reusing a code or a refresh token revokes the grant, and turning sign-in off stops every token at once; turning it on again restores those that have not expired.
- Mortar owns the registration, authorize, token and revoke endpoints and their security, including open registration, which is rate limited and capped.
- A grant outlives the browser session that created it, and each refresh gives another 30 days.
- The demo profile selector is not identity verification, so sign-in proves no more about a person than the session cookie does ([0008](0008-signed-profile-sessions.md)).

## Alternatives

| Option                        | Why not                                                                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Connection keys only          | A key is fixed to one profile, has to be copied by hand, and cannot serve apps that expect browser sign-in.                   |
| An external identity provider | It adds a service and accounts that Mortar's demo profiles do not have, and each token would still need mapping to a profile. |
| Client ID Metadata Documents  | The server would fetch a URL an unauthenticated caller chose, which needs SSRF guards, so only registration is offered.       |
| Self-contained signed tokens  | Revoking one, or switching sign-in off, would not stop it before it expired.                                                  |

## References

- Issue #514.
- [`server/src/oauth/`](/server/src/oauth/public.ts) and [`server/db/oauth.ts`](/server/db/oauth.ts): endpoints, consent and storage.
- [`server/src/mcp.ts`](/server/src/mcp.ts): `createMcpRoute` accepts either credential.
- [`server/src/__tests__/oauth.test.ts`](/server/src/__tests__/oauth.test.ts): validation, rotation, reuse, scope and secret handling.
- [MCP sign-in API](/docs/TRD.md#mcp-sign-in-api).
