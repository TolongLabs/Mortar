# Track B: AI And Connectors

Briefs for orchestrator B. Read `.claude/specs/finals-refinement.md` first: it holds the rules, the loop, the worker choice and the demo facts. Read `.claude/rules/server.md`, `.claude/rules/security.md` and `.claude/rules/supply-chain.md` before any ticket here.

Contents:

1.  [Approach](#approach)
1.  [Contracts](#contracts)
1.  [How To Verify A Server Change](#how-to-verify-a-server-change)
1.  [B1, Provider Swap (#261)](#b1-provider-swap-261)
1.  [B4, MCP Endpoint (#264)](#b4-mcp-endpoint-264)
1.  [B3, Channel Webhook (#263)](#b3-channel-webhook-263)
1.  [B5, Response Headers (#265)](#b5-response-headers-265)
1.  [What The Pitch May Say](#what-the-pitch-may-say)

## Approach

This track makes three claims true so the pitch can say them: the AI layer moves between a cloud provider and a self-hosted model, an agent can read Mortar through MCP, and the one number reaches people in a channel they already use.

Every ticket here is server-side and branches from `main`. None waits for Figma. Order: #261 and #264 first and in parallel, then #265, then #263 after #256 has landed.

**Not in this track:** an AI or machine-learned forecast. The problem statement asks where AI is premature, and the arithmetic forecast is the answer.

## Contracts

- **One tool layer.** `server/src/assistant/tools.ts` is the only place that defines what an assistant or an agent may read. #261 keeps its declarations provider-neutral. #264 registers the same tools. Neither adds a tool that writes.
- **One snapshot path.** Every tool call, from either door, reads through `scopeSnapshot` for one profile and through the same contact masking as `GET /api/snapshot`.
- **Environment variables are the only switches.** No screen sets a provider, an address or a token. Every new variable is added to `docs/operations/environments.md` and `.env.example` with a placeholder.
- **Weekly summary.** #263 formats the data that #256's function returns. It does not compute its own figures.

## How To Verify A Server Change

1.  `bun run verify` is green, with `TEST_DATABASE_URL` set so the database suites run.
1.  `bun run dev`, then exercise the endpoint with `curl` as the ticket's Verify steps say, signed in and signed out.
1.  Confirm `/api/health` shows no key, token or address.
1.  Run `buyer-data-auditor` and `api-security-reviewer` on the diff, and fix what they find.
1.  Update the matching file under `docs/architecture/` and add the decision record the ticket names.

## B1, Provider Swap (#261)

**Estimate:** half a day. **Builder:** the orchestrator writes the adapter seam; AgentRun may draft the tests. **Second Opinion:** yes.

**Start at:** `server/src/assistant/gemini.ts` (the only provider code), `server/src/assistant/index.ts` (the tool loop, four rounds at most), `server/src/assistant/tools.ts` (`TOOL_DECLARATIONS`, `runTool`), `server/src/documents/ai.ts` (`askDocumentAi`), `server/src/index.ts` (where keys are read), `frontend/src/components/settings/HealthCard.tsx`, `docs/decisions/0018-separate-jev-and-gemini.md`, `packages/jev/src/proxyClient.ts`.

**Today:** Ask Mortar AI and the document AI backup call Gemini only. Jev (message reading and scoring) already runs on either the TypeSafe API or a self-hosted model through `JEV_PROXY_URL`.

**Build:**

1.  Name the interface `index.ts` uses from `gemini.ts` and keep Gemini as its first adapter, unchanged in behaviour.
1.  Add a second adapter for the OpenAI-compatible chat completions format with tool calls and a JSON mode. Read that format's current documentation first; do not write it from memory.
1.  `AI_PROVIDER` (`gemini` or `openai-compatible`), `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY`, read in `server/src/index.ts` only. Unset keeps Gemini with the existing variables.
1.  `AI_BASE_URL` must be https, or http on localhost only.
1.  Settings System Status shows the provider's name and model. Never the key or the full address.
1.  Rewrite decision record 0018 and update `docs/architecture/mortar-ai.md`.

**Must not change:** the guardrails in `guardrails.ts`; the system prompt's rules; the 503 with a fallback when no key is set; document AI results still enter `decide()` with `ai: true`, so they stay proposals; the masking in `server/src/documents/mask.ts` runs before any text leaves.

**Tests:** run the existing assistant tests against both adapters through one shared suite; a tool-call round trip on the new adapter with a stubbed HTTP server; an unset provider; an http address that is not localhost is refused at boot.

**Verify:** with `AI_PROVIDER` unset, ask one question in Ask Mortar AI and get a cited answer. With the second adapter pointed at a stub or a self-hosted model, ask the same question. Say on the issue which real model the second adapter was exercised against, or that it was a stub only.

## B4, MCP Endpoint (#264)

**Estimate:** one day. **Builder:** the orchestrator. No worker owns any part of the access path. **Second Opinion:** yes.

**Start at:** `server/src/app.ts` (routing, `sessionProfile`, the session cookie), `server/src/assistant/tools.ts`, `packages/core/src/profiles.ts` (`scopeSnapshot`, `canAccessBooking`), `server/db/mappers.ts` (`withMaskedContact`), `docs/decisions/0008-signed-profile-sessions.md`, `docs/decisions/0019-ask-mortar-ai-read-only-tools.md`, `docs/agents/invariants.md`.

**Prior art:** the owner's Kotak project builds an MCP endpoint in about 110 lines: a factory that registers tools on an `McpServer`, and a route that returns `createMcpHandler(() => server).fetch(request)` from `@modelcontextprotocol/server`. Mortar's server is `Bun.serve`, which is also fetch-based. Check the package's current documentation before building; that project's endpoint is public and has no sign-in, and Mortar's must not copy that.

**Build:**

1.  `/api/mcp`, mounted in `server/src/app.ts`.
1.  Off by default. It exists only when `MORTAR_MCP_TOKEN` is set, at least 32 characters. Without it the route answers 404.
1.  A request must carry the token as a bearer token. Compare in constant time. A missing or wrong token gets 401 with no detail.
1.  `MORTAR_MCP_PROFILE` names the one profile every call runs as. It defaults to `manager` only when `MORTAR_DEMO_RESET` is not `off`; on a host with demo actions off it must be set, or the route stays off.
1.  Register the tools in `server/src/assistant/tools.ts` and only those. Mark each read-only in its annotations.
1.  The same body limit and rate limit the assistant route uses.
1.  A decision record for the second access path, and a new line in `docs/agents/invariants.md` beside the session cookie rule: what the token grants, that it is read-only, and that it is one profile.
1.  `docs/architecture/api.md`, `docs/architecture/security-privacy.md`, `docs/operations/environments.md` and `.env.example`.

**Must not change:** the session cookie remains the only way in for every other route; no tool writes; nothing unmasked leaves; the token never appears in a log, an error or `/api/health`.

**Check before choosing the sign-in:** which sign-in each target client accepts for a remote MCP server. If a client the demo needs cannot send a bearer token, stop and ask the owner; do not put the token in the address without their say.

**Tests:** no token set, 404; wrong token, 401; a booking outside the configured profile's scope is not returned; a response carries a masked IC and phone; the tool list equals the assistant's tool list.

**Verify:** with the token set locally, connect one MCP client and ask which bookings are stalled over 10 days. Compare the answer with Today for the same profile. Then unset the token and confirm 404.

## B3, Channel Webhook (#263)

**Estimate:** half a day. **Builder:** AgentRun, from a full brief. **Depends on:** #256. Low priority.

**Start at:** `server/src/app.ts`, the weekly summary function #256 adds in `packages/core/src/sim/`, `docs/decisions/0005-existing-outreach-channels.md`.

**Build:**

1.  `MORTAR_CHANNEL_WEBHOOK_URL`, read on the server only, https only. Unset means the feature is off.
1.  `POST /api/admin/summary/send`, Manager only, posts the weekly summary as plain text in a JSON body with a `text` field.
1.  The text carries the rate with its numerator and denominator, booked and expected-to-sign value, the count of new stalls, and booking ids. Never a buyer name, IC or phone number.
1.  A five-second timeout. A failed post returns a clear refusal to the Manager and is logged without the address.
1.  Orchestrator A adds the Send Weekly Summary button beside Copy Weekly Summary. It is hidden when the feature is off; expose that as one boolean in the health or settings payload.

**Must not change:** no screen accepts an address. Any visitor can pick Manager on the live site, so an address from a screen would let a visitor make the server call any host.

**Tests:** unset variable, the route answers 404; an http address is refused at boot; the payload contains no name, IC or phone from the fixture; a webhook that times out does not hang the request.

**Verify:** point the variable at a test channel's incoming webhook, send as `manager`, and read the message in the channel. Then send as `sales-nurul-aina` and confirm the refusal.

## B5, Response Headers (#265)

**Estimate:** one hour. **Builder:** AgentRun.

**Start at:** where `server/src/app.ts` builds responses, and the existing sandbox headers on document downloads.

**Build:** on every response: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Content-Security-Policy: frame-ancestors 'none'`. Keep the stricter headers document downloads already carry.

**Must not change:** no wider content security policy on the app shell in this pass; it can break the 3D view, the fonts and the document preview.

**Tests:** one test that an API response and the app shell both carry the four headers.

**Verify:** on the running build, load the Building view, walk into a unit, open a document preview and ask Mortar AI a question. All still work.

## What The Pitch May Say

The pitch and demo preparation (`docs/demo/final/presentation-prep.md`) quotes these, and only once the ticket has merged:

| Claim                                                                     | True when         |
| ------------------------------------------------------------------------- | ----------------- |
| Message reading runs on a cloud API or a self-hosted model, by one setting | True on `main` now |
| Ask Mortar AI and document reading move the same way                      | #261 merged       |
| An agent can read Mortar through MCP, read-only, with one profile's access | #264 merged       |
| The weekly number is posted to the team's channel                         | #263 merged       |
| AI proposes and a person confirms every change                            | True on `main` now |

If a ticket is dropped, the claim is dropped with it, or said as "next".
