---
paths:
  - 'server/**'
  - 'frontend/**'
  - 'packages/**'
  - '.github/**'
  - 'Dockerfile'
---

# Security rules

Mortar handles synthetic buyer data today and enforces technical controls for buyer-data isolation, fail-closed sessions, advisory AI, and secret hygiene (`docs/agents/invariants.md`, `docs/architecture/security-privacy.md`). Every rule below names a real file or symbol so it can be verified directly in the code.

Contents:

1.  [Rule and reviewer map](#rule-and-reviewer-map)
1.  [Cross-cutting security controls](#cross-cutting-security-controls)
1.  [Changes that need explicit human sign-off](#changes-that-need-explicit-human-sign-off)
1.  [Known gaps](#known-gaps)
1.  [See also](#see-also)

## Rule and reviewer map

| File | Coverage |
| --- | --- |
| `.claude/rules/server.md` | `server/**`: sessions, `canAccessBooking`, locks, `TEST_DATABASE_URL`, AI boundaries |
| `.claude/rules/frontend.md` | `frontend/**`: primitives, tokens, `localStorage` `try/catch`, `VITE_*`, `closedExport.ts` |
| `.claude/rules/core.md` | `packages/**`: purity, `REFERENCE_DATE`, `profiles.ts`, `decide()`, Jev fallback |
| `.claude/rules/supply-chain.md` | `package.json`, `**/package.json`, `bun.lock`, `bunfig.toml`, `.github/**`, `Dockerfile`: lockfile, cooldown, audit, SHA pinning |
| `.claude/agents/buyer-data-auditor.md` | Synthetic buyer data, secret isolation, AI advisory boundary, `TEST_DATABASE_URL`, retention |
| `.claude/agents/api-security-reviewer.md` | `server/` HTTP sessions, scope, persona role checks, SQL locks, input bounds, error mapping |

## Cross-cutting security controls

- **Synthetic data only and masked responses:** Never commit real buyer names, IC numbers (`000000-00-XXXX`), phone numbers (`+60 00-000 XXXX`), or financial statements in code, fixtures, screenshots, logs, or issues. Browser responses mask IC and phone via `withMaskedContact` (`server/db/mappers.ts`), `GET /api/inventory` exposes `{ project, unit }` only, and `ClosedExportRow` (`frontend/src/components/bookings/closedExport.ts`) omits `ic` and `phone` by type.
- **Keep server secrets out of logs and restrict disclosure:** `DATABASE_URL`, `TYPESAFE_API_KEY`, `JEV_PROXY_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `AI_API_KEY`, `AI_BASE_URL` and `WHATSAPP_INTAKE_KEY` are read only on the server and workspace CLI scripts (`server/src/index.ts`, `server/db/cli.ts`, `packages/jev/scripts/precompute.ts`, `server/src/assistant/live-check.ts`). No secret sits in a `VITE_*` variable, `.github/workflows/`, or `Dockerfile`, and `GET /api/health` exposes availability booleans, the AI provider's name and model (`aiProvider`), `jevAnswers`, `jevLastError`, and `commit` only. The Settings MCP key is disclosed once in the create or replace response to a signed-in Manager, and MCP sign-in tokens only in the token endpoint's response; both and the authorization codes are stored as SHA-256 hashes. Never log buyer identifiers, message bodies, document text, or credentials.
- **The WhatsApp intake door:** `POST /api/intake/whatsapp` (`server/src/whatsapp.ts`) takes `Authorization: Bearer <WHATSAPP_INTAKE_KEY>` instead of the cookie, compared with `timingSafeEqual`, on bookings listed in `WHATSAPP_BOOKINGS` only. The pipeline is given the booking ID, so a file with another buyer's IC matches nothing; only the six usual papers record themselves (`WHATSAPP_CHECK` in `packages/core/src/documents/decide.ts`); its answer is built by `whatsappReply` from paper names and counts. The key, message text and file names never reach an error or a log (ADR 0047).
- **Slack's two signed routes:** `POST /api/slack/events` and `POST /api/slack/interactions` take the Slack signature instead of the cookie.
- **Fail-closed sessions and confirmed-case access:** Every `/api/*` route except `GET /api/health`, `/api/session`, the bearer-gated, read-only `/api/mcp` (`server/src/mcp.ts`, a connection key from the environment or `/api/connections` as its one profile, a sign-in token as the person who allowed it, or a scoped agent key from the environment, ADRs 0033, 0037, 0040 and 0048), and the Slack-signed `POST /api/slack/events` (one Manager-chosen profile, read-only assistant, ADR 0038) requires a valid HMAC-SHA256 `mortar_session` cookie (`sessionProfile` in `server/src/app.ts`), returning `401` on missing/invalid cookies and `409` when `X-Mortar-Profile` disagrees with the cookie. Access derives only from confirmed case data via `scopeSnapshot`, `canAccessBooking`, and `currentCaseAssignee` (`packages/core/src/profiles.ts`), never from AI suggestions or `legalFirm`; hidden bookings and inaccessible documents return `404`.
- **Connection role checks.** `PUT` and `DELETE /api/connections/channel`, `POST /api/connections/channel/test`, `POST` and `DELETE /api/connections/mcp`, `POST /api/connections/mcp/test`, and `POST` and `DELETE /api/connections/mcp/sign-in` require a Manager. A person decides an MCP sign-in request only for their own session profile (`server/src/oauth/session.ts`). Any signed-in profile can read `GET /api/connections`.
- **AI stays advisory:** `proposalFromExtraction` (`packages/core/src/jev.ts`), `createDocumentPipeline` (`ai: true` in `packages/core/src/documents/decide.ts`), and read-only Ask MortarAI tools (`server/src/assistant/tools.ts`, fencing messages as untrusted data) never confirm booking events without a person. Document AI backup masks fields via `maskForAi` (`server/src/documents/mask.ts`). Ask MortarAI on Gemini's free tier processes simulated data only. The same holds on `ANTHROPIC_API_KEY` until its no-training terms are confirmed on #676.
- **Safe browser DOM, uploads, and error mapping:** `frontend/src/` has no `dangerouslySetInnerHTML`, `eval(`, `new Function`, or `indexedDB`, and uses `localStorage` for UI/session preferences only (all `localStorage` calls must be wrapped in `try/catch`; `frontend/src/hooks/useTheme.tsx` is not yet wrapped). `POST /api/documents` sniffs magic bytes and serves files with `content-security-policy: sandbox`, `x-content-type-options: nosniff`, and `cache-control: private, no-store` (`server/src/documents/routes.ts`). `server/src/app.ts` maps `SQL.PostgresError` (`22*` to `400`, `23*` to `409`) and never sends raw Postgres errors or stack traces to clients.
- **Isolated test databases and demo reset guard:** Database integration tests read `TEST_DATABASE_URL` only and skip when unset, never reading `DATABASE_URL`. `MORTAR_DEMO_RESET=off` disables demo endpoints with `403` (`isResetEnabled` in `server/src/util.ts`), and `deleteDemoData` (`server/db/reset.ts`) removes `demo_seed` bookings and attached rows without touching visitor bookings, unless a Manager sends an exact `includeAdded: true`.

## Changes that need explicit human sign-off

State the reason in the pull request and ask before merging any change that:

- Bypasses or weakens `sessionProfile`, `X-Mortar-Profile` mismatch `409`, `canAccessBooking`, `scopeSnapshot`, or `mayOpen`, or turns hidden-resource `404` responses into `403`.
- Allows Jev, Ask MortarAI, or document AI (`ai: true` in `decide()`) to confirm a booking event without human action, removes `maskForAi`, or weakens `server/src/assistant/guardrails.ts`.
- Exposes buyer `ic` or `phone` in `closedExport.ts`, `GET /api/inventory`, or unmasked in `GET /api/snapshot` or `POST /api/bookings/import`.
- Adds a secret to `VITE_*`, `Dockerfile`, `.github/workflows/`, or server logs.
- Modifies `deleteDemoData` provenance filtering (`demo_seed`), weakens `deleteBooking` or `undoImport` retention guards (`docs/architecture/security-privacy.md`), or points any test at `DATABASE_URL`.
- Adds a `Floor-Guard-Allow:` commit trailer (`scripts/floor-guard.ts`).

## Known gaps

State these as open gaps rather than implying coverage:

- `readBookingSheet` and `checkBookingDraft` (`packages/core/src/import.ts`) validate format and ranges without checking that imported buyer records are synthetic; keeping real data out of imports is an operator policy.
- No SAST scanner runs in `.github/workflows/ci.yml`.
- No automated 7-year backup or archival job runs in the repository (`docs/operations/monitoring.md`).

## See also

- `docs/agents/invariants.md` and `REVIEW.md`
- `docs/architecture/security-privacy.md` and `docs/architecture/api.md`
- `.github/PULL_REQUEST_TEMPLATE.md` (Buyer Data Checklist)
