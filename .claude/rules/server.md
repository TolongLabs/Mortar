---
paths:
  - 'server/**'
---

# Server rules

The Bun HTTP server and Postgres layer in `server/`. Every route, database transaction, AI call and log boundary here is checkable in the code.

Contents:

1.  [Sessions, authorization and masking](#sessions-authorization-and-masking)
1.  [Transactions, locks and snapshot cache](#transactions-locks-and-snapshot-cache)
1.  [Test databases and demo provenance](#test-databases-and-demo-provenance)
1.  [AI boundaries, secrets and logs](#ai-boundaries-secrets-and-logs)

## Sessions, authorization and masking

- **Slack's two signed routes need no cookie.** `POST /api/slack/events` and `POST /api/slack/interactions` check the Slack signature and timestamp instead.
- **Fail closed on every protected route.** In `server/src/app.ts`, only `GET /api/health` and `/api/session` (`GET`, `POST`, `DELETE`) are public, and `/api/mcp` takes a bearer credential instead of the cookie (`server/src/mcp.ts`: `404` without an environment token, an agent key, a key created through `/api/connections` or sign-in turned on, `401` on a missing or wrong credential, read-only tools as the key's or the signed-in person's profile, and a shorter, masked list for the two agent keys in `server/src/agent-keys.ts`, ADR 0048), `/oauth/*` and `/.well-known/*` serve MCP sign-in without a cookie (`server/src/oauth/`, `404` while sign-in is off, ADR 0040), and `POST /api/slack/events` takes Slack's request signature instead of the cookie (`404` until Slack is set up, `401` on a bad signature or a timestamp more than 5 minutes off, the read-only assistant as one profile, ADR 0038). `POST /api/intake/email` uses Basic authentication without a cookie (`404` when off, `401` for a missing or bad key, `429` after 60 authenticated requests per minute). `POST /api/intake/whatsapp` takes a bearer key without a cookie (`server/src/whatsapp.ts`: `404` without `WHATSAPP_INTAKE_KEY` of 32 characters or more or for a booking not in `WHATSAPP_BOOKINGS`, `401` for a missing or wrong key, `413` over 5 MB a file, 15 MB a request or 20 messages, `429` after 60 authenticated requests per minute), and runs as the booking's sales owner (ADR 0047). Every other `/api/*` route requires a valid HMAC-SHA256 `mortar_session` cookie (`sessionProfile(req)`), returning 401 when absent or invalid and 409 when `X-Mortar-Profile` disagrees with it.
- **Enforce `canAccessBooking` and `scopeSnapshot` on every case read and write.** Never widen access from an AI suggestion or a law firm's name. Inaccessible bookings, messages, events, tasks and linked documents return 404; unlinked documents are visible only to their uploader and Managers (`server/src/documents/routes.ts`).
- **Enforce role checks on server mutations.** `PUT /api/settings`, `PUT` and `DELETE /api/connections/channel`, `POST /api/connections/channel/test`, `POST` and `DELETE /api/connections/mcp`, `POST /api/connections/mcp/test`, `POST` and `DELETE /api/connections/mcp/sign-in`, `POST /api/admin/demo/add`, `POST /api/admin/demo/delete`, `POST /api/admin/summary/send`, `PUT /api/renovation-packages`, layout endpoints (`POST /api/layouts/*`), and `managerFlaggedBy` task flags require `profile.persona === 'manager'` (403 otherwise). `POST /api/bookings/import` and `PUT /api/bookings/:id/renovation` allow only `sales-admin` or `manager`, and `sales-admin` imports force `salesOwner = profile.name`. `PATCH /api/tasks/:id` enforces `canManageTaskStatus`.
- **Mask contact details and keep inventory anonymous.** `GET /api/snapshot` (`server/db/index.ts`) and `POST /api/bookings/import` (`server/src/app.ts`) mask IC and phone via `withMaskedContact` (`server/db/mappers.ts`). `GET /api/inventory` returns `{ project, unit }` pairs only, never buyer names or booking IDs.

## Transactions, locks and snapshot cache

- **Keep mutations atomic under row or advisory locks.** `insertApplication`, `reviewEvent`, `replaceProposal`, `insertTask`, `flagManagerTask`, `updateTaskStatus`, `importBookings`, `undoImport`, `deleteBooking`, and `addDemoData`/`deleteDemoData` run inside SQL transactions with per-booking or advisory locks (`server/db/index.ts`, `server/db/reset.ts`).
- **Keep `SNAPSHOT_READS` and `forgetSnapshot()` accurate.** `createDatabase` caches the snapshot across reads and drops it on any `Database` method not listed in `SNAPSHOT_READS` (`server/db/index.ts`). Add new read-only methods to `SNAPSHOT_READS`, and call `db.forgetSnapshot()` after any raw SQL write such as demo reset.
- **Map Postgres errors safely.** Catch `SQL.PostgresError` in `server/src/app.ts` (SQLSTATE class `22` to 400, class `23` to 409) and never expose raw database error text to the browser.

## Test databases and demo provenance

- **Read `TEST_DATABASE_URL` only in database tests.** Integration suites (`server/db/__tests__/integration.test.ts` and `server/src/documents/__tests__/*.test.ts`) skip when `TEST_DATABASE_URL` is unset and never read `DATABASE_URL`.
- **Preserve visitor records during demo deletion.** `addDemoData` marks inserted rows `demo_seed = true`; `deleteDemoData` (`server/db/reset.ts`) removes only `demo_seed` bookings and rows attached to them, `demo_seed` playbooks, the four demo `meta` keys plus `forecast_model_v1`, and every saved Mortar AI thread (`assistant_chats`). Visitor-created bookings stay untouched unless `includeAdded` is exactly `true`. Respect `MORTAR_DEMO_RESET=off` (`isResetEnabled` in `server/src/util.ts`), returning 403 on real-data deployments.
- **Keep `src` and `db` test runs in separate Bun processes.** `server/package.json` runs `bun --env-file=../.env test src && bun --env-file=../.env test db` because `mock.module('@mortar/core', ...)` in `server/src/__tests__/app.test.ts` leaks across a single process. Do not merge them into one `bun test` call.

## AI boundaries, secrets and logs

- **Keep secrets server-side and handle empty env defaults with `||`.** `WHATSAPP_INTAKE_KEY` and `WHATSAPP_BOOKINGS` are read only in `server/src/index.ts`. `DATABASE_URL`, `TYPESAFE_API_KEY`, `JEV_PROXY_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `AI_API_KEY` and `AI_BASE_URL` are read only in `server/src/index.ts`. Read `JEV_PROXY_MODEL`, `GEMINI_MODEL` and the `AI_*` variables with `||`, not `??`, because `.env.example` ships them empty.
- **Never log buyer data or secrets.** Never log buyer names, IC numbers, phone numbers, message bodies, document text, file names, or API keys. The WhatsApp intake logs one fixed line on failure.
- **Keep Ask MortarAI read-only and bounded.** `server/src/assistant/` queries `scopeSnapshot` through five read-only tools, fences message bodies as untrusted data, and enforces a shared 30 s (`ASSISTANT_TIMEOUT_MS`; 45 s when Today asks booking threads, `threadTimes`) deadline across up to 4 rounds (`MAX_TOOL_ROUNDS`; 6 on the web stream, `MAX_WEB_TOOL_ROUNDS`), and draws a model's own figures only after `composeFigures` (`figures.ts`) has checked each one, returning 503 `{ fallback: true }` on missing key or error.
- **Mask text before document AI backup and keep AI results provisional.** `askDocumentAi` (`server/src/documents/ai.ts`) masks values with `maskForAi` (`server/src/documents/mask.ts`), and `createDocumentPipeline` (`server/src/documents/pipeline.ts`) passes `ai: true` to `decide()` so AI-assisted readings only ever stage proposals. Unlinked documents purge after 72 hours.
