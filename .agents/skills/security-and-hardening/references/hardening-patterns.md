# Hardening patterns

Contents:

1.  [OWASP top 10 prevention patterns](#owasp-top-10-prevention-patterns)
1.  [Input validation patterns](#input-validation-patterns)
1.  [Dependency audit triage](#dependency-audit-triage)
1.  [Rate limiting](#rate-limiting)
1.  [Secrets management](#secrets-management)
1.  [Data classification](#data-classification)
1.  [LLM output handling](#llm-output-handling)

Code patterns and decision aids for the `security-and-hardening` skill. The skill states each rule; this file shows one concrete implementation of it. Open the section you need when you reach that code: it is not meant to be read top to bottom.

Examples use Mortar's Bun route-handler shape (`body`, `error`, `json`, guards in `server/src/util.ts`) and Bun SQL parameter placeholders. The rule is the same in a document route or an assistant tool; only the plumbing differs.

## OWASP top 10 prevention patterns

These are prevention patterns, not a ranking.

### Injection

```typescript
// BAD: SQL injection via string concatenation
const query = `SELECT * FROM bookings WHERE id = '${bookingId}'`;

// GOOD: parameterized query
const rows = await sql`SELECT * FROM bookings WHERE id = ${bookingId}`;
```

### Broken authentication

Mortar has no passwords: the demo profile switch plus the signed session cookie is the whole sign-in. If passwords ever arrive, hash them and keep the secret in the environment:

```typescript
// Password hashing, only if Mortar ever gains passwords
import { hash, compare } from 'bcrypt';

const SALT_ROUNDS = 12;
const hashedPassword = await hash(plaintext, SALT_ROUNDS);
const isValid = await compare(plaintext, hashedPassword);
```

Sessions ride the `mortar_session` cookie: `HttpOnly`, `Secure` on HTTPS, `SameSite: 'lax'`, 12-hour `Max-Age`, HMAC-SHA256 signed. Every protected route checks it and fails closed (`401` with no cookie, `409` when `X-Mortar-Profile` disagrees). See `server/src/app.ts` and `docs/architecture/api.md`.

### Cross-site scripting (XSS)

```typescript
// BAD: rendering user input as HTML
element.innerHTML = userInput;

// GOOD: React auto-escapes by default
return <div>{userInput}</div>;

// GOOD: model output from POST /api/assistant lands as text, never markup
container.textContent = answer.answer;
```

### Broken access control

```typescript
// Always check authorization, not just authentication.
// A hidden booking answers 404, whatever the caller guessed.
const booking = await db.getBooking(params.id);
// canAccess wraps canAccessBooking(booking, profile, context)
if (!booking || !(await canAccess(booking, profile))) {
  return error(404, 'Booking not found');
}
if (profile.persona !== 'manager') {
  return error(403, 'Manager only');
}
```

The same check lives on writes: settings, demo data, layouts, and renovation packages require `manager`; imports require `sales-admin` or `manager`; task status changes require the named owner or Manager. Hiding the page is never the boundary (`docs/agents/notes.md`).

### Security misconfiguration

```typescript
// Document file bytes send a sandbox CSP and private no-store caching
// (docs/architecture/api.md); start any other CSP from default-src 'self'.
headers: {
  'content-security-policy': 'sandbox',
  'cache-control': 'private, no-store',
}
```

One Bun process serves the SPA and `/api/*` on the same origin (`docs/architecture/system.md`). Keep it that way: no wildcard origins and no credentials for origins you do not control.

### Sensitive data exposure

```typescript
// Never return contact fields on browser reads
import { withMaskedContact } from '../db/mappers';
return json(withMaskedContact(booking));

// Inventory answers project and unit only: no buyer names, no booking IDs
return json({ held: pairs.map(({ project, unit }) => ({ project, unit })) });
```

The closed-bookings export omits IC and phone by type (`ClosedExportRow` in `frontend/src/components/bookings/closedExport.ts`). Server keys (`DATABASE_URL`, `TYPESAFE_API_KEY`, `JEV_PROXY_KEY`, `GEMINI_API_KEY`) are read only on the server and workspace CLI scripts (`server/src/index.ts`, `server/db/cli.ts`, `packages/jev/scripts/precompute.ts`, `server/src/assistant/live-check.ts`), and `GET /api/health` reports availability booleans, never the values.

## Input validation patterns

### Schema validation at boundaries

Cap the size before parsing, parse with the guards in `server/src/util.ts`, and answer a failure with an HTTP status, field names, and plain `{ error: message }` text only. Internals never cross the boundary.

```typescript
import { body, error, isString, json, tooLong } from '../util';

const MAX_NAME = 300;

const parsed = await body(req);
if (!parsed) return error(400, 'expected a JSON object body');
if (!isString(parsed.title)) return error(400, 'title is required');
const titleTooLong = tooLong('title', parsed.title, MAX_NAME);
if (titleTooLong) return titleTooLong;
// Only the checked value flows downstream
const task = await db.insertTask({ ...fields, title: parsed.title.trim() });
return json(task);
```

The enforced caps live in one table (`docs/architecture/api.md`): 16 MiB request bodies, 1,000 import rows, 15 MB documents, 10 MB DXF plans, 5,000 message characters, 300 free-text characters, and 1,000 assistant characters with 6 history turns and 4 MB images.

### File upload safety

```typescript
// server/src/documents/routes.ts caps bytes before sniffing the kind
export const MAX_FILE_BYTES = 15 * 1024 * 1024;

if (file.size > MAX_FILE_BYTES) return error(413, 'That file is too big. Upload a file of 15 MB or less.');
if (file.size === 0) return error(400, 'That file is empty.');
const bytes = new Uint8Array(await file.arrayBuffer());
const kind = sniff(bytes);
if (!kind) return error(415, REFUSED_TYPE);
const fileName = safeFileName(file.name);
const extension = fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : null;
if (extension !== null && !EXTENSIONS[kind].includes(extension)) {
  return error(415, `The file name ends in .${extension} but the file is not that kind. ${REFUSED_TYPE}`);
}
```

Unlinked bytes purge 72 hours after upload (sooner once dismissed), and undoing an automatic document update marks the event `superseded` within 24 hours instead of deleting history.

## Dependency audit triage

`bun audit` reports known advisories; it does not prove a package is trustworthy or that vulnerable code is reachable. Use this decision tree on the output:

```
bun audit reports a vulnerability
├── Severity: high or critical, outside scripts/audit.ts IGNORED
│   ├── Is the vulnerable code reachable in runtime, build, test, or deployment paths?
│   │   ├── YES --> Fix immediately (update, patch, or replace the dependency)
│   │   └── NO (confirmed unused across those paths) --> Fix soon, but not a blocker
│   └── Is a fix available?
│       ├── YES --> Update to the patched version
│       └── NO --> Check for workarounds, consider replacing the dependency, or document
│                  the deferral in scripts/audit.ts IGNORED with an id, a reason, and an issue
├── Severity: moderate
│   ├── Reachable in production? --> Fix in the next release cycle
│   └── Dev-only? --> Fix when convenient, track in backlog
└── Severity: low
    └── Track and fix during regular dependency updates
```

**Key questions:**
- Is the vulnerable function actually called in your code path?
- Is the dependency a runtime dependency or dev-only?
- Is the vulnerability exploitable given the deployment context (one Bun process on Render serving a same-origin SPA)?

`scripts/audit.ts` encodes the gate: it fails on any reported high or critical advisory outside `IGNORED`, and fails when an ignored ID stops being reported so stale entries leave. Each `IGNORED` entry carries a reason and an issue. The weekly `Audit` workflow catches new advisories between pull requests (`docs/architecture/deploy-ci.md`).

## Rate limiting

Only the assistant routes are rate-limited, enforced in process memory per server instance (`server/src/assistant/guardrails.ts`):

- 8 requests per minute per IP (`429` until the window resets)
- 300 requests per day per server instance (`429` until the window resets or the server restarts)

A new expensive route (imports, AI calls, file handling) needs its own cap before it ships, or one profile can starve the rest. Put it where the assistant's limiter lives so every cap is found in one place.

## Secrets management

```
.env files:
  ├── .env.example  -> Committed (template with placeholder values)
  ├── .env          -> NOT committed (holds real secrets locally)
  └── .env.local    -> NOT committed (local overrides)

.gitignore must include:
  .env
  .env.local
  .env.*.local
  *.pem
  *.key
```

Deployed secrets live in the Render Environment tab for `mortar-server` (`DATABASE_URL`, `TYPESAFE_API_KEY`, `GEMINI_API_KEY`): never in GitHub, never on a command line (`docs/operations/deployment.md`).

**Always check before committing:**
```bash
# Count possible secrets in the staged diff without printing them; inspect any hit by hand
git diff --cached | grep -c -i -E "password|secret|api_key|token|sk-"
```

**If a secret is ever committed, rotate it.** Deleting the line or rewriting history is not enough: assume it is compromised the moment it reaches a remote. Revoke and reissue the key first, then purge it from history.

## Data classification

Classify buyer data as you add fields, so export and deletion requests can find it later:

| Class | Examples | Handling |
|---|---|---|
| **Non-personal** | Aggregates, anonymized counts | Normal handling |
| **Personal (PII)** | Buyer name, email, IP, device and user IDs | Minimize, access-control, include in export and deletion |
| **Sensitive** | IC numbers, phone numbers, financial dossier fields | Strict basis to collect, masked on reads (`withMaskedContact`), excluded from exports and removal traces |
| **Never logged** | Buyer names, IC numbers, phone numbers, message bodies, document text, API keys, session secrets | Never in a log line, a health field, a Sentry-style report, or an AI payload beyond the masked backup |

The export type (`ClosedExportRow`) omits IC and phone; `booking_removals` keeps the booking ID, unit, project, buyer name, and price without contact or financial dossier fields; inventory answers `{ project, unit }` pairs only.

## LLM output handling

```typescript
// BAD: model output straight into a confirmed event
await db.insertEvent({ ...event, status: 'confirmed' });

// GOOD: model output is data: stage it provisional, then a person confirms
const proposal = proposalFromExtraction(extraction, message, summary);
if (proposal) {
  await db.replaceProposal(message.id, { ...proposal, id: newId('EV'), recordedAt: simNow(REFERENCE_DATE) }); // decided later by reviewEvent
}
container.textContent = answer.answer; // render text from POST /api/assistant, never markup
```

Jev extractions and AI-assisted document readings stage `provisional` events for a person to confirm (`POST /api/events/:id/review`), while deterministic script-read documents that pass all six sure-rule checks auto-apply with a 24-hour undo window. Document AI backup reads masked values with `ai: true` so `decide()` caps at a proposal (`packages/core/src/documents/decide.ts`, `.claude/rules/core.md`). Ask MortarAI tools are read-only over `scopeSnapshot`, message bodies reach the model fenced as untrusted data, and every call runs under one 30-second deadline across at most 4 tool rounds.
