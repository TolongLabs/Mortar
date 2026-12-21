# Incident runbook

What to do when the live demo breaks: alert the team, inspect logs and health status, revert rather than patch, and handle failed deploys, red `CI` on `main`, database outages, and Mortar AI key or rate-limit failures.

Never paste secrets or connection strings into chat messages, issues, or terminal history.

Contents:

1.  [First response: tell the team](#first-response-tell-the-team)
1.  [Read the Render logs and health check](#read-the-render-logs-and-health-check)
1.  [Revert rather than patch](#revert-rather-than-patch)
1.  [Open a bug issue](#open-a-bug-issue)
1.  [Failed deploy](#failed-deploy)
1.  [Red CI on main](#red-ci-on-main)
1.  [A green merge does not deploy](#a-green-merge-does-not-deploy)
1.  [Database will not connect](#database-will-not-connect)
1.  [Mortar AI keys missing or rate-limited](#mortar-ai-keys-missing-or-rate-limited)

## First response: tell the team

1. Post in the team chat immediately with a screenshot and the failing page link or API route.
2. State whether the whole site is down or only one desk or AI surface is degraded.

## Read the Render logs and health check

1. Check `/api/health` on the live service to see database connectivity, AI wiring, and the running commit SHA:

   ```sh
   curl -sS -w '\n%{http_code}\n' https://mortar-d18f.onrender.com/api/health
   ```

2. List recent deploys from the CLI:

   ```sh
   render deploys list <service>
   ```

3. Open the Render dashboard for `mortar-server` and inspect the **Logs** and **Events** tabs for startup errors, failed health checks, or Postgres errors (`server/src/app.ts` logs internal errors server-side without exposing Postgres details to the browser).

## Revert rather than patch

When a merged change breaks the live demo, restore the last working build before debugging:

1. Open the merged pull request on GitHub and click **Revert**.
2. Merge the revert pull request once `CI` is green (`gh pr merge <number> --squash --delete-branch`).
3. Confirm Render deploys the revert commit and check `/api/health` until `commit` matches the revert SHA and `ok` is `true`.

## Open a bug issue

1. After the live demo is restored, open a **Bug** issue in GitHub (`TolongLabs/Mortar`) using the bug template (`.github/ISSUE_TEMPLATE/bug.yml`).
2. Reproduce and fix the fault on a new `<type>/<short-topic>` branch through the normal pull request and `CI` flow (see [CONTRIBUTING.md](/.github/CONTRIBUTING.md)).

## Failed deploy

Render builds the root `Dockerfile` after `CI` passes on `main` and marks the deploy live only once `/api/health` answers `200`.

**Confirm.**

1. Run `render deploys list <service>` or check the **Events** tab on `mortar-server` in Render for a failed Docker build or timed-out health check.
2. Read the deploy log in Render to see whether `bun install --frozen-lockfile`, `bun run build`, or `bun server/src/index.ts` failed.

**Do.**

1. If a newly merged pull request caused the build or boot failure, follow [Revert rather than patch](#revert-rather-than-patch).
2. If the failure is a transient Render build timeout with no code change, trigger a manual deploy of `main` in Render after confirming `CI` is green.

**Over when.** `render deploys list <service>` shows the latest deploy live and `/api/health` returns `200` with `ok: true` and the expected `commit`.

## Red CI on main

Render auto-deploys `main` only after `.github/workflows/ci.yml` passes, so a red `CI` run on `main` holds all subsequent deploys until fixed.

**Confirm.**

1. Inspect the failing `CI` workflow run in GitHub Actions (`gh run list --branch main` and `gh run view <run-id> --log-failed`).
2. Identify which gate failed: Gitleaks secret scan, `bun run check`, `bun run typecheck`, `bun run test` (including Postgres 17 integration tests), `bun run floor-guard`, or `bun run build`.

**Do.**

1. Revert the offending merged pull request if it broke `main`, or open a targeted fix pull request on a new branch.
2. Verify `CI` passes on `main` and watch Render pick up the green commit.

**Do not.**

- Do not disable a lint rule, test, or hook to make `CI` green.

**Over when.** The latest `CI` run on `main` is green and `/api/health` shows the updated `commit`.

## A green merge does not deploy

`CI` is green on `main` and `/api/health` still names an older commit after ten minutes.

1.  **Check that Render saw the push:** `render deploys list srv-daskfqnpn0mc738qj1bg` shows no deploy for the commit.
1.  **Check the build filter:** a commit that changes only `docs/**` or `**/*.md` is skipped on purpose.
1.  **Check the GitHub App:** in the TolongLabs organization, Settings, GitHub Apps, Render, Configure, `Mortar` must be in the repository list. Without it Render receives no push and no check result, and deploys nothing.
1.  **Check the repository URL:** the service must point at `https://github.com/TolongLabs/Mortar`, not a former owner's URL.
1.  **Deploy by hand meanwhile:** Manual Deploy in the dashboard, then check `/api/health` for the commit.

## Database will not connect

`server/src/index.ts` requires `DATABASE_URL` on boot and `GET /api/health` pings Postgres on every check. A Neon compute endpoint in `ap-southeast-1` can also take roughly 1 second on cold start after idle periods (`docs/TRD.md`).

**Confirm.**

1. Check `/api/health`: `{"ok":false,"db":false,...,"jevAnswers":null}` means `db.ping()` failed (`server/src/app.ts`).
2. Check the Render logs for SQL connection errors or boot exits (`DATABASE_URL is not set`).
3. Check the Neon status page and the Neon project console (`ap-southeast-1`) to see if the production branch or endpoint is suspended or experiencing an outage.

**Do.**

1. If Neon is waking from idle, retry `/api/health` after a few seconds.
2. If `DATABASE_URL` was rotated or misconfigured in Render, update `DATABASE_URL` in the Render service Environment tab and redeploy.
3. If Neon is experiencing a regional outage, watch Neon status until the endpoint recovers; do not point `DATABASE_URL` at `mortar-test` or another non-production branch.

**Do not.**

- Never point `TEST_DATABASE_URL` at production or run integration tests against it.

**Over when.** `/api/health` returns `200` with `"ok":true` and `"db":true`, and `/api/snapshot` loads bookings on `/chase`.

## Mortar AI keys missing or rate-limited

Mortar AI has two independent engines (`server/src/index.ts`): **Jev** (`TYPESAFE_API_KEY`) for message classification and the **chat model** `AI_PROVIDER` picks (Gemini on `GEMINI_API_KEY`, or Claude on `ANTHROPIC_API_KEY`) for Ask Mortar AI. Every desk and booking workflow continues operating when either engine is unavailable.

**Confirm.**

1. Call `/api/health`:
   - `"jev":false` means `TYPESAFE_API_KEY` (and `JEV_PROXY_URL`) is missing on the server.
   - `"assistant":false` means no chat model is configured: the Gemini or Anthropic key is missing, or `openai-compatible` has no `AI_BASE_URL` or `AI_MODEL`.
2. Check Render logs for `ask mortar:` errors (for upstream failures, `429` rate limits, or 30-second timeouts in `server/src/assistant/index.ts`).

**What fallback applies.**

- **Jev (`TYPESAFE_API_KEY` missing, timed out after 3,000 ms, or rate-limited):** `createJevService` (`packages/jev/src/service.ts`) follows the fallback ladder: exact input-hash cache hit in `jev_answers`, then latest saved answer for the subject (`stale: true`), then neutral unavailable defaults (`no_update` with `0` confidence for extractions, `wait` for next actions). `GET /api/snapshot` serves cached answers only and never waits on a live Jev call.
- **Ask Mortar AI (key missing or upstream error/timeout):** `POST /api/assistant` returns `503` `{ fallback: true }` when the key is missing or `503` on upstream error/timeout (`server/src/assistant/model.ts`), and `AskPanel` (`frontend/src/components/brain/AskPanel.tsx`) falls back to scripted `askBrain` answers (`packages/core/src/brain/`) using the same scoped snapshot.
- **Ask Mortar AI rate limits (`429`):** `RateLimiter` (`server/src/assistant/guardrails.ts`) enforces 8 requests per minute per `CF-Connecting-IP` and 300 requests per day per server instance, returning `429` until the window resets or the server restarts.

**Do.**

1. For a missing or revoked key, set or update `TYPESAFE_API_KEY`, `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` in the Render Environment tab and trigger a restart or deploy.
2. For Gemini free-tier quota exhaustion (`429`), wait for the quota window to reset or switch to a paid Gemini key in Render; scripted `askBrain` answers continue serving users meanwhile.
3. Confirm `/api/health` shows `"jev":true` and `"assistant":true`, then verify one message extraction or one Ask Mortar AI question on the live demo.

**Over when.** `/api/health` reports `true` for the configured engine and live Mortar AI requests succeed without falling back.
