# Monitoring

What there is to watch on the live demo: `/api/health` and each field it returns, Render's logs and deploy list, the `CI` and `Audit` workflows, and what is not monitored.

Contents:

1.  [Health endpoint](#health-endpoint)
1.  [Render logs and deploys](#render-logs-and-deploys)
1.  [Workflows](#workflows)
1.  [What is not monitored](#what-is-not-monitored)

## Health endpoint

`GET /api/health` is public (no session cookie required) and is configured as Render's health check (`docs/operations/deployment.md`). It pings Postgres on every call and reports live status as JSON (`server/src/app.ts`):

```json
{
  "ok": true,
  "db": true,
  "jev": true,
  "assistant": true,
  "jevAnswers": 142,
  "jevLastError": null,
  "commit": "<git-sha>"
}
```

| Field           | Meaning                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `ok`, `db`      | Whether `db.ping()` succeeded against Postgres (`jevAnswers` is `null` when the ping fails)                                    |
| `jev`           | Whether a live Jev service (`TYPESAFE_API_KEY` or `JEV_PROXY_URL`) is configured, not whether the last call succeeded          |
| `assistant`     | Whether `GEMINI_API_KEY` is configured                                                                                         |
| `jevAnswers`    | Cached Jev answer count, or `null` when the database ping failed                                                                |
| `jevLastError`  | The last live Jev error when using `JEV_PROXY_URL` (`null` in TypeSafe API-key mode) (`server/src/index.ts`)                   |
| `commit`        | `RENDER_GIT_COMMIT` (or `null` locally), so a merge can be seen to be live                                                     |

Health never exposes configured credentials: it carries availability booleans, the answer count, the last proxy error and the commit only (`docs/architecture/security-privacy.md`). Check it directly after a deploy and while triaging an outage:

```sh
curl -sS https://mortar-d18f.onrender.com/api/health
```

A cold Neon compute endpoint can take about a second after idle periods; retry once before concluding the database is down (`docs/operations/incident-runbook.md`).

## Render logs and deploys

Render drains the server's stdout logs. The server logs internal errors server-side without exposing Postgres details to the browser (`server/src/app.ts`); never log buyer names, IC numbers, phone numbers, message bodies, document text or API keys (`docs/agents/notes.md`).

| Surface              | What to read                                                                                                                            |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Render Logs tab      | Startup errors, boot exits (`DATABASE_URL is not set`), SQL connection errors, `ask mortar:` upstream failures and document purge errors |
| Render Events tab    | Failed Docker builds, timed-out health checks, deploy lifecycle for `mortar-server`                                                     |
| Deploy list          | `render deploys list <service>` shows which commit is live; compare with the `commit` field in `/api/health`                            |
| Neon project console | Production branch and endpoint state in `ap-southeast-1` when `/api/health` reports `{"ok":false,"db":false}`                           |

The incident runbook (`docs/operations/incident-runbook.md`) orders the triage: post in the team chat first, then read `/api/health` and the Render logs, then revert rather than patch.

## Workflows

Every workflow in `.github/workflows/` (full table in `docs/architecture/deploy-ci.md`):

| Workflow                  | Trigger                                                   | What it watches                                                                                                                          |
| ------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml` (`CI`)           | Push to `main`, all pull requests                         | Gitleaks secret scan, `bun run verify` (lint, format check, typecheck, tests with Postgres 17, floor guard), `bun run build`, PR header |
| `audit.yml` (`Audit`)     | Weekly Mondays `00:17 UTC`, `workflow_dispatch` on `main` | `bun run audit` catches new advisories between pull requests                                                                             |
| `release.yml` (`Release`) | Push to `main`, `workflow_dispatch`                       | Maintains the release PR, tags and `CHANGELOG.md`; deploys are not tied to releases                                                     |

There is no scheduled uptime workflow in this repository: no file under `.github/workflows/` polls the live demo, and no external keep-awake pinger is configured here. A red `CI` run on `main` holds all subsequent Render deploys until it is green (`docs/operations/incident-runbook.md`).

## What is not monitored

State only what the repository shows; each gap below is enforced by nothing and verified by review alone:

- **Backup freshness.** The database host keeps days of point-in-time history rather than years; the 7-year retention rule needs regular external backups, and no job takes or verifies them (`docs/architecture/security-privacy.md`).
- **Retention timers.** The application enforces no 7-year timer or automated archival; unlinked document bytes purge after 72 hours via `purgeUnlinkedDocuments` (`server/src/index.ts`), which is the only scheduled sweep in the server.
- **Audit chain integrity.** Event rows form a hash chain with no scheduled verification command; rows written before chain support carry null hashes (`docs/architecture/security-privacy.md`).
- **Provider quotas.** Gemini free-tier `429` rate limits and Jev timeouts surface as `503` fallbacks with scripted answers, not as alerts; the `RateLimiter` in `server/src/assistant/guardrails.ts` returns `429` until the window resets (`docs/operations/incident-runbook.md`).
