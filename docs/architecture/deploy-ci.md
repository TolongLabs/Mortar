# Deploy and CI

Render builds the root `Dockerfile` and deploys `main` automatically once the `CI` GitHub Actions workflow passes. GitHub Actions runs checks and maintenance workflows only, with no Render deploy key in GitHub.

Contents:

1.  [Containerization](#containerization)
1.  [Deployment workflow](#deployment-workflow)
1.  [Continuous integration](#continuous-integration)
1.  [Technical risks](#technical-risks)

## Containerization

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/deploy-pipeline-dark.svg" />
    <img src="../assets/diagrams/deploy-pipeline-light.svg" alt="How a change reaches the live demo. A developer commits on a branch, where git hooks run, and pushes a pull request whose header is checked. CI runs verify, the build and Gitleaks. After a posted merge review passes, the pull request is squash-merged, because the ruleset accepts pull requests only. CI runs again on main, Render waits for it, builds the Docker image unless the commit is docs-only, and serves the live demo, whose /api/health names the commit." width="100%" />
  </picture>
</p>

The root `Dockerfile` uses a multi-stage build based on `oven/bun:1.4.2-alpine` (a `dwg` stage builds LibreDWG's `dwg2dxf` from a pinned, checksummed tarball; see decision 0032):

```dockerfile
FROM oven/bun:1.4.2-alpine AS build
WORKDIR /app
# The prepare script installs git hooks; there is no .git in the image, so skip it.
ENV HUSKY=0
# Workspace manifests first, so the dependency layer is cached until a lockfile or manifest changes.
COPY package.json bun.lock ./
COPY frontend/package.json frontend/
COPY packages/core/package.json packages/core/
COPY packages/jev/package.json packages/jev/
COPY server/package.json server/
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1.4.2-alpine
WORKDIR /app
ENV NODE_ENV=production
# node_modules carries the @mortar/* workspace symlinks; all of packages/ ships so a
# future packages/jev workspace resolves without a Dockerfile change.
COPY --from=build /app/package.json /app/bun.lock ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/server ./server
COPY --from=build /app/frontend/dist ./frontend/dist
EXPOSE 8080
# Runs with DATABASE_URL, TYPESAFE_API_KEY and PORT only.
CMD ["bun", "server/src/index.ts"]
```

The final image packages the compiled `frontend/dist` static assets alongside `server/` and `packages/`, so one Bun process serves both the SPA and `/api/*` endpoints. `server/src/index.ts` reads `PORT` (defaulting to `8787` in every environment; the image exposes `8080`, so set `PORT=8080` to serve on that container port).

## Deployment workflow

Production runs on the Render web service `mortar-server` with the following configuration:

| Setting      | Value                                                                                                                         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Service      | `mortar-server`                                                                                                               |
| Runtime      | Docker, from the root `Dockerfile`                                                                                            |
| Region       | Singapore                                                                                                                     |
| Branch       | `main`, auto-deployed after the `CI` workflow passes                                                                          |
| Build filter | Ignores `docs/**` and `**/*.md`                                                                                               |
| Health check | `GET /api/health` (reports `commit` from `RENDER_GIT_COMMIT`)                                                                 |
| Secrets      | Entered in Render's Environment tab (`DATABASE_URL`, `TYPESAFE_API_KEY`, `GEMINI_API_KEY`, and any optional server variables) |

Secrets are never passed through GitHub Actions or command-line arguments.

## Continuous integration

Every workflow in `.github/workflows/`:

| Workflow                                    | Triggers                                                                | Job                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml` (`CI`)                             | Push to `main`, all pull requests                                       | Runs with a `postgres:17` service container (`TEST_DATABASE_URL`); runs Gitleaks `8.30.1` commit scan (`.gitleaks.toml`), `bun install --frozen-lockfile`, `bun run audit` (PRs only), `bun run verify`, `bun run build`, and `bun scripts/pr-header.ts` (PRs only). A second job, `image`, builds the root `Dockerfile`, starts it with 512 MB and no swap as the live instance runs, and uploads scanned documents with `scripts/image-smoke.sh` and DWG drawings (a round trip through `dxf2dwg`, an AutoCAD-saved 2018 file and a 2 MB file from LibreDWG's test data, taken from the build stage). The LibreDWG build stage (about six to eight minutes cold) is cached with `actions/cache`, so a warm job runs in about two minutes. |
| `audit.yml` (`Audit`)                       | Weekly Mondays `00:17 UTC` (`08:17 MYT`), `workflow_dispatch` on `main` | Runs `bun run audit` (`scripts/audit.ts`) against `main` to catch new advisories between pull requests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `release.yml` (`Release`)                   | Push to `main`, `workflow_dispatch`                                     | Runs `googleapis/release-please-action` (`release-please-config.json`, `.release-please-manifest.json`) to maintain the release PR, tag `vX.Y.Z`, and update `CHANGELOG.md`. Deploys are not tied to releases; merges to `main` deploy via `ci.yml`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `pr-header.yml` (`PR header`)               | Pull request `edited` on `main` (non-draft)                             | Re-checks the pull request body with `bun scripts/pr-header.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `assign-issues.yml` (`Assign issues`)       | Issue `opened` or `reopened` with no assignee                           | Assigns `area:*` issues to `AlaskanTuna`, or otherwise to the issue author when assignable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `milestone-issues.yml` (`Milestone issues`) | Issue `opened`, `reopened`, `milestoned`, `demilestoned`                | Adds `needs-milestone` and lists open milestones on unmilestoned open issues; removes the label once a milestone is assigned.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## Technical risks

Operational risks and architectural mitigations present in the current codebase:

| Risk area               | Failure mode                                    | Mitigation in code                                                                                                                                                                        |
| ----------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Jev availability**    | Upstream API timeout or rate limiting           | Precomputed fixtures in `server/fixtures/jev-cache.json`, cache-first lookup on GET routes (`playbooks`, `signals`), and fallback to `source: 'cache'` (`packages/jev/src/service.ts`).   |
| **Database latency**    | Neon compute endpoint cold start                | `GET /api/health` performs a live `select 1` ping (`db.ping()`) and `snapshots` cache (`SNAPSHOT_TTL_MS = 10_000`) absorbs read bursts.                                                   |
| **SQL prepared state**  | Pooled connection proxy statement-ID mismatches | `server/src/index.ts` opens `new SQL(databaseUrl)` with default Bun SQL client options; pooled connection strings must support prepared statements unless disabled in client options.     |
| **Cohort sample sizes** | Small sample sizes in deep funnel stages        | Automatic fallback ladder in `packages/core/src/sim/forecast.ts` from age cohort (minimum 8 resolved cases) to stage aggregate to global baseline, bounded by Wilson 95% score intervals. |
| **Search scaling**      | In-memory playbook index growth                 | `packages/core/src/jev.ts` indexes playbooks in memory with MiniSearch, sized for the small fixture catalog.                                                                              |
