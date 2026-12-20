# API reference

The Bun server (`server/src/app.ts`, `server/src/documents/routes.ts`) exposes a JSON and multipart HTTP API under `/api/*`. Validation uses explicit type guards in `server/src/util.ts` and `server/src/assistant/guardrails.ts` with no third-party schema library.

Contents:

1.  [Authentication and access](#authentication-and-access)
1.  [Routes](#routes)
1.  [Endpoint details](#endpoint-details)
1.  [Write rules and limits](#write-rules-and-limits)
1.  [Error codes](#error-codes)

## Authentication and access

Every `/api/*` route except `/api/session`, `GET /api/health`, `/api/mcp`, `POST /api/slack/events`, `POST /api/slack/interactions` and `POST /api/intake/email` requires a valid `mortar_session` cookie signed with HMAC-SHA256 (`Max-Age=43200`, `HttpOnly`, `SameSite=Lax`, plus `Secure` when `x-forwarded-proto` or URL protocol is HTTPS). Missing or invalid cookies return `401`. If the browser sends an `X-Mortar-Profile` header that differs from the cookie's profile ID, the server returns `409` so another tab's role switch cannot widen or alter the request's scope.

`/api/mcp` exists only with an environment token, a key from Settings or MCP sign-in turned on (otherwise `404`). It takes `Authorization: Bearer <key or access token>` (`401` when missing or wrong; with sign-in on, the `401` carries `WWW-Authenticate: Bearer resource_metadata="...", scope="mortar:read"`). A key runs every call as the configured profile and a sign-in token as the profile of the person who allowed it ([ADR 0033](/docs/decisions/0033-mcp-agent-access.md), [ADR 0037](/docs/decisions/0037-connections-from-settings.md), [ADR 0040](/docs/decisions/0040-mcp-sign-in.md)). No other route accepts either.

`POST /api/slack/events` exists only when Slack is set up by `SLACK_SIGNING_SECRET` and `SLACK_BOT_TOKEN` or from Settings (otherwise `404`). It requires Slack's `X-Slack-Signature` over the timestamp and raw body (`401` when missing or wrong, or when `X-Slack-Request-Timestamp` is more than 5 minutes off), answers Slack at once, and posts the read-only assistant's answer as the one configured profile ([ADR 0038](/docs/decisions/0038-slack-assistant.md)).

`POST /api/slack/interactions` exists only when Slack is set up in the same way (otherwise `404`). It requires the same Slack signature and timestamp checks (`401` when missing, wrong or stale, `413` over 64 KiB), answers Slack at once, and posts the result to the payload's `response_url` afterwards. Only the linked requester who asked for an action can approve or cancel it; any other click is answered ephemerally and leaves the shared card unchanged.

The tested connection is Claude Code with a key, added with `claude mcp add --transport http mortar https://<host>/api/mcp --header "Authorization: Bearer <token>"`.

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
| `POST` | `/api/mcp`                | Key or access token     | MCP JSON-RPC over Streamable HTTP (`tools/list`, `tools/call`) | Five read-only tools as the credential's profile. `403` for cross-host `Origin`, `413` over 64 KiB, `429` past 60 requests per IP per rolling minute before auth or the assistant's tool call limits.                                 |
| `POST` | `/api/slack/events`       | Slack request signature | Slack Events API JSON, or a `/mortar` slash command form       | `200` at once (`{ challenge }` for URL verification, an ephemeral line for the slash command); the answer is posted to Slack afterwards. `401` on a bad signature or stale timestamp, `404` until Slack is set up, `413` over 64 KiB. |
| `POST` | `/api/slack/interactions` | Slack request signature | Slack Block Kit `block_actions` form payload                   | `200` at once; the approve or cancel result is posted to `response_url` afterwards, only for the linked requester. `401` on a bad signature or stale timestamp, `404` until Slack is set up, `413` over 64 KiB.                       |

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

### Booking flow

| Method | Path                                      | Who may call                       | Request                                                 | Response                                                                                                               |
| ------ | ----------------------------------------- | ---------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/bookings/:id/flow`                  | Booking access                     | None                                                    | Flow view for this persona (next card, banks, papers, `didCount`, and `option` when present)                           |
| `GET`  | `/api/flow/needs`                         | Signed-in user                     | None                                                    | `{ bookings, nothingCount }` of surviving needs per accessible booking                                                 |
| `GET`  | `/api/flow/options`                       | Signed-in user                     | None                                                    | `{ options }` map of `{ paidSen, limitSen }` by booking ID for accessible bookings with an option record               |
| `POST` | `/api/bookings/:id/flow/option/slip`      | Sales Admin, Loan Admin or Manager | `multipart/form-data` (`file`)                          | Refreshed view; reads slip text without AI, stores document, appends `option` snapshot (`409` if settled or duplicate) |
| `POST` | `/api/bookings/:id/flow/option`           | Sales Admin, Loan Admin or Manager | `{ paidSen?, slipDate?, reference?, endsOn? }`          | Refreshed view; appends `option` snapshot (`409` if closed, signed, or editing confirmed fields)                       |
| `POST` | `/api/bookings/:id/flow/option/confirm`   | Sales Admin or Manager             | `{ optionId, paidSen }`                                 | Refreshed view; appends `option_confirmed` (`409` if stale, null/zero, confirmed, or over 5% limit)                    |
| `PUT`  | `/api/bookings/:id/flow/drafts`           | Sales Admin, Loan Admin or Manager | `{ banks: [{ bank, banker, bankerEmail? }] }`           | `{ drafts }`; nothing is sent                                                                                          |
| `GET`  | `/api/bookings/:id/flow/drafts/:bank/eml` | Booking access                     | None                                                    | Unsent `.eml` with papers attached                                                                                     |
| `GET`  | `/api/bookings/:id/flow/papers.zip`       | Booking access                     | None                                                    | Zip of papers on file; `404` if none                                                                                   |
| `POST` | `/api/bookings/:id/flow/mark-sent`        | Sales Admin, Loan Admin or Manager | `{ banks: [{ bank, banker }] }`                         | `{ results }` per bank; repeat is `already_open`                                                                       |
| `PUT`  | `/api/bookings/:id/flow/offers/:offerId`  | Sales Admin, Loan Admin or Manager | `{ bank?, amountRm?, ratePct?, monthlyRm?, acceptBy? }` | Edited `FlowOffer` (new row replaces old)                                                                              |
| `POST` | `/api/bookings/:id/flow/decision`         | Sales Admin, Loan Admin or Manager | `{ offerId?, choice, until?, note? }`                   | Refreshed view; `says_yes` records approval                                                                            |
| `POST` | `/api/bookings/:id/flow/espa-details`     | Sales Admin, Loan Admin or Manager | `{ buyer, witness }`                                    | Refreshed view; saves `espa_details` (`409` once approved or keyed)                                                    |
| `GET`  | `/api/bookings/:id/flow/spa-draft`        | Booking access                     | None                                                    | eSPA details for eSPA Check; `404` until ready                                                                         |
| `POST` | `/api/bookings/:id/flow/spa-review`       | Legal Admin or Manager             | `{ decision, note? }` with `approve` or `send_back`     | Refreshed view (`approve` returns `409` while any buyer or witness eSPA detail is missing)                             |
| `POST` | `/api/bookings/:id/flow/spa-resend`       | Sales Admin, Loan Admin or Manager | None                                                    | Refreshed view after send-back                                                                                         |
| `POST` | `/api/bookings/:id/flow/keyed-into-hims`  | Sales Admin, Loan Admin or Manager | None                                                    | Refreshed view; confirmed `spa_appointment_set` event and `Check who has signed` task                                  |
| `POST` | `/api/bookings/:id/flow/buyer-ready`      | Sales Admin, Loan Admin or Manager | None                                                    | Refreshed view; `buyer_ready` record (`409` unless keyed or if already ready)                                          |
| `POST` | `/api/bookings/:id/flow/signers`          | Sales Admin, Loan Admin or Manager | `{ who, on? }` (`buyer`, `buyer_witness`, `developer`)  | Refreshed view; `signer_signed` record (`409` unless ready or if already signed)                                       |
| `POST` | `/api/bookings/:id/flow/signers/untick`   | Sales Admin, Loan Admin or Manager | `{ who }`                                               | Refreshed view; `signer_unticked` record (`409` after `spa_signed`, if unsigned, or > 24 h)                            |

Every booking flow route answers `404` when the signed-in person cannot open the booking and `403` when their role may not do that step; only a Manager may pick `keep_trying` or `release` on the decision route. Drafts are `.eml` files marked unsent (`X-Unsent: 1`): Mortar builds each draft and sends nothing, so a person sends it from their own mail app. The buyer's yes (`says_yes`) writes one confirmed `loan_approved` under the booking lock and dismisses a waiting proposal for that bank; a second yes answers `409` ([ADR 0042](/docs/decisions/0042-papers-on-file-and-person-confirms.md)). The SPA step is eSPA Check: Mortar checks the eSPA details before HIMS makes the eSPA, and never drafts the SPA ([ADR 0046](/docs/decisions/0046-simple-booking-flow.md), [ADR 0048](/docs/decisions/0048-espa-signing-end.md)).

`POST /api/bookings/:id/flow/option/slip` validates booking access, role, and an open, unsigned, unconfirmed booking before reading the uploaded PDF, JPG, PNG, or DOCX file (up to 15 MB) with the fixed plain-text reader `readSlip` (no AI; slip text is never stored, logged, or sent to any AI). It stores the file in `documents` and `document_files` without a `doc_type` paper kind (so deposit slips never count toward `papersOnFile`) and appends a full `option` snapshot under the booking lock, dismissing the stored document if the locked check refuses (`409`). When adding a second slip while unconfirmed, `amountSen` adds to the prior `paidSen`, or sets `paidSen` to `null` if either amount is unread. `POST /api/bookings/:id/flow/option` accepts `{ paidSen?, slipDate?, reference?, endsOn? }` (`paidSen` integer `> 0`, `reference` up to 60 chars with runs of 6 or more digits masked before storing and never logged or echoed); once confirmed, only `endsOn` may change (`409` otherwise). `POST /api/bookings/:id/flow/option/confirm` checks `{ optionId, paidSen }` inside the booking lock so confirmation binds to the exact snapshot and total seen by Sales Admin or Manager (`409` on mismatch, null or non-positive amount, over 5% limit via `overOptionLimit`, or prior confirmation). `FlowView.option` is present only when an `option` record exists, and `GET /api/flow/options` supplies `{ paidSen, limitSen }` per accessible booking for the Bookings list.

`POST /api/bookings/:id/flow/espa-details` accepts `{ buyer, witness }` (11 fields: buyer `address`, `postcode`, `city`, `state`, `country`, `citizenship`, `race`, and witness `name`, `ic`, `mobile`, `email`), returning `409` once Legal has approved or the booking is keyed into HIMS. Race and citizenship are stored in `flow_records` only, never sent to any AI, and never logged; sensitive `espa_details` values (all except `city`, `state`, and `country`) are masked in AI paths and omitted from server errors and logs. `POST /api/bookings/:id/flow/keyed-into-hims` records the confirmed `spa_appointment_set` event dated today (`Sent For Signing On <today>`) along with a `Check who has signed` task due 3 working days later. `FlowView` includes `didCount` (the total number of confirmed case events and flow records in `didAll`, from which `didThis` takes its newest three items), `espaDetails` (`groups` and `missing` when visible), `message` (the iDsaya reminder text on `buyer_not_ready`), and `signers` (with `canUntick` when ticked within 24 hours and no `spa_signed` event exists).

`GET /api/flow/needs` evaluates `canAccessBooking` once over a shared assignment context for the signed-in profile, loads flow records and documents for all scoped bookings in fixed batch queries (`listForBookings`, `documentsForBookings`), and builds each card and action list in memory. It runs `needsFrom(card)` and `filterNeeds(needs, actions)` (`packages/core/src/flow/needs.ts`) so each booking retains only needs whose action is in the viewer's `actions` (with `tick_signer` granting `open_case` for `signing_waiting`). It returns `cache-control: private, no-store` with `{ bookings, nothingCount }`, where `bookings` lists `{ bookingId, buyerFirstName, unit, card, actions, needs, espaMissing, option? }` (`option` is `{ paidSen, limitSen }` when present) for bookings with at least one surviving need, and `nothingCount` counts scoped bookings with zero surviving needs without exposing their details.

### Admin, renovation packages, and CAD layouts

| Method | Path                           | Who may call           | Request                                | Response                      |
| ------ | ------------------------------ | ---------------------- | -------------------------------------- | ----------------------------- |
| `POST` | `/api/admin/demo/add`          | Manager                | None                                   | `SimulationMeta`              |
| `POST` | `/api/admin/demo/delete`       | Manager                | None                                   | `{ ok: true }`                |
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

- **`GET /api/health`**: `ok` and `db` report a live database ping (`false` on failure, alongside `jevAnswers: null`). `jev` reports whether a live Jev service (`TYPESAFE_API_KEY` or `JEV_PROXY_URL`) is wired; `assistant` reports whether `GEMINI_API_KEY` is set. `channelSummary` and `mcp` report whether the corresponding connection is configured (`mcp` means a key), and `mcpSignIn` whether sign-in is on. `jevLastError` carries the message from the last failed live Jev proxy call (or `null`). `commit` is `RENDER_GIT_COMMIT` or `null` locally.
- **`GET /api/snapshot`**: Assembles `bookings`, `applications`, `events`, `tasks`, `meta`, `forecastModel`, `projectSettings`, `units`, `messages`, `playbooks`, and the latest `extractions`, `signals`, and `nextActions` from `jev_answers`. Every snapshot Jev answer carries `source: 'cache'`; `next_action` and `signals` compare the current case hash against the stored `inputHash` and set `stale: true` on mismatch. `scopeSnapshot` (`packages/core/src/profiles.ts`) filters records for the signed-in profile and strips `bookingId` from units the viewer cannot open.
- **`POST /api/assistant` and `POST /api/assistant/stream`**: Calls Google Gemini (`server/src/assistant/`) using the server's `profile.persona` (overriding any client-supplied persona) and five read-only tools (`find_bookings`, `get_case`, `get_my_queue`, `get_forecast_summary`, `search_playbooks`). Runs up to 4 tool rounds under one 30-second deadline (`ASSISTANT_TIMEOUT_MS`), fencing message bodies as untrusted data and stripping unverified booking citations. Accepts PNG, JPEG, or WebP images up to 4 MB. With no `GEMINI_API_KEY` both assistant routes return `503` with `fallback: true`; upstream failures return `503` on the JSON route and an error event inside the HTTP 200 SSE response on the streaming route, so the panel falls back to scripted `askBrain` answers.
  Both routes accept an optional `page` object with an exact `name` of `Overview`, `Bookings`, `Case`, `Legal`, `Team`, `Sales Chart`, `Forecast`, `Upload Document`, `Add Bookings` or `Settings`. Only `Case` accepts an optional `bookingId`, trimmed and uppercased to match `BK-` followed by 3 to 6 digits. Invalid values return `400`. Other page fields are ignored. If the signed-in profile cannot access the page booking, the request continues with the page name alone.
- **`POST /api/messages` and `POST /api/messages/:id/extract`**: `POST /api/messages` validates `sentAt` against the booking date and at most `CLOCK_SKEW_MS` (60 s) past `simNow(todayInMalaysia(clock), clock)` (clamping slight skew to `simNow`), inserts the message, runs live-first `jev.extract`, and inserts a provisional `CaseEvent` when proposed on an open booking. `reason` says why a loan update was proposed for no bank, else `null`. `POST /api/messages/:id/extract` re-runs `jev.extract` and swaps any pending proposal atomically via `db.replaceProposal`.
- **`POST /api/events/:id/review`**: Updates a pending `jev` or `document` proposal (`provisional` or `disputed`) under booking and event row locks and writes `event_reviews`. Confirming `spa_appointment_set` requires `appointmentOn` (`YYYY-MM-DD`, on or after `bookingDate`) and prepends the date to `note`. Dismissing a document proposal returns the document to unlinked and restarts the 72-hour purge clock.
- **`POST /api/applications`**: Creates `LoanApplication` and its confirmed `loan_submitted` event in one transaction (`db.insertApplication`), returning `409` if that bank already has an undecided application on the booking.
- **`POST /api/bookings/import` and `POST /api/imports/:id/undo`**: `POST /api/bookings/import` normalizes unit codes with `layoutUnit`, rejects invalid drafts (returning up to five row problems), forces `salesOwner` to `profile.name` for `sales-admin`, and checks duplicate units atomically. `POST /api/imports/:id/undo` deletes the batch only while none of its bookings has moved on (`ImportMovedOnError` returns `409`).
- **`DELETE /api/bookings/:id`**: Deletes only an untouched non-seed booking (no extra events, applications, messages, tasks, visitor Jev answers, event reviews, or documents; `409` otherwise) and records a `booking_removals` trace.
- **`POST /api/documents` and `/api/documents/:id/*`**: `POST /api/documents` sniffs magic bytes (JPG, PNG, PDF, DOCX), verifies the file extension matches, purges expired unlinked uploads, deduplicates against already-linked accessible documents by SHA-256 (unless undone, answering `auto`, `proposal` when still open, or `linked` when already attached by hand or confirmed proposal), stores metadata and bytes, and runs `createDocumentPipeline` (`auto`, `proposal`, or `no_match`). `GET /api/documents/:id/file` serves inline for PDF/JPEG/PNG and attachment for DOCX with `content-security-policy: sandbox` and `cache-control: private, no-store`. `POST /api/documents/text` takes a pasted message (up to 20,000 characters, `400` when empty, `413` when longer), stores it as `text/plain`, and runs the same duplicate check and pipeline; it never records automatically, so the result is a `proposal` (or `no_match`) a person confirms, or `linked` when the same message is already on a booking. `POST /api/documents/:id/undo` reverts an auto-applied event to `superseded` within 24 hours.
- **`POST /api/tasks` and `PATCH /api/tasks/:id`**: `POST /api/tasks` deduplicates equivalent open tasks; `managerFlaggedBy` requires Manager and validates `currentCaseAssignee` and `ballInCourt.nextMove` (`409` on change). `PATCH /api/tasks/:id` restricts status changes to the named owner or Manager (`403` otherwise); close-out with `result` or `followUpOn` requires `status: 'done'` and succeeds only once (`409` on `TaskClosedError`).
- **`POST /api/admin/demo/add` and `POST /api/admin/demo/delete`**: Both require Manager and return `403` when `MORTAR_DEMO_RESET` is `off`, `false`, `0`, or `no`. `add` inserts the canonical 140 generated bookings, 8 stories, playbooks, and precomputed Jev cache (`409` if an open visitor booking holds a story unit). `delete` removes seed rows, records attached to demo bookings regardless of their own provenance, associated reviews and Jev answers, and demo `meta` keys; visitor bookings and their records remain.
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
- `POST /api/events` and `POST /api/documents/:id/link` refuse `booked` and `loan_submitted` (`400`), require `applicationId` for `loan_approved`, `loan_rejected`, and `valuation_shortfall` (`400`), require a confirmed `spa_signed` before `loan_agreement_signed` or `disbursed` (`400`), and refuse updates on `cancelled`/`lapsed` bookings, second decisions on decided bank applications, or a second signed eSPA (`409`). The signed eSPA is checked again under the booking's row lock (`oneSigning` in `server/db/index.ts`), so a Confirm and a hand record at the same moment leave one signing.
- `POST /api/events/:id/review` refuses confirming a proposal that violates the case rules or lacks a required `applicationId` (`409`), and refuses reviewing an already-settled proposal (`409`).

Server, payload, and rate limits enforced in code:

| Limit                                | Value                                      | Where enforced                               |
| ------------------------------------ | ------------------------------------------ | -------------------------------------------- |
| Max HTTP request body size           | 16 MiB                                     | `server/src/index.ts` (`Bun.serve`)          |
| HTTP idle timeout                    | 120 s                                      | `server/src/index.ts` (`Bun.serve`)          |
| Session cookie lifetime              | 43,200 s (12 hours)                        | `server/src/app.ts`                          |
| Booking document upload size         | 15 MiB (+ 64 KiB framing)                  | `server/src/documents/routes.ts`             |
| Document auto-update undo window     | 24 hours                                   | `server/src/documents/routes.ts`             |
| Unlinked document byte retention     | 72 hours                                   | `server/db/documents.ts`                     |
| DXF upload size (floor/site plan)    | 10 MiB (+ 64 KiB framing)                  | `server/src/app.ts`                          |
| Max layout rules / renovation packs  | 200 rules / 50 packs                       | `server/src/app.ts`                          |
| Max import batch size                | 1,000 rows                                 | `server/src/app.ts` (`MAX_IMPORT_ROWS`)      |
| Message body / free text / query     | 5,000 / 300 / 200 chars                    | `server/src/app.ts`                          |
| Assistant question / history / image | 1,000 chars / 6 turns / 4 MiB              | `server/src/assistant/guardrails.ts`         |
| Assistant timeout and tool rounds    | 30 s total / 4 rounds                      | `server/src/assistant/gemini.ts`, `index.ts` |
| Assistant rate limit                 | 8 req/min per IP, 300 req/day per instance | `server/src/assistant/guardrails.ts`         |

## Error codes

All JSON errors return `{ "error": "<message>" }` (`error()` in `server/src/util.ts`), except `POST /api/assistant` missing-key fallback (`503 { "fallback": true }`), `CadLayerError` on DXF uploads (`400 { error, found, missing }`), and `POST /api/assistant/stream` SSE `{ type: 'error', message }` events.

| Status | Meaning                                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------- |
| `400`  | Malformed JSON, missing/over-limit fields, invalid dates, `.dxf` parse failure, or SQLSTATE `22*`                   |
| `401`  | Missing or invalid `mortar_session` cookie                                                                          |
| `403`  | Role restriction (`manager`, `sales-admin`), task ownership check, or `MORTAR_DEMO_RESET=off`                       |
| `404`  | Unknown route, unknown ID, hidden booking/document, or booking with no buyer messages (`signals`)                   |
| `409`  | Tab profile mismatch, case-rule refusal, duplicate unit/application, settled review, closed task, or SQLSTATE `23*` |
| `413`  | Document upload exceeds 15 MiB                                                                                      |
| `415`  | Unsupported upload type (`.dwg` for layouts, or file bytes/extension not JPG/PNG/PDF/DOCX)                          |
| `429`  | Assistant per-minute or per-day rate limit exceeded                                                                 |
| `500`  | Unhandled server or Postgres error (logged server-side, never returned raw)                                         |
| `503`  | Missing `GEMINI_API_KEY` (`fallback: true`), Gemini timeout/error, or unconfigured optional store                   |

### The WhatsApp redirect

`GET /api/bookings/:id/whatsapp?kind=papers|followup&lang=en|ms` sits behind the session and `canAccess`, like the document file route. The server builds the message from the booking (`papersRequestDraft` over the papers `usualPapers` marks `needed`, or `followUpDraft`) and answers `302` to `https://wa.me/<digits>?text=<encoded>` with `cache-control: private, no-store` and `referrer-policy: no-referrer`. `withSecurityHeaders` keeps a `referrer-policy` a route has set. Only the buyer is reachable: it answers `400` when the draft is for a banker or solicitor, when there is no draft, when `kind` or `lang` is not listed, or when the buyer phone, with every non-digit removed and a leading `0` read as `60`, is not 9 to 15 digits. No request value besides `kind` and `lang` reaches the URL, nothing logs the `Location` header, phone or text, and the snapshot still masks the phone. When the request asks for `text/html` (a click in a browser tab), a `400`, `401`, `404` or `409` is a one-line page in plain words with no phone or message in it; other clients keep the JSON error.
