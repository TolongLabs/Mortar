---
name: security-and-hardening
description: Hardens code against vulnerabilities while it is being written. Use when handling user input, sessions, booking access, document uploads, or external AI calls. Use when auditing a sign-in or access flow against the OWASP Top Ten, triaging bun run audit findings, or assessing a new package. Use when buyer data or PDPA compliance is involved.
---

# Security and Hardening

Contents:

1.  [Overview](#overview)
1.  [Mortar surfaces](#mortar-surfaces)
1.  [When to use](#when-to-use)
1.  [Process: threat model first](#process-threat-model-first)
1.  [The three-tier boundary system](#the-three-tier-boundary-system)
1.  [Hardening controls](#hardening-controls)
1.  [Review checklist](#review-checklist)
1.  [Common rationalizations](#common-rationalizations)
1.  [Red flags](#red-flags)
1.  [Verification](#verification)

## Overview

Security-first development practices for the app and the server behind it. Treat every external input as hostile, every secret as sacred, and every authorization check as mandatory. Security is not a phase: it is a constraint on every line of code that touches buyer data, sessions, or external systems.

This skill is for writing code. To audit code already written, run `buyer-data-auditor` (`.claude/agents/buyer-data-auditor.md`) for the privacy invariants, follow the area rules in `.claude/rules/`, and use the `code-review` skill at merge review (`REVIEW.md`).

## Mortar surfaces

| Surface | Trust boundary | Where the rules live |
|---|---|---|
| Browser frontend | The demo profile switch, masked contacts, the export without IC or phone | This skill, `.claude/rules/frontend.md` |
| Bun server | The signed session cookie, the profile match check, `scopeSnapshot` and role checks on every read and write | `server/src/app.ts`, `packages/core/src/profiles.ts`, `.claude/rules/server.md` |
| PostgreSQL (Neon) | Row and advisory locks, demo provenance, 7-year retention for transacted bookings | `server/db/`, `docs/architecture/security-privacy.md` |
| Mortar AI (Jev, Gemini, document backup) | Proposals stay provisional until a person confirms; free-tier Gemini sees simulated data only | `packages/core/src/jev.ts`, `packages/core/src/documents/decide.ts`, `server/src/assistant/`, `.claude/rules/core.md` |
| Document uploads | Size caps, magic bytes, 72-hour purge for unlinked bytes, masked text before AI backup | `server/src/documents/`, `docs/architecture/api.md` |

Two rules hold across all of them:

- **Access is checked on the server, never only in the UI.** Hiding the Add Bookings page is not the authorization boundary: the import route refuses Loan and Legal Admin with `403` (`docs/agents/notes.md`). A profile that guesses a booking URL, or calls a route directly, is refused by the server or answered with `404`.
- **The privacy invariants outrank everything here** (`docs/agents/invariants.md`): only synthetic buyer data enters the repo, server keys never reach the browser, and nothing on the never-log list below is logged anywhere.

Mortar has no passwords: the demo profile switch is a demo convenience, not production identity verification (`docs/architecture/security-privacy.md`). The password rules below apply if that changes.

## When to use

- Building anything that accepts user input
- Implementing sessions or authorization
- Storing or displaying buyer data
- Integrating with external APIs (Gemini, TypeSafe, a proxy)
- Adding file uploads, sheet imports, or CAD layouts
- Handling AI output (Jev extractions, document readings, assistant answers)

## Process: threat model first

Controls bolted on without a threat model are guesses. Before hardening, spend five minutes thinking like an attacker:

1. **Map the trust boundaries.** Where does untrusted data cross into your system? HTTP requests, form fields, sheet rows, DXF uploads, message bodies, document bytes, and **model output** (a Jev extraction, a document reading, an assistant answer), plus the local values that look internal because the platform handed them to you: proxy headers, filenames on a shared volume. Trust follows who *wrote* a value, not which channel delivered it. Every boundary is attack surface.
2. **Name the assets.** What is worth stealing or breaking? Buyer PII (synthetic here, real in production), session cookies, manager-only actions, the demo dataset, API keys and the spend behind them.
3. **Run STRIDE over each boundary:** a quick lens, not a ceremony:

| Threat | Ask | Typical mitigation |
|---|---|---|
| **S**poofing | Can someone impersonate a profile? | Signed session cookie, verified on every request |
| **T**ampering | Can data be altered in transit or at rest? | Integrity checks, parameterized queries, HTTPS |
| **R**epudiation | Can an action be denied later? | `event_reviews` and the advisory locks behind each decision |
| **I**nformation disclosure | Can data leak? | `scopeSnapshot`, field allowlists, generic error bodies |
| **D**enial of service | Can it be overwhelmed? | Size caps, assistant rate limits, timeouts |
| **E**levation of privilege | Can a profile gain rights it should not have? | Server role checks, task ownership, manager-only routes |

4. **Write abuse cases next to use cases.** For each feature, ask "how would I misuse this?", then make that your first test.

If you cannot name the trust boundaries for a feature, you are not ready to secure it. This is OWASP **A04: Insecure Design**: most breaches begin in design, not in code.

## The three-tier boundary system

### Always do (no exceptions)

- **Validate all external input** at the system boundary (API routes, sheet rows, upload handlers)
- **Parameterize all database queries:** never build SQL from input strings
- **Encode output** to prevent XSS (React auto-escapes; do not bypass it)
- **Use HTTPS** for all external communication (Render serves the live demo over HTTPS)
- **Hash passwords** with bcrypt/scrypt/argon2 if passwords ever arrive (none exist today; never store plaintext)
- **Set security headers** on responses (document file bytes already send `content-security-policy: sandbox`)
- **Use httpOnly, secure, sameSite cookies** for sessions (`mortar_session`: `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS, 12-hour lifetime)
- **Run `bun run audit`** against the committed lockfile before every merge (`scripts/audit.ts`)

### Ask first (requires human approval)

- Adding new session flows or changing access logic
- Storing new categories of buyer data
- Adding new external service integrations
- Changing file upload handling or size caps
- Modifying rate limiting or the assistant's timeout and round budget
- Granting manager-only powers or changing a role check
- Changing the demo reset posture (`MORTAR_DEMO_RESET`) on any server

### Never do

- **Never commit secrets** to version control (API keys, session secrets)
- **Never log or report buyer data, content, or credentials:** buyer names, IC numbers, phone numbers, message bodies, document text, keys, session secrets, or request and response bodies. Log a failure as its name, status, and code (the `observability-and-instrumentation` skill)
- **Never trust client-side validation** as a security boundary
- **Never trust `X-Mortar-Profile`** to pick a profile: the cookie alone decides, and a mismatch returns `409`
- **Never derive access from an AI suggestion** or a law firm's name: only confirmed case data decides (`scopeSnapshot`, `canAccessBooking`, `currentCaseAssignee`)
- **Never use `eval()` or `innerHTML`** with user-provided data
- **Never expose stack traces** or raw database errors to users (SQLSTATE classes map to statuses; Postgres text stays server-side)
- **Never put a server key in the frontend or a `VITE_*` variable** (`DATABASE_URL`, `TYPESAFE_API_KEY`, `JEV_PROXY_KEY`, `GEMINI_API_KEY` are read only by the Bun server and workspace CLI scripts, never in the frontend)

## Hardening controls

The rules below are the workflow; a concrete implementation of each lives in [references/hardening-patterns.md](references/hardening-patterns.md). Open the section you need when you reach that code, not before.

### Injection, XSS, and access control

- Parameterize every query. Never build SQL from input strings.
- Encode output through React's auto-escaping. If raw HTML is unavoidable, sanitize with an allowlist sanitizer first.
- Check **authorization** on every request, not just authentication: the signed-in profile must own, be assigned to, or manage the specific booking (A01, IDOR). Hidden bookings and documents answer `404`, unlinked documents stay visible only to their uploader and Managers, and role-gated routes answer `403`.

Patterns: [Injection](references/hardening-patterns.md#injection), [XSS](references/hardening-patterns.md#cross-site-scripting-xss), [Access control](references/hardening-patterns.md#broken-access-control).

### Authentication and sessions

- The demo has no passwords. If passwords arrive, hash with bcrypt (12 or more rounds), scrypt, or argon2, with the secret from the environment, never from code.
- The session cookie is `HttpOnly`, `Secure` on HTTPS, and `SameSite: 'lax'` (the CSRF defense; `'none'` sends the cookie on cross-site requests), with a bounded `Max-Age` of 12 hours (`docs/architecture/api.md`).
- Every protected `/api/*` route fails closed with `401` when the cookie is missing or invalid, and `409` when `X-Mortar-Profile` disagrees with it. No sign-in token ever appears in a URL the browser can see.

Pattern: [Authentication](references/hardening-patterns.md#broken-authentication).

### Headers, responses, and same-origin serving

- Security headers on every response; document file bytes send `content-security-policy: sandbox` with `cache-control: private, no-store` (`docs/architecture/api.md`). Start any CSP from `default-src 'self'` and tighten it, never loosen it.
- One Bun process serves the SPA and `/api/*` on the same origin (`docs/architecture/system.md`). Keep it that way: no wildcard origins, no credentials for origins from configuration you do not control.
- Strip sensitive fields before any response (`withMaskedContact`, anonymous inventory, the export type). Error bodies carry an HTTP status and plain `{ error: message }` text; internals go to server logs only, and only as names, statuses, and codes.

Patterns: [Misconfiguration](references/hardening-patterns.md#security-misconfiguration), [Sensitive data exposure](references/hardening-patterns.md#sensitive-data-exposure).

### Input validation and uploads

- Validate at the boundary with explicit guards: allowlisted shape, lengths, enums, date formats. Reject with `400` and plain `{ error: message }` text; downstream code uses only the checked value.
- Never return raw internals in a validation error: answer with an HTTP status, field names, and plain `{ error: message }` text only.
- Cap every size before parsing it, not after: 1,000 import rows, 15 MB documents, 10 MB DXF plans, 5,000 message characters, 1,000 assistant characters with 6 history turns and 4 MB images (`docs/architecture/api.md`).
- Uploads: sniff magic bytes and require the extension to match (JPG, PNG, PDF, DOCX; layouts take `.dxf` only), cap size, keep unlinked bytes 72 hours at most.

Patterns: [Schema validation](references/hardening-patterns.md#schema-validation-at-boundaries), [File upload](references/hardening-patterns.md#file-upload-safety).

### Rate limiting

Only the assistant routes are rate-limited: 8 requests per minute per IP and 300 per day per server instance, enforced in process memory (`server/src/assistant/guardrails.ts`, `docs/architecture/api.md`). A new expensive route (imports, AI calls, file handling) needs its own cap in the same place before it ships, or one profile can starve the rest.

Pattern: [Rate limiting](references/hardening-patterns.md#rate-limiting).

### Secrets

Secrets come from the environment or the Render Environment tab, never from code (`.github/CONTRIBUTING.md`, `docs/operations/deployment.md`). `.env.example` is committed with placeholders; real `.env*` files are gitignored; never commit key files such as `*.pem` or `*.key`; grep the staged diff before committing (`docs/architecture/security-privacy.md`). Nothing secret is prefixed `VITE_` or sent to the browser. **A secret that reaches a remote is compromised the moment it lands: rotate it first, then purge history.**

Pattern: [Secrets management](references/hardening-patterns.md#secrets-management).

### Dependencies and supply chain

1. **Find the installation boundary and manager.** Here that is Bun at the workspace root, pinned by `packageManager` in `package.json`, with `bun.lock` as the one lockfile and `bun install --frozen-lockfile` in CI. Stop on any disagreement or a competing lockfile.
2. **Read a package before adding it there.** Review new dependencies, lockfile diffs, and `overrides` changes together: ownership, maintenance, release age, provenance, transitive graph (A06, LLM03).
3. **Run `bun run audit` before every merge.** `scripts/audit.ts` fails on any high or critical advisory outside `IGNORED`, and fails when an ignored advisory stops being reported so stale entries leave. Document every deferral in `IGNORED` with an `id`, a `reason`, and a tracking `issue` (`scripts/audit.ts`). Never apply forced remediation blindly: preview, read changelogs, test each upgrade.
4. **Audits only match known advisories.** They do not catch a newly malicious or typosquatted package. The weekly `Audit` workflow (`docs/architecture/deploy-ci.md`) catches new advisories between pull requests; Dependabot opens one grouped update a month (`.github/CONTRIBUTING.md`).

Triage decision tree: [Dependency audit triage](references/hardening-patterns.md#dependency-audit-triage).

### Personal data and privacy

Hardening asks "can an attacker read it?" Privacy asks "should *we* hold it at all, and for how long?" The cheapest data to protect, breach, and comply over is the data you never collected; treat personal data as a liability to minimize. The demo dataset holds synthetic records only, so it names no identifiable person under Malaysia's Personal Data Protection Act 2010 and its 2024 amendments (`docs/architecture/security-privacy.md`).

- **Classify fields as you add them** (non-personal, personal, sensitive, never-logged) and handle each class accordingly. You cannot protect, or honor a deletion request for, data you cannot find.
- **Collect only against a stated purpose.** "Might be useful later" is latent breach scope, not a purpose. Keep buyer data out of telemetry (the `observability-and-instrumentation` skill makes the same point from the ops side).
- **Set retention up front, then actually delete.** Transacted bookings are kept 7 years with their records; booking deletion refuses once a booking moves on; unlinked document bytes purge after 72 hours (`docs/architecture/security-privacy.md`).
- **Support data-subject rights from the schema outward** (PDPA access, correction, deletion): design the schema so a buyer's data is findable and erasable, not smeared irreversibly across systems.
- **Mask text before the AI backup, and keep AI results provisional.** Document AI reads values through `maskForAi`, and `decide()` with `ai: true` caps at a proposal (`.claude/rules/server.md`, `.claude/rules/core.md`).
- **Consent gates collection and third-party sharing, and is auditable.** Gemini's free tier may use prompts for product improvement, so Ask MortarAI is strictly for simulated data; real buyer data needs a paid tier or a data-processing agreement (`docs/agents/notes.md`).

Classification table: [Data classification](references/hardening-patterns.md#data-classification).

### AI and model features

Calling a model (Jev, Gemini, document backup) adds a new attack surface; map it to the [OWASP Top 10 for LLM Applications (2025)](https://genai.owasp.org/llm-top-10/):

- **Model output is untrusted input** (LLM05). A Jev extraction or an AI-assisted document reading (`ai: true` in `decide()`) stages a provisional event, never a confirmed one; only deterministic script-read documents that pass all six sure-rule checks auto-apply with a 24-hour undo window. Never pass model output into `eval`, SQL, a shell, `innerHTML`, or a file path; parse defensively, validate against the domain rules, then encode.
- **Prompts can be hijacked** (LLM01). Untrusted text in the context (a message body, a document, a fetched page) can carry instructions. The system prompt is not a security boundary; enforce permissions in code. Assistant tools read through `scopeSnapshot`, and message bodies reach the model fenced as untrusted data.
- **Keep secrets, other profiles' data, and the full system prompt out of the context window** (LLM02, LLM07); scope tool permissions, validate every tool argument, and confirm destructive actions (LLM06); cap the assistant at 4 tool rounds under one 30-second deadline with per-IP and per-day rate limits (LLM10).

Pattern: [LLM output handling](references/hardening-patterns.md#llm-output-handling).

## Review checklist

Before sign-off:

- Walk the Verification list below.
- Fill in the Buyer Data Checklist in `.github/PULL_REQUEST_TEMPLATE.md` when the diff touches the paths `buyer-data-auditor` covers, and run that agent.
- Read the area's rules (`.claude/rules/frontend.md`, `.claude/rules/server.md`, `.claude/rules/core.md`) before editing there.
- For auth, access-control, or session changes, run the `code-review` skill at merge review (`REVIEW.md`).

## Common rationalizations

| Rationalization | Reality |
|---|---|
| "This is an internal tool, security does not matter" | Internal tools get compromised. Attackers target the weakest link. Manager actions reach every booking. |
| "We will add security later" | Security retrofitting is 10x harder than building it in. Add it now. |
| "No one would try to exploit this" | Automated scanners will find it. Security by obscurity is not security. |
| "The page is hidden, only managers see it" | A hidden page is not access control. The server checks the role. |
| "The framework handles security" | Frameworks provide tools, not guarantees. You still need to use them correctly. |
| "It is just a prototype" | Prototypes become production. Security habits from day one. |
| "Threat modeling is overkill here" | Five minutes of "how would I attack this?" prevents the design flaws no control can patch later. |
| "It is just model output, it is only text" | That "text" stages a booking event. Treat it like any untrusted input. |
| "The audit passed, so the dependency is safe" | Audits match known advisories. They do not detect a newly malicious package. |
| "Collect it now, we might need it later" | Data you do not hold cannot be breached or mis-deleted. "Might need it" is breach scope, not a purpose. |
| "Compliance is legal's problem, not ours" | Export, deletion, retention, and consent are schema and code. Legal cannot bolt them on after you have smeared buyer data across ten systems. |

## Red flags

- User input passed directly to database queries or HTML rendering
- API routes without session or authorization checks
- Access to a manager or sales-admin action decided only in the UI
- `X-Mortar-Profile` trusted to pick a profile
- Access derived from an AI suggestion or a firm's name instead of confirmed case data
- A body parsed before its size is checked
- Stack traces, internal errors, or raw database text exposed to users or logs
- Dependencies with known unmitigated vulnerabilities, competing lockfiles, or non-reproducible installs
- Secrets, buyer data, or message and document text inside a model's context window
- Personal data collected with no stated purpose, retention limit, or deletion path
- AI output written straight into a confirmed event with no person confirming
- "Delete my data" only flips a flag while the records linger in stores and backups

## Verification

After implementing security-relevant code:

- [ ] `bun run audit` has no unmitigated high or critical finding; CI installs from the frozen lockfile
- [ ] No secrets in source code or git history
- [ ] All user input validated at system boundaries, with sizes capped before parsing
- [ ] Session checked on every protected endpoint, on the server, with a test for the refused case
- [ ] Role and booking access checked on every gated route, with a test for the refused case
- [ ] Error responses return an HTTP status and plain `{ error: message }` text, never internal details
- [ ] Uploaded bytes checked (type, size, extension match) and purged on schedule
- [ ] Model output validated and encoded before use, and staged as provisional
- [ ] Buyer data classified, minimized to a stated purpose, with a retention limit
- [ ] Deletion paths (booking deletion refusal, demo reset isolation, document purge) tested
