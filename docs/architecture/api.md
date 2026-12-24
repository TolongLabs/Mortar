# API reference

The Bun server (`server/src/app.ts`, `server/src/documents/routes.ts`) exposes a JSON and multipart HTTP API under `/api/*`. Validation uses explicit type guards in `server/src/util.ts` and `server/src/assistant/guardrails.ts` with no third-party schema library.

Contents:

1.  [Authentication and access](#authentication-and-access)
1.  [Routes](#routes)
1.  [Endpoint details](#endpoint-details)
1.  [Write rules and limits](#write-rules-and-limits)
1.  [Error codes](#error-codes)

## Authentication and access

Every `/api/*` route except `/api/session`, `GET /api/health`, `/api/mcp`, `POST /api/slack/events`, `POST /api/slack/interactions`, `POST /api/intake/email` and `POST /api/intake/whatsapp` requires a valid `mortar_session` cookie signed with HMAC-SHA256 (`Max-Age=43200`, `HttpOnly`, `SameSite=Lax`, plus `Secure` when `x-forwarded-proto` or URL protocol is HTTPS). Missing or invalid cookies return `401`. If the browser sends an `X-Mortar-Profile` header that differs from the cookie's profile ID, the server returns `409` so another tab's role switch cannot widen or alter the request's scope.

`/api/mcp` exists only with an environment token, an agent key, a key from Settings or MCP sign-in turned on (otherwise `404`). It takes `Authorization: Bearer <key or access token>` (`401` when missing or wrong; with sign-in on, the `401` carries `WWW-Authenticate: Bearer resource_metadata="...", scope="mortar:read"`). A key runs every call as the configured profile and a sign-in token as the profile of the person who allowed it ([ADR 0033](/docs/decisions/0033-mcp-agent-access.md), [ADR 0037](/docs/decisions/0037-connections-from-settings.md), [ADR 0040](/docs/decisions/0040-mcp-sign-in.md)). No other route accepts either.

Two agent keys open the same route with less ([ADR 0048](/docs/decisions/0048-scoped-agent-read-keys.md)):

| Key                  | Reads                                                              | Tools                                       |
| -------------------- | ------------------------------------------------------------------ | ------------------------------------------- |
| `AGENT_EXTERNAL_KEY` | The bookings in `AGENT_EXTERNAL_BOOKINGS`, each as its sales owner | `get_papers`                                |
| `AGENT_INTERNAL_KEY` | What the sales-admin profile in `AGENT_INTERNAL_PROFILE` may see   | `find_bookings`, `get_case`, `get_my_queue` |

`get_papers` takes `{ bookingId }` and answers one line for each usual paper still in play (`needed`, `to send` or `on file`). A booking it may not read answers exactly as one that does not exist. A tool outside the key's list answers `Tool <name> not found`. Each answer to an agent key puts tokens such as `[NAME_1]`, `[IC_1]` and `[PHONE_1]` in place of the people, IC numbers and phone numbers on the case, and message bodies, event notes and task titles are masked whole (`runFor` in `server/src/agent-keys.ts`).

`POST /api/slack/events` exists only when Slack is set up by `SLACK_SIGNING_SECRET` and `SLACK_BOT_TOKEN` or from Settings (otherwise `404`). It requires Slack's `X-Slack-Signature` over the timestamp and raw body (`401` when missing or wrong, or when `X-Slack-Request-Timestamp` is more than 5 minutes off), answers Slack at once, and posts the read-only assistant's answer as the one configured profile ([ADR 0038](/docs/decisions/0038-slack-assistant.md)).

`POST /api/slack/interactions` exists only when Slack is set up in the same way (otherwise `404`). It requires the same Slack signature and timestamp checks (`401` when missing, wrong or stale, `413` over 64 KiB), answers Slack at once, and posts the result to the payload's `response_url` afterwards. Only the linked requester who asked for an action can approve or cancel it; any other click is answered ephemerally and leaves the shared card unchanged.

The tested connection is Claude Code with a key, added with `claude mcp add --transport http mortar https://<host>/api/mcp --header "Authorization: Bearer <token>"`.

`POST /api/intake/whatsapp` exists only when `WHATSAPP_INTAKE_KEY` (32 characters or more) is set (otherwise `404`). It takes `Authorization: Bearer <key>`, compared with `timingSafeEqual` (`401` when missing or wrong), and touches only the bookings in `WHATSAPP_BOOKINGS` (`404` for any other). It runs as the booking's sales owner, so existing access decides who sees a held file ([ADR 0047](/docs/decisions/0047-whatsapp-group-intake.md)).

Booking-scoped endpoints evaluate `canAccessBooking` (`packages/core/src/profiles.ts`) against the signed session profile and return `404` when a booking is hidden from that profile.

## Routes

### Session and system

| Method   | Path             | Who may call   | Request         | Response                                                                                                   |
| -------- | ---------------- | -------------- | --------------- | ---------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/session`   | Any caller     | None            | `{ profile, profiles }`                                                                                    |
| `POST`   | `/api/session`   | Any caller     | `{ profileId }` | `{ profile }` and sets `mortar_session` cookie                                                             |
| `DELETE` | `/api/session`   | Any caller     | None            | `204` empty body and clears `mortar_session` cookie                                                        |
| `GET`    | `/api/health`    | Any caller     | None            | `{ ok, db, jev, assistant, aiProvider, channelSummary, mcp, mcpSignIn, jevAnswers, jevLastError, commit }` |
| `GET`    | `/api/snapshot`  | Signed-in user | None            | `Snapshot` scoped to `profile`                                                                             |
| `GET`    | `/api/brief`     | Signed-in user | `?peek`         | `{ ready, first, rows }`: bank emails ready to send, and what changed                                      |
| `GET`    | `/api/settings`  | Signed-in user | None            | `{ settings }` (`ProjectSettings`)                                                                         |
| `PUT`    | `/api/settings`  | Manager        | `{ settings }`  | `{ settings }`                                                                                             |
| `GET`    | `/api/inventory` | Signed-in user | None            | `{ held: { project, unit }[] }`                                                                            |

### Connections

| Method   | Path                            | Who may call   | Request                                               | Response                        |
| -------- | ------------------------------- | -------------- | ----------------------------------------------------- | ------------------------------- |
| `GET`    | `/api/connections`              | Signed-in user | None                                                  | `{ channel, mcp, slack }`       |
| `PUT`    | `/api/connections/channel`      | Manager        | `{ url }` (`hooks.slack.com`)                         | Channel object                  |
| `DELETE` | `/api/connections/channel`      | Manager        | None                                                  | Channel object (off)            |
| `POST`   | `/api/connections/channel/test` | Manager        | None                                                  | `{ ok: boolean, error? }`       |
| `POST`   | `/api/connections/mcp`          | Manager        | `{ profileId?: string }`                              | `{ key, mcp }`                  |
| `DELETE` | `/api/connections/mcp`          | Manager        | None                                                  | MCP object (off)                |
| `POST`   | `/api/connections/mcp/test`     | Manager        | None                                                  | `{ ok: true, tools: number }`   |
| `POST`   | `/api/connections/mcp/sign-in`  | Manager        | None                                                  | MCP object (sign-in on)         |
| `DELETE` | `/api/connections/mcp/sign-in`  | Manager        | None                                                  | MCP object (sign-in off)        |
| `PUT`    | `/api/connections/slack`        | Manager        | `{ signingSecret, botToken, profileId }`              | Slack object                    |
| `DELETE` | `/api/connections/slack`        | Manager        | None                                                  | Slack object (off)              |
| `POST`   | `/api/connections/slack/test`   | Manager        | None                                                  | `{ ok, team?, bot?, message? }` |
| `PUT`    | `/api/connections/slack/links`  | Manager        | `{ memberId, profileId }` (`profileId: null` unlinks) | Slack member links map          |

### MCP sign-in

The `/oauth/*` and `/.well-known/*` routes take no cookie, answer with `Cache-Control: no-store` and return `404` while sign-in is off.

| Method   | Path                                                         | Who may call                  | Request                                                                                | Response                                                          |
| -------- | ------------------------------------------------------------ | ----------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `GET`    | `/.well-known/oauth-protected-resource` (also `.../api/mcp`) | Any caller                    | None                                                                                   | Protected resource metadata                                       |
| `GET`    | `/.well-known/oauth-authorization-server`                    | Any caller                    | None                                                                                   | Authorization server metadata                                     |
| `POST`   | `/oauth/register`                                            | Any caller                    | JSON `{ redirect_uris, client_name?, grant_types?, response_types?, scope? }`          | `201` client, no secret                                           |
| `GET`    | `/oauth/authorize`                                           | Any caller                    | Query `client_id`, `redirect_uri`, `response_type`, `code_challenge`, `resource`, more | `302` to `/connect?request=<id>` or to the app with `error`       |
| `POST`   | `/oauth/token`                                               | Registered client             | Form `grant_type` of `authorization_code` or `refresh_token`                           | `{ access_token, token_type, expires_in, refresh_token?, scope }` |
| `POST`   | `/oauth/revoke`                                              | Holder of the token           | Form `token`                                                                           | `200`                                                             |
| `GET`    | `/api/oauth/requests/:id`                                    | Signed-in user                | None                                                                                   | `{ clientName, redirectHost, profile, expiresAt }`                |
| `POST`   | `/api/oauth/requests/:id/decision`                           | Signed-in user, issuer Origin | `{ decision: 'allow' \| 'deny' }`                                                      | `{ redirectTo }`                                                  |
| `GET`    | `/api/oauth/apps`                                            | Signed-in user                | None                                                                                   | `{ apps }`: own grants, or all for a Manager                      |
| `DELETE` | `/api/oauth/apps/:id`                                        | Grant's profile or Manager    | None                                                                                   | `{ ok: true }`, `404` otherwise                                   |

The two request routes return `404` when sign-in is off or the request is expired or decided. The token and registration endpoints answer OAuth error JSON (`{ error }`), `413` over 16 KiB and `429` past their limits ([MCP sign-in API](/docs/TRD.md#mcp-sign-in-api)).

### Assistant

| Method | Path                      | Who may call            | Request                                                        | Response                                                                                                                                                                                                                              |
| ------ | ------------------------- | ----------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `/api/assistant`          | Signed-in user          | `{ question, persona?, bookingId?, page?, history?, image? }`  | `{ answer, citations }`                                                                                                                                                                                                               |
| `POST` | `/api/assistant/stream`   | Signed-in user          | Same assistant request                                         | `text/event-stream` SSE progress/answers                                                                                                                                                                                              |
| `POST` | `/api/mcp`                | Key or access token     | MCP JSON-RPC over Streamable HTTP (`tools/list`, `tools/call`) | Read-only tools, listed by credential. `403` for cross-host `Origin`, `413` over 64 KiB, `429` past 60 requests a minute, counted per IP before auth or per agent key, or past the assistant's tool call limits.                      |
| `POST` | `/api/slack/events`       | Slack request signature | Slack Events API JSON, or a `/mortar` slash command form       | `200` at once (`{ challenge }` for URL verification, an ephemeral line for the slash command); the answer is posted to Slack afterwards. `401` on a bad signature or stale timestamp, `404` until Slack is set up, `413` over 64 KiB. |
| `POST` | `/api/slack/interactions` | Slack request signature | Slack Block Kit `block_actions` form payload                   | `200` at once; the approve or cancel result is posted to `response_url` afterwards, only for the linked requester. `401` on a bad signature or stale timestamp, `404` until Slack is set up, `413` over 64 KiB.                       |

Saved threads (`server/src/assistant/chats.ts`) belong to the signed-in profile: one Today thread per Malaysian day and one thread per booking, with no titles and no rename. Another profile's thread, a Manager asking included, or a booking thread the person can no longer open, answers `404` exactly as a missing thread. `POST /api/assistant/stream` writes them when its body carries `save: true` ([Saved turns](/docs/architecture/mortar-ai.md#saved-turns)).

| Method   | Path                             | Who may call     | Request | Response                                                                                                                                                                                                     |
| -------- | -------------------------------- | ---------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`    | `/api/assistant/chats`           | Signed-in user   | None    | `{ today, earlierDays, bookings }`; each item has `id`, `day` or `bookingId`, `createdAt`, `updatedAt`, `usedAt`, `questionCount`. Deletes threads unused for 90 days.                                       |
| `GET`    | `/api/assistant/chats/:id`       | The thread owner | None    | The thread with `turns`: `{ id, createdAt, question, answer, status, citations, actions, blocks, suggestions }`, or `{ id, createdAt, withheld: true }`.                                                     |
| `GET`    | `/api/assistant/chats/:id/jsonl` | The thread owner | None    | `application/x-ndjson; charset=utf-8` attachment named from the day or booking ID, one JSON turn per line oldest first with no blank lines, using the same access, masking, withholding and proposal states. |
| `DELETE` | `/api/assistant/chats/:id`       | The thread owner | None    | `{ ok: true }`                                                                                                                                                                                               |

A turn whose dependent booking the person can no longer open returns `{ id, createdAt, withheld: true }`. Each action carries its live `status` from the proposal; a new task carries the due date its proposal holds now, a pending one past `expiresAt` reads `expired`, and one whose proposal is gone is left out. Opening a thread unused for 90 days, or reading it as JSONL, returns `404` and never revives it.

### Cases, messages, events, applications, and tasks

| Method   | Path                            | Who may call                     | Request                                                                                             | Response                                 |
| -------- | ------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `POST`   | `/api/messages`                 | Booking access                   | `{ bookingId, senderRole, senderName, body, sentAt? }`                                              | `{ message, extraction, event, reason }` |
| `POST`   | `/api/messages/:id/extract`     | Booking access                   | None                                                                                                | `{ extraction, event }`                  |
| `POST`   | `/api/events`                   | Booking access                   | `{ bookingId, track, kind, applicationId?, document?, note?, occurredOn?, messageId?, reportedBy }` | `CaseEvent`                              |
| `POST`   | `/api/applications`             | Booking access                   | `{ bookingId, bank, banker, note?, occurredOn?, reportedBy }`                                       | `{ application, event }`                 |
| `POST`   | `/api/events/:id/review`        | Booking access                   | `{ decision, reviewer, appointmentOn? }`                                                            | `CaseEvent`                              |
| `POST`   | `/api/bookings/:id/next-action` | Booking access                   | None                                                                                                | `NextActionSuggestion`                   |
| `GET`    | `/api/bookings/:id/playbooks`   | Booking access                   | Optional query `q`                                                                                  | `PlaybookRanking`                        |
| `GET`    | `/api/bookings/:id/signals`     | Booking access                   | None                                                                                                | `BuyerSignals`                           |
| `DELETE` | `/api/bookings/:id`             | Booking access                   | `{ reportedBy }`                                                                                    | `{ removed: id }`                        |
| `POST`   | `/api/bookings/import`          | Sales Admin or Manager           | `{ bookings: BookingDraft[], reportedBy, source? }`                                                 | `{ importId, bookings }`                 |
| `POST`   | `/api/imports/:id/undo`         | Access to all batch rows         | `{ reportedBy }`                                                                                    | `{ removed: string[] }`                  |
| `POST`   | `/api/tasks`                    | Booking access (Manager to flag) | `{ bookingId, action, title, ownerRole, ownerName, dueOn, origin, managerFlaggedBy? }`              | `Task`                                   |
| `PATCH`  | `/api/tasks/:id`                | Task owner or Manager            | `{ status, result?, followUpOn? }`                                                                  | `Task`                                   |

### Documents

| Method | Path                          | Who may call                                | Request                                                       | Response                                                                                                     |
| ------ | ----------------------------- | ------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `POST` | `/api/documents`              | Signed-in user                              | `multipart/form-data` (`file`)                                | `201 { document, result }`                                                                                   |
| `POST` | `/api/documents/text`         | Signed-in user                              | `{ text }`                                                    | `201 { document, result }`                                                                                   |
| `GET`  | `/api/documents/:id/file`     | Booking access (linked) or uploader/Manager | None                                                          | Raw file bytes with sandbox CSP headers                                                                      |
| `GET`  | `/api/bookings/:id/whatsapp`  | Booking access                              | Query `kind=papers\|followup`, `lang=en\|ms`                  | `302` to `https://wa.me/<digits>?text=...`; `400`, `401`, `404` JSON, or a short HTML page for a browser tab |
| `GET`  | `/api/bookings/:id/documents` | Booking access                              | None                                                          | `{ documents }` metadata list                                                                                |
| `POST` | `/api/documents/:id/undo`     | Booking access (subject to `canUndo`)       | None                                                          | `{ event }`                                                                                                  |
| `POST` | `/api/documents/:id/dismiss`  | Uploader or Manager (unlinked only)         | None                                                          | `{ document }` stub                                                                                          |
| `POST` | `/api/documents/:id/link`     | Uploader/Manager + target booking access    | `{ bookingId, kind, document?, applicationId?, occurredOn? }` | `201 { document, event }`                                                                                    |

### WhatsApp intake

| Method | Path                   | Who may call              | Request                                                           | Response               |
| ------ | ---------------------- | ------------------------- | ----------------------------------------------------------------- | ---------------------- |
| `POST` | `/api/intake/whatsapp` | The gateway, with its key | `multipart/form-data`: one `payload` JSON field and up to 6 files | `200 { reply, facts }` |

`payload` is `{ bookingId, messages }`. Each message has `id` (the SHA-256 of the WhatsApp message ID, 64 hex characters), `sentAt`, `role` (`buyer` or `agent`), and one of `file` (the name of its form part), `text` or `mention: true`. Limits: 5 MB a file, 15 MB a request, 20 messages, 60 requests a minute.

- **Papers.** Each file is read as an upload is, narrowed to the group's booking: a file with another buyer's IC matches nothing and waits for staff. Only the six usual papers record themselves. A bank offer, a signed SPA or a signed loan agreement is left for a person, and no offer row is written. The document shows the buyer (or the agent) through WhatsApp as its sender.
- **Text.** A buyer's text is stored as a message with the `whatsapp` channel under the booking's own buyer name, and Mortar AI's reading of it waits for a person. An agent's text is not stored. `GET /api/bookings/:id/signals` leaves `whatsapp` messages out.
- **Repeats.** Each message ID is claimed once in `intake_deliveries`, and given back when its write fails. A repeated batch gets its first answer for 5 minutes, then `{ reply: null }`.
- **Answer.** `facts` is `{ filed, alreadyOnFile, held, refused, needed }`: paper names and counts only. `reply` is the ready sentence from `whatsappReply` (`packages/core/src/whatsappReply.ts`), or `null` for silence (text with no mention, a closed booking, a batch already answered). The answer never holds a name, an IC, an amount, a file name or why a file was held.
- **Errors.** `400` bad request, `401` wrong key, `404` route off or booking not allowed, `413` over a limit, `429` over 60 a minute. No error or log holds the key, a message or a file name.

### Booking flow

| Method | Path                                      | Who may call                       | Request                                                 | Response                                              |
| ------ | ----------------------------------------- | ---------------------------------- | ------------------------------------------------------- | ----------------------------------------------------- |
| `GET`  | `/api/bookings/:id/flow`                  | Booking access                     | None                                                    | Flow view for this persona (next card, banks, papers) |
| `PUT`  | `/api/bookings/:id/flow/drafts`           | Sales Admin, Loan Admin or Manager | `{ banks: [{ bank, banker, bankerEmail? }] }`           | `{ drafts }`; nothing is sent                         |
| `GET`  | `/api/bookings/:id/flow/drafts/:bank/eml` | Booking access                     | None                                                    | Unsent `.eml` with papers attached                    |
| `GET`  | `/api/bookings/:id/flow/papers.zip`       | Sales Admin, Loan Admin or Manager | None                                                    | Zip of papers on file; `404` if none                  |
| `POST` | `/api/bookings/:id/flow/mark-sent`        | Sales Admin, Loan Admin or Manager | `{ banks: [{ bank, banker }] }`                         | `{ results }` per bank; repeat is `already_open`      |
| `PUT`  | `/api/bookings/:id/flow/offers/:offerId`  | Sales Admin, Loan Admin or Manager | `{ bank?, amountRm?, ratePct?, monthlyRm?, acceptBy? }` | Edited `FlowOffer` (new row replaces old)             |
| `POST` | `/api/bookings/:id/flow/decision`         | Sales Admin, Loan Admin or Manager | `{ offerId?, choice, until?, note? }`                   | Refreshed view; `says_yes` records approval           |
| `GET`  | `/api/bookings/:id/flow/spa-draft`        | Booking access                     | None                                                    | eSPA details for eSPA Check; `404` until ready        |
| `POST` | `/api/bookings/:id/flow/spa-review`       | Legal Admin or Manager             | `{ decision, note? }` with `approve` or `send_back`     | Refreshed view                                        |
| `POST` | `/api/bookings/:id/flow/spa-resend`       | Sales Admin, Loan Admin or Manager | None                                                    | Refreshed view after send-back                        |
| `POST` | `/api/bookings/:id/flow/signing-date`     | Sales Admin, Loan Admin or Manager | `{ date }`                                              | Refreshed view; appointment and reminder task         |

Every booking flow route answers `404` when the signed-in person cannot open the booking and `403` when their role may not do that step; only a Manager may pick `keep_trying` or `release` on the decision route. Drafts are `.eml` files marked unsent (`X-Unsent: 1`): Mortar builds each draft and sends nothing, so a person sends it from their own mail app. The buyer's yes (`says_yes`) writes one confirmed `loan_approved` under the booking lock and dismisses a waiting proposal for that bank; a second yes answers `409` ([ADR 0042](/docs/decisions/0042-papers-on-file-and-person-confirms.md)). The SPA step is eSPA Check: Mortar checks the eSPA details before the ministry's portal makes the eSPA, and never drafts the SPA ([ADR 0046](/docs/decisions/0046-simple-booking-flow.md)).

### Admin, renovation packages, and CAD layouts

| Method | Path                           | Who may call           | Request                                | Response                      |
| ------ | ------------------------------ | ---------------------- | -------------------------------------- | ----------------------------- |
| `POST` | `/api/admin/demo/add`          | Manager                | None                                   | `SimulationMeta`              |
| `POST` | `/api/admin/demo/delete`       | Manager                | `{ includeAdded? }`                    | `{ ok: true }`                |
| `POST` | `/api/admin/summary/send`      | Manager                | None                                   | `{ sent: boolean, error? }`   |
| `GET`  | `/api/renovation-packages`     | Signed-in user         | None                                   | `{ packages }`                |
| `PUT`  | `/api/renovation-packages`     | Manager                | `{ packages: RenovationPackage[] }`    | `{ packages }`                |
| `PUT`  | `/api/bookings/:id/renovation` | Sales Admin or Manager | `{ packageId: string \| null }`        | `{ id, renovationPackageId }` |
| `GET`  | `/api/layouts`                 | Signed-in user         | None                                   | `{ plans, rules, siteUnits }` |
| `PUT`  | `/api/layouts/mapping`         | Manager                | `{ rules: LayoutRuleRow[] }`           | `{ rules }`                   |
| `POST` | `/api/layouts/site-plan`       | Manager                | `multipart/form-data` (`file`, `.dxf`) | `{ found, kept, warnings }`   |
| `POST` | `/api/layouts/:name/plan`      | Manager                | `multipart/form-data` (`file`, `.dxf`) | `{ name, rooms, warnings }`   |
| `GET`  | `/api/layouts/unit/:unit`      | Signed-in user         | None                                   | `{ layout, source, plan }`    |

## Endpoint details

- **`GET /api/health`**: `ok` and `db` report a live database ping (`false` on failure, alongside `jevAnswers: null`). `jev` reports whether a live Jev service (`TYPESAFE_API_KEY` or `JEV_PROXY_URL`) is wired; `assistant` reports whether a chat model is configured. `channelSummary` and `mcp` report whether the corresponding connection is configured (`mcp` means a connection key, not an agent key), and `mcpSignIn` whether sign-in is on. `jevLastError` carries the message from the last failed live Jev proxy call (or `null`). `commit` is `RENDER_GIT_COMMIT` or `null` locally.
- **`GET /api/brief`**: `briefRows` (`packages/core/src/brief.ts`) writes one `{ bookingId, line, at }` row for each booking in the profile's `scopeSnapshot` with a confirmed event recorded after the visit's `since` and not later than now, newest first. An event whose `occurredAt` or `recordedAt` is still ahead is left out. The request counts as a [visit](/docs/architecture/data.md#brief-visits); with `?peek` it reads the same visit and writes nothing. No model is called. `ready` holds one `ReadyEmail` for each booking in that scope whose [flow](#booking-flow) card offers this profile `review_drafts` (`readyEmails` in `server/src/flow/routes.ts`), newest completed paper first. It is worked out from the records on each request and nothing about it is stored. Its email is the one the flow page's email screen opens on for the first bank, and holds no IC, phone or account number.
- **`GET /api/snapshot`**: Assembles `bookings`, `applications`, `events`, `tasks`, `meta`, `forecastModel`, `projectSettings`, `units`, `messages`, `playbooks`, and the latest `extractions`, `signals`, and `nextActions` from `jev_answers`. Every snapshot Jev answer carries `source: 'cache'`; `next_action` and `signals` compare the current case hash against the stored `inputHash` and set `stale: true` on mismatch. `scopeSnapshot` (`packages/core/src/profiles.ts`) filters records for the signed-in profile and strips `bookingId` from units the viewer cannot open. `partial: true` marks a snapshot that leaves bookings out.
- **`POST /api/assistant` and `POST /api/assistant/stream`**: Calls the configured chat model ([Provider](/docs/architecture/mortar-ai.md#provider)) using the server's `profile.persona` (overriding any client-supplied persona) and five read-only tools (`find_bookings`, `get_case`, `get_my_queue`, `get_forecast_summary`, `search_playbooks`). Runs up to 4 tool rounds, or 6 on the stream route, under one 30-second deadline (`ASSISTANT_TIMEOUT_MS`), fencing message bodies as untrusted data and stripping unverified booking citations. Accepts PNG, JPEG, or WebP images up to 4 MB. The streaming route also accepts an optional `about` (`reading`, `next_step` or `bank_email`) checked against the session profile's scoped records, returning the same `404` when missing, inaccessible, not a reading or not currently offered as a ready bank email; it emits `block` before calling the model and stands with one plain sentence if no model is configured or the call fails. The streaming route also sends `block` events, the drawings among them ([Analyses](/docs/architecture/mortar-ai.md#analyses): `nearby_projects`, `second_bank`, `nearby_bumiputera`, `nearby_unit_types`, `loans_by_bank`). With no model configured and no `about`, both assistant routes return `503` with `fallback: true`; upstream failures return `503` on the JSON route and an error event inside the HTTP 200 SSE response on the streaming route, so the panel falls back to scripted `askBrain` answers, unless an analysis or `about` block is already drawn, which then stands as the answer. The streaming route sends the answer in `delta` events, takes it back with `reset`, and after a finished answer emits `suggestions` (1 to 3 model-written follow-up questions that passed code checks) before `saved` ([Streaming](/docs/architecture/mortar-ai.md#streaming)).
  Both routes accept an optional `page` object with an exact `name` of `Overview`, `Bookings`, `Case`, `Legal`, `Team`, `Sales Chart`, `Forecast`, `What Works`, `Upload Document`, `Add Bookings` or `Settings`. Only `Case` accepts an optional `bookingId`, trimmed and uppercased to match `BK-` followed by 3 to 6 digits. Invalid values return `400`. On the stream route `from: 'dashboard'` says the person is in Mortar AI and was last on that page; any other `from` returns `400`, and such a page is dropped when the request has a `bookingId` or `about`. Other page fields are ignored. If the signed-in profile cannot access the page booking, the request continues with the page name alone.
- **`POST /api/messages` and `POST /api/messages/:id/extract`**: `POST /api/messages` validates `sentAt` against the booking date and at most `CLOCK_SKEW_MS` (60 s) past `simNow(todayInMalaysia(clock), clock)` (clamping slight skew to `simNow`), inserts the message, runs live-first `jev.extract`, and inserts a provisional `CaseEvent` when proposed on an open booking. `reason` says why a loan update was proposed for no bank, else `null`. `POST /api/messages/:id/extract` re-runs `jev.extract` and swaps any pending proposal atomically via `db.replaceProposal`.
- **`POST /api/events/:id/review`**: Updates a pending `jev` or `document` proposal (`provisional` or `disputed`) under booking and event row locks and writes `event_reviews`. Confirming `spa_appointment_set` requires `appointmentOn` (`YYYY-MM-DD`, on or after `bookingDate`) and prepends `Appointment On <date>` to `note`. Dismissing a document proposal returns the document to unlinked and restarts the 72-hour purge clock.
- **`POST /api/applications`**: Creates `LoanApplication` and its confirmed `loan_submitted` event in one transaction (`db.insertApplication`), returning `409` if that bank already has an undecided application on the booking.
- **`POST /api/bookings/import` and `POST /api/imports/:id/undo`**: `POST /api/bookings/import` normalizes unit codes with `layoutUnit`, rejects invalid drafts (returning up to five row problems), forces `salesOwner` to `profile.name` for `sales-admin`, and checks duplicate units atomically. `POST /api/imports/:id/undo` deletes the batch only while none of its bookings has moved on (`ImportMovedOnError` returns `409`).
- **`DELETE /api/bookings/:id`**: Deletes only an untouched non-seed booking (no extra events, applications, messages, tasks, visitor Jev answers, event reviews, or documents; `409` otherwise) and records a `booking_removals` trace.
- **`POST /api/documents` and `/api/documents/:id/*`**: `POST /api/documents` sniffs magic bytes (JPG, PNG, PDF, DOCX), verifies the file extension matches, purges expired unlinked uploads, deduplicates against already-linked accessible documents by SHA-256 (unless undone, answering `auto`, `proposal` when still open, or `linked` when already attached by hand or confirmed proposal), stores metadata and bytes, and runs `createDocumentPipeline` (`auto`, `proposal`, or `no_match`). `GET /api/documents/:id/file` serves inline for PDF/JPEG/PNG and attachment for DOCX with `content-security-policy: sandbox` and `cache-control: private, no-store`. `POST /api/documents/text` takes a pasted message (up to 20,000 characters, `400` when empty, `413` when longer), stores it as `text/plain`, and runs the same duplicate check and pipeline; it never records automatically, so the result is a `proposal` (or `no_match`) a person confirms, or `linked` when the same message is already on a booking. `POST /api/documents/:id/undo` reverts an auto-applied event to `superseded` within 24 hours.
- **`POST /api/tasks` and `PATCH /api/tasks/:id`**: `POST /api/tasks` deduplicates equivalent open tasks; `managerFlaggedBy` requires Manager and validates `currentCaseAssignee` and `ballInCourt.nextMove` (`409` on change). `PATCH /api/tasks/:id` restricts status changes to the named owner or Manager (`403` otherwise); close-out with `result` or `followUpOn` requires `status: 'done'` and succeeds only once (`409` on `TaskClosedError`).
- **`POST /api/admin/demo/add` and `POST /api/admin/demo/delete`**: Both require Manager and return `403` when `MORTAR_DEMO_RESET` is `off`, `false`, `0`, or `no`. `add` inserts the canonical 140 generated bookings, 9 stories, playbooks, and precomputed Jev cache (`409` if an open visitor booking holds a story unit). `delete` removes seed rows, records attached to demo bookings regardless of their own provenance, associated reviews and Jev answers, demo `meta` keys, and every saved Mortar AI thread; visitor bookings and their records remain. An exact `{ includeAdded: true }` in the body also removes every visitor booking with its records, every `booking_removals` row, and the `imports` rows that keep used numbers from being given again.
- The channel object contains `status` (`off`, `on` or `needs_attention`), `source`, `hint`, `updatedAt` and `lastTest`. The MCP object contains `status` (`off` or `on`), `source`, `profileId`, `keyHint` and `updatedAt`, which describe the key, and `signIn` (`{ status, available, url }`, where `available` means `MORTAR_PUBLIC_URL` is set). The Slack object contains `status` (`off` or `on`), `source`, `profileId`, `tokenHint`, `updatedAt` and `requestUrl`. The source is `env` or `settings`. An off connection has null metadata, and environment connections have null hints and timestamps. Settings hints are `...` followed by the final four characters. Timestamps use ISO 8601.
- All Connections responses set `Cache-Control: no-store`. Environment-managed connections return `409` on changes. The channel, MCP key and Slack change routes share a limit of ten changes per profile and client address in ten minutes. The sign-in switch is outside both rules; turning it on without `MORTAR_PUBLIC_URL` returns `409`.
- A channel address must use HTTPS, contain no username or password, and have at most 500 characters. The channel test posts one line and returns `429` with `Retry-After` within ten seconds of the previous test. `lastTest` holds `{ ok, at }` for the most recent channel test or weekly summary attempt in memory and starts at `null`. Failure sets `needs_attention` and success sets `on`.
- The MCP profile defaults to `manager` and must be a listed profile. Creating a key replaces any existing key and returns the new key once. Both test routes return `404` when their connection is off. Clearing the MCP key turns off `/api/mcp` unless sign-in is on.
- **`POST /api/admin/summary/send`** posts the plain-text weekly summary to the environment webhook, falling back to the address in Settings. It returns `404` when the webhook is unset and `200` with `sent: false` and a retry message when delivery fails. It allows one post attempt per minute and returns `429` inside that window.
- **`GET /api/renovation-packages`, `PUT /api/renovation-packages`, and `PUT /api/bookings/:id/renovation`**: List renovation packages, replace the Manager-configured package catalog, or assign a package (or `null`) to a booking.
- **`GET /api/layouts`, `PUT /api/layouts/mapping`, `POST /api/layouts/site-plan`, `POST /api/layouts/:name/plan`, and `GET /api/layouts/unit/:unit`**: Read and manage parsed CAD DXF floor plans, block/unit mapping rules, and site-plan unit assignments, and resolve a unit's layout (`resolveLayout`).

## Write rules and limits

Case-rule checks apply to staff events, applications, proposal confirmation and document decisions; `signedSpaProblem` is checked for staff events, manual document links and deterministic document decisions, rather than every write route:

- `POST /api/events` takes `messageId` on a bank decision, document or valuation update (`MESSAGE_LOAN_KINDS`) recorded by hand from a message on the same booking (`400` otherwise); a message that already has a confirmed update answers `409`.
- `POST /api/events` and `POST /api/documents/:id/link` refuse `booked` and `loan_submitted` (`400`), require `applicationId` for `loan_approved`, `loan_rejected`, and `valuation_shortfall` (`400`), require a confirmed `spa_signed` before `loan_agreement_signed` or `disbursed` (`400`), and refuse updates on `cancelled`/`lapsed` bookings, second decisions on decided bank applications, or a second signed SPA (`409`). The signed SPA is checked again under the booking's row lock (`oneSigning` in `server/db/index.ts`), so a Confirm and a hand record at the same moment leave one signing.
- `POST /api/events/:id/review` refuses confirming a proposal that violates the case rules or lacks a required `applicationId` (`409`), and refuses reviewing an already-settled proposal (`409`).

Server, payload, and rate limits enforced in code:

| Limit                                | Value                                                          | Where enforced                              |
| ------------------------------------ | -------------------------------------------------------------- | ------------------------------------------- |
| Max HTTP request body size           | 16 MiB                                                         | `server/src/index.ts` (`Bun.serve`)         |
| HTTP idle timeout                    | 120 s                                                          | `server/src/index.ts` (`Bun.serve`)         |
| Session cookie lifetime              | 43,200 s (12 hours)                                            | `server/src/app.ts`                         |
| Booking document upload size         | 15 MiB (+ 64 KiB framing)                                      | `server/src/documents/routes.ts`            |
| Document auto-update undo window     | 24 hours                                                       | `server/src/documents/routes.ts`            |
| Unlinked document byte retention     | 72 hours                                                       | `server/db/documents.ts`                    |
| DXF upload size (floor/site plan)    | 10 MiB (+ 64 KiB framing)                                      | `server/src/app.ts`                         |
| Max layout rules / renovation packs  | 200 rules / 50 packs                                           | `server/src/app.ts`                         |
| Max import batch size                | 1,000 rows                                                     | `server/src/app.ts` (`MAX_IMPORT_ROWS`)     |
| Message body / free text / query     | 5,000 / 300 / 200 chars                                        | `server/src/app.ts`                         |
| Assistant question / history / image | 1,000 chars / 6 turns / 4 MiB                                  | `server/src/assistant/guardrails.ts`        |
| Assistant timeout and tool rounds    | 30 s total, 45 s when it asks threads / 4 rounds, 6 on the web | `server/src/assistant/model.ts`, `index.ts` |
| Assistant rate limit                 | 8 req/min per IP, 300 req/day per instance                     | `server/src/assistant/guardrails.ts`        |
| Agent key tool calls                 | 8 a minute for each agent key                                  | `server/src/mcp.ts`                         |

## Error codes

All JSON errors return `{ "error": "<message>" }` (`error()` in `server/src/util.ts`), except `POST /api/assistant` missing-key fallback (`503 { "fallback": true }`), `CadLayerError` on DXF uploads (`400 { error, found, missing }`), and `POST /api/assistant/stream` SSE `{ type: 'error', message }` events.

| Status | Meaning                                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------- |
| `400`  | Malformed JSON, missing/over-limit fields, invalid dates, `.dxf` parse failure, or SQLSTATE `22*`                   |
| `401`  | Missing or invalid `mortar_session` cookie                                                                          |
| `403`  | Role restriction (`manager`, `sales-admin`), task ownership check, or `MORTAR_DEMO_RESET=off`                       |
| `404`  | Unknown route, unknown ID, hidden booking/document, or booking with no buyer messages (`signals`)                   |
| `409`  | Tab profile mismatch, case-rule refusal, duplicate unit/application, settled review, closed task, or SQLSTATE `23*` |
| `413`  | Document upload exceeds 15 MiB, or a WhatsApp intake request is over its file, size or message limit                |
| `415`  | Unsupported upload type (`.dwg` for layouts, or file bytes/extension not JPG/PNG/PDF/DOCX)                          |
| `429`  | Assistant per-minute or per-day rate limit exceeded, or more than 60 WhatsApp intake requests a minute              |
| `500`  | Unhandled server or Postgres error (logged server-side, never returned raw)                                         |
| `503`  | No chat model configured (`fallback: true`), model timeout/error, or unconfigured optional store                    |

### The WhatsApp redirect

`GET /api/bookings/:id/whatsapp?kind=papers|followup&lang=en|ms` sits behind the session and `canAccess`, like the document file route. The server builds the message from the booking (`papersRequestDraft` over the papers `usualPapers` marks `needed`, or `followUpDraft`) and answers `302` to `https://wa.me/<digits>?text=<encoded>` with `cache-control: private, no-store` and `referrer-policy: no-referrer`. `withSecurityHeaders` keeps a `referrer-policy` a route has set. Only the buyer is reachable: it answers `400` when the draft is for a banker or solicitor, when there is no draft, when `kind` or `lang` is not listed, or when the buyer phone, with every non-digit removed and a leading `0` read as `60`, is not 9 to 15 digits. No request value besides `kind` and `lang` reaches the URL, nothing logs the `Location` header, phone or text, and the snapshot still masks the phone. When the request asks for `text/html` (a click in a browser tab), a `400`, `401`, `404` or `409` is a one-line page in plain words with no phone or message in it; other clients keep the JSON error.
