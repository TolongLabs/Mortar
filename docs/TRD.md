# Technical Requirements Document: Mortar

Technical specification and implementation guide for the Mortar engineering team. Mortar is an internal operations tool for Malaysian property developers to track property unit bookings from initial deposit through loan approval to Sale & Purchase Agreement (SPA) signing. It combines a shared event ledger, statistical cash forecasting, and probabilistic intelligence via TypeSafe Jev.

Contents:

1.  [Architecture files](#architecture-files)
1.  [Assistant approvals](#assistant-approvals)
1.  [Email intake API](#email-intake-api)
1.  [MCP sign-in API](#mcp-sign-in-api)
1.  [See also](#see-also)
1.  [Sources](#sources)

## Architecture files

The architecture specification lives in [`/docs/architecture/README.md`](/docs/architecture/README.md) and its topic files:

| Former section                  | Architecture file                                                                  | What it covers                                                                           |
| ------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Architecture And Components     | [`/docs/architecture/system.md`](/docs/architecture/system.md)                     | System topology, runtime components, and client snapshot architecture.                   |
| Repository Layout               | [`/docs/architecture/system.md`](/docs/architecture/system.md)                     | Bun workspace packages and key files.                                                    |
| Data Model And Schema           | [`/docs/architecture/data.md`](/docs/architecture/data.md)                         | PostgreSQL tables, indexes, constraints, locks, and event evidence lifecycle.            |
| API Reference                   | [`/docs/architecture/api.md`](/docs/architecture/api.md)                           | HTTP endpoints, authorization, payload limits, and SQL error mapping.                    |
| Frontend Architecture           | [`/docs/architecture/frontend.md`](/docs/architecture/frontend.md)                 | React providers, routes, persona guard, theme tokens, guided tour, and 3D Building view. |
| Simulation Method               | [`/docs/architecture/simulation.md`](/docs/architecture/simulation.md)             | Deterministic dataset generator and case summary derivation rules.                       |
| Forecast And Backtest Method    | [`/docs/architecture/forecast.md`](/docs/architecture/forecast.md)                 | 30-day SPA forecast, Wilson intervals, cohort result, backtesting, and assumptions.      |
| Financing-Risk Method           | [`/docs/architecture/financing-risk.md`](/docs/architecture/financing-risk.md)     | Margin caps, annuity tenure, DSR formula, and risk categories.                           |
| Jev Integration                 | [`/docs/architecture/mortar-ai.md`](/docs/architecture/mortar-ai.md)               | Mortar AI engines, Jev fan-out jobs, question rules, and caching ladder.                 |
| Security, Secrets And Privacy   | [`/docs/architecture/security-privacy.md`](/docs/architecture/security-privacy.md) | Secret handling, profile sessions, PDPA controls, and data retention.                    |
| Deploy And CI                   | [`/docs/architecture/deploy-ci.md`](/docs/architecture/deploy-ci.md)               | Docker image, Render deployment, and GitHub Actions workflows.                           |
| Testing Strategy                | [`/docs/architecture/testing.md`](/docs/architecture/testing.md)                   | Unit, integration, UI test suites, `TEST_DATABASE_URL`, and the floor guard.             |
| Technical Risks And Build Flags | [`/docs/architecture/deploy-ci.md`](/docs/architecture/deploy-ci.md)               | Operational risks and architectural mitigations.                                         |

## Assistant approvals

The assistant reads the asking profile's scoped snapshot. Only an explicit actor can propose adding or completing a task or reviewing an update. The web panel uses the session profile and a conversation ID. MCP exposes only the five reads.

Each turn expires previous pending actions in that conversation and streams up to three `action` events. PostgreSQL records arguments, booking, requester, channel, conversation, times, decision, approver and result in `assistant_actions`. Only the requester can PATCH `/api/assistant/actions/:id` with `{ dueOn }` to change a pending, unexpired web `propose_add_task` due date (checked and written in one statement, today or later in Malaysia), or POST to `/api/assistant/actions/:id/approve` or `/cancel` (403 otherwise). A conditional update claims a pending row once and rejects expired actions after ten minutes (410). Approval invokes the existing task or event handler as the approver. A refusal records `failed` and the route message. See [ADR 0019](decisions/0019-ask-mortar-ai-read-only-tools.md).

## Email intake API

- `POST /api/intake/email` requires `Authorization: Basic <base64(intake:<key>)>`, up to 60 requests per minute per key. It returns 404 when off and 401 for invalid credentials. It acknowledges oversize deliveries with 200 after reading at most 1 MB. A known sender and a unique booking match produce one email message of up to 5,000 characters. Jev runs after acknowledgment.
- Manager sessions use `GET /api/connections/email` for status, senders and the last 20 held and skipped entries without bodies. POST creates or rotates the key and returns the URL and one-time header value separately and DELETE turns it off. Under that path, `PUT /senders` saves a sender, `DELETE /senders/:address` removes one and `DELETE /rejects/:id` discards the entry and any held body. `POST /rejects/:id/record` takes a name and role. It consumes an unexpired hold, saves the sender and records one message atomically.
- In CloudMailin JSON (Normalised), the parser reads `envelope.from` or `headers.from`, `headers.subject`, `headers.message_id`, the plus suffix of `envelope.to` and `reply_plain` or `plain`. The suffix takes priority over one distinct booking ID in the subject.
- Unknown senders with a booking match have a 30-minute hold before body expiry. Only Manager approval releases the message to the case and Jev. Oversized and unmatched emails retain metadata only. Intake and review clear expired bodies and delete metadata after seven days.
- `GET /api/health` exposes only the boolean `emailIntake` for this connection.
- Signed-in visible tabs poll `GET /api/snapshot/version` every five seconds. The server changes its local version on snapshot invalidation. A changed version triggers a scoped snapshot refresh.

## MCP sign-in API

Sign-in is on when `MORTAR_PUBLIC_URL` is set and a Manager has turned it on. Routes are in the [API reference](/docs/architecture/api.md#mcp-sign-in), tables in the [data model](/docs/architecture/data.md#oauth-tables), and the choice in [ADR 0040](decisions/0040-mcp-sign-in.md).

- The issuer is the origin of `MORTAR_PUBLIC_URL`, never a request header. The only resource is `<issuer>/api/mcp` and the only scope is `mortar:read`.
- A `401` from `/api/mcp` names the protected resource metadata (RFC 9728), which points to the authorization server metadata (RFC 8414).
- `POST /oauth/register` (RFC 7591) takes public clients only, with 1 to 5 redirect URIs, each `https` or `http` on `localhost`, `127.0.0.1` or `[::1]`, and no fragment. The client name is cut to 80 plain characters.
- `GET /oauth/authorize` checks the client and redirect URI first and answers `400` on Mortar without redirecting if either fails. A loopback redirect may use any port. It then requires `response_type=code`, PKCE `S256` and the exact `resource`, stores a request for 10 minutes and redirects to `/connect?request=<id>`.
- A signed-in person reads the request at `/api/oauth/requests/:id` and allows or denies it. The decision needs the issuer's `Origin` and a JSON body. Allow binds a grant to the session's profile and returns a redirect carrying a 60-second, single-use code.
- `POST /oauth/token` issues a 1-hour access token and a 30-day refresh token (the latter only to clients registered for `refresh_token`). Refresh tokens rotate on every use. A reused code or refresh token revokes the grant. `POST /oauth/revoke` (RFC 7009) revokes a token's grant and answers `200` even for an unknown token.
- Every `/api/mcp` call with a sign-in token checks expiry, revocation, resource, scope and the switch, resolves the profile again, and runs the five read tools through `scopeSnapshot`.
- Codes and tokens are random 256-bit values stored as SHA-256 hashes.
- Limits are kept in process memory: registration 10 per IP per hour and 1,000 stored clients, and the token endpoint 60 per minute per IP and per client. Clients never allowed are ignored after 24 hours. `/oauth/authorize` and `/oauth/revoke` have no rate limit.

## See also

- [Product Description](PRODUCT.md): Problem context, operational leakage costs, and pilot roadmap.
- [Product Requirements Document](PRD.md): Detailed user personas, screen requirements, and acceptance criteria.
- [Design Specification](DESIGN.md): Design tokens, component rules, and visual house style.
- [Front-End Simulation](/docs/research/company-brain/simulation.md): Seed values, legal constraints, and simulation ethics.
- [Company-Brain Platform Concept](/docs/research/company-brain/README.md): Platform architecture evaluation and open-source benchmarks.
- [Practitioner Survey Findings](/docs/research/practitioner-survey/README.md): Empirical survey evidence from industry practitioners (n = 8).
- [Problem Statement](/docs/research/source/problem-statement.md): Original Chin Hin challenge brief and mission requirements.
- [Project README](/README.md): Project overview and setup instructions.

## Sources

### Industry and regulatory baselines

- **Bank Negara Malaysia (BNM):** Monthly statistical bulletins, Table 1.10 and Table 1.12 (Financing applications, approvals, and disbursements by purpose, 2024–2026).
- **Association of Banks in Malaysia (ABM):** Timely Processing of Housing Loan Applications guidelines (October 2017).
- **Real Estate and Housing Developers' Association (REHDA):** Property Industry Survey 2H2025 and Market Outlook 2026 (Loan rejection rates and take-up rates).
- **Federal Court of Malaysia:** _PJD Regency Sdn Bhd v. Tribunal Tuntutan Pembeli Rumah & Anor_ (19 January 2021; ruling on booking deposit dates and statutory late-delivery interest).
- **Housing Development Regulations:** Housing Development (Control and Licensing) Regulations 1989, Regulation 11(2) (Statutory prohibition on pre-SPA booking fees).
- **Statutory Data Protection:** Laws of Malaysia, Personal Data Protection Act 2010 (Act 709) and Personal Data Protection (Amendment) Act 2024; Personal Data Protection Commission guidelines covering impact assessments, privacy by design, and automated decision-making (May 2026).

### Methodology and technical foundations

- **Binomial Confidence Estimation:** Brown, L. D., Cai, T. T., and DasGupta, A. (2001). _Interval Estimation for a Binomial Proportion_. Statistical Science, 16(2), 101–133.
- **Synthetic Mortgage Benchmarking:** Columbia University (2026). _MortarBench: Evaluating Mortgage-Origination AI Agents on Synthetic Financial Dossiers_. arXiv:2606.19416.
- **TypeSafe AI:** TypeSafe SDK and Jev Specification (`https://docs.typesafe.ai/`). Fan-out pattern, Choice, Score, and Noul primitive definitions.
