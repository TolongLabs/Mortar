---
name: shipping-and-launch
description: Prepares merges to main for the live demo. Use when asking what needs to be in place before merging, when you need a pre-merge checklist, when the live demo breaks and you need a rollback plan, or when resetting demo data before a presentation. There is no feature flag system, no staged rollout, and no desktop release.
---

# Shipping and Launch

Contents:

1.  [Overview](#overview)
1.  [When to use](#when-to-use)
1.  [The pre-merge checklist](#the-pre-merge-checklist)
1.  [Merging to main](#merging-to-main)
1.  [When to roll back](#when-to-roll-back)
1.  [Monitoring and observability](#monitoring-and-observability)
1.  [Rollback strategy](#rollback-strategy)
1.  [See also](#see-also)
1.  [Common rationalizations](#common-rationalizations)
1.  [Red flags](#red-flags)
1.  [Verification](#verification)

## Overview

Ship with confidence. The goal is not just to merge: it is to merge safely, with logging in place, a rollback plan ready, and a clear understanding of what success looks like. Every merge should be reversible and observable.

A merge to `main` deploys the live demo on Render once the `CI` workflow passes, and there is no staging (`.github/CONTRIBUTING.md`, `docs/architecture/deploy-ci.md`). There is no feature flag system and no staged rollout: one merge ships to everyone. Rollback is reverting the merged pull request.

Merging and rolling back are outward-facing. An agent prepares them and says exactly what it will run; the human authorizes each one (`.github/CONTRIBUTING.md`).

## When to use

- Merging any pull request to `main`
- The live demo breaks after a merge
- Resetting demo data before a presentation
- Any change that carries risk (all of them)

## The pre-merge checklist

### Code quality

- [ ] `bun run verify` passes (check, typecheck, tests, floor guard), then `bun run build`
- [ ] Code reviewed and approved
- [ ] No TODO comments that should be resolved before launch (the floor guard fails on a new TODO: `docs/agents/rules.md`)
- [ ] No debugging output in production code
- [ ] Error handling covers expected failure modes, and error bodies carry a plain `{ error: message }` string, never internals (`server/src/util.ts`, `docs/architecture/api.md`)

### Privacy

- [ ] `buyer-data-auditor` passed on every pull request it covers (`.claude/agents/buyer-data-auditor.md`)
- [ ] The snapshot still masks contact details (`withMaskedContact` in `server/db/mappers.ts`)
- [ ] The closed-bookings export still excludes IC and phone (`frontend/src/components/bookings/closedExport.ts`)
- [ ] Logs and health output carry nothing on the never-log list in the `observability-and-instrumentation` skill
- [ ] Ask MortarAI still runs on simulated data only on the free tier (`docs/agents/notes.md`)
- [ ] Any server holding real data sets `MORTAR_DEMO_RESET=off` so demo endpoints refuse with `403` (`docs/operations/demo-data.md`)

### Security

- [ ] No secrets in code or version control (Gitleaks scans the commit range in `CI` and `.husky/pre-commit`: `docs/architecture/security-privacy.md`)
- [ ] `bun run audit` shows no unmitigated high or critical advisory (`scripts/audit.ts`)
- [ ] Input validation on all user-facing endpoints (`server/src/util.ts` guards, `docs/architecture/api.md` limits)
- [ ] Authentication and authorization checks in place, on the server (session cookie, role checks, booking access)
- [ ] Assistant rate limits intact (8 requests per minute per IP, 300 per day per instance: `docs/architecture/api.md`)

See the `security-and-hardening` skill for each of these.

### Infrastructure

- [ ] Secrets and environment variables set in Render (`DATABASE_URL`, `TYPESAFE_API_KEY`, `GEMINI_API_KEY`), never through GitHub or the command line (`docs/operations/deployment.md`)
- [ ] Database schema change applies idempotently on startup (`server/src/index.ts` runs `applySchema`)
- [ ] Logging flows through the Render logs and `/api/health` answers on the health check path (`docs/operations/incident-runbook.md`)

### Documentation

- [ ] Decisions recorded in `docs/decisions/` in the same pull request (`.github/CONTRIBUTING.md`)
- [ ] The `docs/architecture/` file that describes the changed behavior updated in the same pull request
- [ ] `CHANGELOG.md` left to the release pull request (release-please maintains it; deploys are not tied to releases: `docs/architecture/deploy-ci.md`)
- [ ] User-facing documentation updated (if applicable)

## Merging to main

There is exactly one lane. Every change reaches `main` through a pull request: the ruleset refuses a direct push (`.github/CONTRIBUTING.md`).

```
1. PR green      `bun run verify` and `bun run build` pass in CI, header checks pass
2. Merge review  the person who merges runs the `code-review` skill on the diff
                 against `origin/main` and posts the result as one comment
3. Squash merge  the human says so: `gh pr merge --squash --delete-branch`
4. Watch Render  Render waits for CI, builds the Docker image (skipped for
                 docs-only commits), and serves the deploy once `/api/health` answers
5. Check live    `/api/health` names the new commit; try the changed flow on the site
```

Before a presentation, reset the demo through Settings, as a signed-in Manager: Delete Demo Data first (it exits cleanly and clears edits on demo bookings), then Add Demo Data (`docs/operations/demo-data.md`).

## When to roll back

Roll back immediately if:

- `/api/health` reports `ok: false` or `db: false` after a deploy
- A Render deploy fails to build or boot
- User-reported issues spike
- Data integrity issues detected
- Any privacy invariant is broken: buyer data in a log, an export, or an AI payload
- Security vulnerability discovered

## Monitoring and observability

### What to monitor

```
Health (/api/health):
├── ok, db (does the server answer, does Postgres ping)
├── jev, assistant (is a live AI service wired)
├── jevAnswers, jevLastError (cache state, last proxy error)
└── commit (which merge is live)

Render (Logs and Events tabs):
├── Startup errors and failed health checks
├── Postgres errors
└── Server console lines (`jev:` boot mode, `ask mortar:` errors, document purge and pipeline errors)
```

The `observability-and-instrumentation` skill covers how each signal is emitted without buyer data.

### Error reporting

There is no error tracker. The server answers with a plain `{ error: message }` string and logs internals server-side only (`docs/architecture/api.md`); raw Postgres errors and stack traces never reach the browser (`.claude/rules/server.md`). Report an error, never the context around it.

### Post-merge verification

In the first minutes after a merge lands on the live demo:

```
1. `/api/health` shows the new commit with ok: true and db: true
2. Exercise the changed flow the way a user meets it
3. Confirm the Render logs are flowing, readable, and content-free
4. Confirm the revert pull request for what shipped is one click away
```

## Rollback strategy

Every merge's rollback plan is the same: revert the merged pull request.

1. Open the merged pull request on GitHub and click **Revert**.
2. Wait for `CI` to pass and merge the revert pull request to `main` (`gh pr merge <number> --squash --delete-branch`).
3. Confirm Render builds and deploys the revert commit, and check `/api/health` until `commit` matches the revert SHA and `ok` is `true` (`docs/operations/deployment.md`, `docs/operations/incident-runbook.md`).

Schema migrations apply idempotently on startup, so a bad migration is fixed forward by a new migration or backward by a revert, decided in the bug issue before either merges. A revert takes the branch lane like any change (`.github/CONTRIBUTING.md`). The agent proposes the commands; the human runs or authorizes them.

```markdown
## Rollback plan for [pull request]

### Trigger conditions
- `/api/health` unhealthy after deploy
- User reports of [specific issue]

### Rollback steps
1. Revert the merged pull request (link), with the human's go-ahead
2. Verify rollback: `/api/health` commit matches the revert SHA
3. Communicate: tell the team first, with a screenshot and the page link

### Data considerations
- Migration [X]: fixed forward by [migration], or reverted with [revert PR]
- Data written by the release: [preserved / cleaned up]
```

## See also

- How `main` deploys, Render settings, and rollback: `docs/operations/deployment.md`
- What to do when the live demo breaks: `docs/operations/incident-runbook.md`
- Add and Delete Demo Data: `docs/operations/demo-data.md`
- The journey of a change, branches, and merging: `.github/CONTRIBUTING.md`
- How signals are emitted without buyer data: `observability-and-instrumentation`
- Security checks before launch: `security-and-hardening`

## Common rationalizations

| Rationalization | Reality |
|---|---|
| "It works on my machine, it will work on the demo" | The demo runs a Docker image with an empty database and cold caches. Check the live site after merge. |
| "Monitoring is overhead" | Not having monitoring means you discover problems from user complaints instead of logs. |
| "We will add logging later" | Add it before merging. You cannot debug what you cannot see. |
| "Rolling back is admitting failure" | Rolling back is responsible engineering. Shipping a broken demo is the failure. |
| "CI is slow, merge and watch" | CI gates the deploy. A red run on `main` holds every later deploy until it is fixed. |
| "Docs-only, skip the checks" | The build filter already skips the redeploy for docs-only commits. The checks still prove the branch is clean. |

## Red flags

- Pushing straight to `main` instead of a pull request (the ruleset refuses it)
- Merging without green `CI`
- No one checking the live demo after a merge
- A rollback that pushes, merges, or deploys without the human's go-ahead
- Secrets passed through GitHub Actions or the command line instead of Render's Environment tab
- Production configuration done by memory instead of the deployment doc
- `TEST_DATABASE_URL` pointed at production, or `bun run db:reset` run against real data

## Verification

Before merging:

- [ ] The pre-merge checklist above is green
- [ ] The rollback plan names the revert path for what ships
- [ ] Logging is in place for the changed flow
- [ ] The team knows in team chat (for high-risk changes)

After merging:

- [ ] `/api/health` names the new commit with `ok: true`
- [ ] The changed flow works on the live demo
- [ ] Logs are flowing and content-free
