---
name: observability-and-instrumentation
description: Instruments code so production behavior is visible and diagnosable without logging buyer data. Use when adding logging or health reporting. Use when shipping any feature that runs in production and you need evidence it works. Use when production issues are reported but you cannot tell what happened from the available data.
---

# Observability and Instrumentation

Contents:

1.  [Overview](#overview)
1.  [Where telemetry lives here](#where-telemetry-lives-here)
1.  [When to use](#when-to-use)
1.  [Process](#process)
1.  [Common rationalizations](#common-rationalizations)
1.  [Red flags](#red-flags)
1.  [Verification](#verification)

## Overview

Code you cannot observe is code you cannot operate. Observability is the ability to answer "what is the system doing and why?" from the outside, using the telemetry the code emits. Instrumentation is not a post-launch add-on: it is written alongside the feature, the same way tests are. If a feature ships without telemetry, the first user-reported bug becomes archaeology instead of a query.

Mortar adds one constraint that outranks everything below: **telemetry carries no buyer data.** A buyer's name, IC number, phone number, message body, or document text never appears in a log line, a health response, or an error report, whatever the level. The signals here are counts, statuses, codes, and durations, never who said what.

Mortar is one Bun process on Render with PostgreSQL. There is no metrics store, no tracing backend, no error tracker, and no paging channel. What exists is `GET /api/health` (`server/src/app.ts`), the server's own console lines, and the Render dashboard's Logs and Events tabs (`docs/operations/incident-runbook.md`). Instrument for those three sinks and nothing else.

## Where telemetry lives here

| Sink | What it holds | Set up in |
|---|---|---|
| Render Logs and Events tabs | Startup errors, failed health checks, Postgres errors, every console line | Render dashboard for `mortar-server` (`docs/operations/incident-runbook.md`) |
| Server console lines | `console.log` and `console.error` in `server/src/index.ts`, `server/src/app.ts`, `server/src/assistant/index.ts`, `server/src/documents/routes.ts` | Code; read through the Render logs |
| `GET /api/health` | `ok`, `db`, `jev`, `assistant`, `jevAnswers`, `jevLastError`, `commit` | `server/src/app.ts` (`docs/operations/deployment.md`) |

A new log field or a new health field is a privacy change: `buyer-data-auditor` (`.claude/agents/buyer-data-auditor.md`) reviews it.

## When to use

- Building any feature that will run in production
- Adding a new endpoint, background job, document pipeline step, or external AI call
- A production incident took too long to diagnose ("we could not tell what happened")
- Reviewing a pull request that adds I/O, retries, locks, or cross-service calls

**NOT for:**
- Diagnosing a failure happening right now: use the `diagnosing-bugs` skill (observability is what makes that skill fast next time)
- Profiling and optimizing measured slowness: use the `diagnosing-bugs` skill's performance path
- Launch-day verification checklists and rollback triggers: see the `shipping-and-launch` skill; this skill covers the instrumentation that feeds them

## Process

### 1. Define "working" before instrumenting

Telemetry without a question is noise. Before adding any instrumentation, write down 2 to 4 questions an on-call engineer will ask about this feature:

```
FEATURE: document upload pipeline
QUESTIONS ON-CALL WILL ASK:
1. What fraction of uploads end in auto, proposal, or no_match, and why?
2. When the pipeline fails, which step refused it?
3. Is Ask MortarAI slower than usual?
-> Every signal below must help answer one of these.
```

If you cannot name the questions, you are not ready to instrument: you will log everything and learn nothing.

### 2. Pick the right signal for each question

Logs tell you what happened in a specific case. `GET /api/health` tells you whether the server, the database, and the AI wiring are up, and which commit is live. There is no aggregate store behind them, so a rate or latency question is answered by reading log lines, not by querying a panel.

| Signal | Answers | Cost profile | Example |
|---|---|---|---|
| **Structured log** | "What happened in this specific case?" | Per-event; grows with traffic | `document_pipeline_failed` with the step's code |
| **Health field** | "Is it up, and what is running?" | One cheap ping per check | `ok`, `db`, and `commit` from `/api/health` |

Rule of thumb: health tells you **that** the system answers, logs tell you **why** a case went wrong.

### 3. Structured logging

Log events, not prose. Every log line is an object with a stable event name and machine-readable fields:

```typescript
// BAD: string interpolation with a buyer name: unqueryable, inconsistent, and a leak
console.error(`Upload ${id} failed for ${buyerName}: ${err.message}`);

// GOOD: stable event name + structured fields, and no buyer data
console.error({
  event: 'document_pipeline_failed',
  requestId,
  documentId,
  errorName: err instanceof Error ? err.name : 'unknown',
});
```

**Log levels: use them consistently:**

| Level | Meaning | On-call action |
|---|---|---|
| `error` | Invariant broken; someone may need to act | Investigate |
| `warn` | Degraded but handled (Jev fallback used, retry succeeded) | Watch for trends |
| `info` | Significant business event (demo data reset, deploy boot) | None |
| `debug` | Diagnostic detail | Off in production by default |

**Correlation IDs are mandatory.** Generate a request ID on the server at the system boundary and attach it to every log line for that request. Without it, you cannot reconstruct a single request from interleaved lines. Generate it on the server with `crypto.randomUUID()`; never take it from an incoming header, because a client can put anything there. The `commit` field in `/api/health` ties a run of lines to the deploy that wrote them.

**When several entry points write to one log, name the entry point.** A correlation ID identifies a run; it does not say which code path started it. The same failure reached from a route handler, an hourly timer, and a startup pass produces interchangeable lines in one sink, so attributing a line falls back to elimination. Stamp the entry point where the run starts, next to the correlation ID, and propagate both the same way.

**Never log buyer data or secrets.** These never appear in a log line at any level (`debug` included) or in a health response (`docs/agents/invariants.md`, `.claude/rules/server.md`):

- buyer names, IC numbers, or phone numbers
- message bodies, or any part of one
- document text, or any part of an uploaded file
- API keys, session secrets, or database URLs
- request or response bodies

Log a failure as its name, status, and code only, never its message: a message can quote a message body or document text, and Postgres error text stays server-side (`server/src/app.ts` maps SQLSTATE classes to statuses instead of returning them). Currently `server/src/assistant/index.ts` logs `e.message` while keeping keys, images, and message bodies out of logs (`docs/agents/notes.md`); new instrumentation should log name, status, and code instead. Allowlist fields; never spread a request, a response, or an error object into a log line. Byte counts and durations are sizes, not content, and are fine.

**Mortar has no metrics store, no tracing backend, and no error tracker.** Do not add a client library, SDK, or vendor sink for any of them inside this change; that is a separate decision with its own privacy review. A request that crosses the browser, the server, and one AI call is followed with a server-generated request ID once request ID logging is added, plus each AI call's status and code.

### 4. Runbooks

Every recurring failure mode earns three lines: what it is, the first check, and who to tell. Mortar keeps its runbook in `docs/operations/incident-runbook.md`; extend that file instead of starting a new one.

**Minimum viable runbook (three lines):**

```markdown
# Runbook: document uploads returning no_match after pipeline error
**Means:** `POST /api/documents` (`server/src/documents/routes.ts`) caught an error in the document pipeline, logged `document pipeline failed`, and answered `201` with `outcome: 'no_match'`.
**First check:** Render Logs filtered for `document pipeline failed`; then `curl -sS https://mortar-d18f.onrender.com/api/health` for `ok` and `commit`.
**Tell:** the team chat with a screenshot and the failing page link.
```

**When to expand beyond three lines:** add steps only when the first check alone is not enough to decide. A five-step runbook that covers the three most common causes is better than a twenty-step document that covers every edge case and gets skimmed.

**Keep runbooks current.** Update the runbook as part of closing every incident it was used in: a stale runbook builds false confidence. If a step was wrong or missing, fix it before marking the incident resolved.

## Common rationalizations

| Rationalization | Reality |
|---|---|
| "I'll add logging after it works" | "After" becomes "after the first incident", which is the most expensive moment to discover you are blind. Instrument as you build. |
| "More logs = more observability" | Unstructured noise makes incidents slower, not faster. Three queryable events beat three hundred prose lines. |
| "A console string is fine for now" | Unstructured output cannot be filtered or correlated. Logging an object costs nothing extra. |
| "The error message will help debugging" | Here it can quote a message body or document text. Log the name, status, and code. |
| "The health check is green, so users are fine" | Health proves the server and database answer. It says nothing about a broken desk flow. Exercise the changed flow the way a user meets it. |
| "Log the buyer name just this once to debug faster" | Once is how a name lands in a Render log export, a screenshot, and an issue. Log the booking or document ID instead. |

## Red flags

- A feature pull request with retries, locks, uploads, or AI calls and zero new telemetry
- Log lines built by string interpolation instead of structured fields
- No server-generated request ID: each log line is an orphan
- A request ID read from an incoming header
- One log stream fed by a route, a timer, and startup code, with no field naming which one produced the line
- Latency tracked as an average with no distribution behind it
- A buyer name, IC number, phone number, message body, document text, or key in a log line or health field
- A Postgres error, a stack trace, or internal details in a browser-facing response
- "It works on my machine" as the only evidence a production feature is healthy

## Verification

After instrumenting a feature, confirm:

- [ ] The on-call questions for this feature are written down, and each signal maps to one
- [ ] All log output is structured, with stable event names and a server-generated correlation ID on every line
- [ ] Every log stream written by more than one entry point carries an entry-point field, set where the run starts
- [ ] Nothing on the never-log list appears in any log line or health field (spot-check actual output)
- [ ] `GET /api/health` still answers with the expected fields and the running commit
- [ ] An induced failure was located through the logs and health check alone, without reading the source
- [ ] `buyer-data-auditor` reviewed any new log field or health field
