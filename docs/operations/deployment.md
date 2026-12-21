# Deployment

How changes on `main` pass `CI`, deploy to the live demo on Render, and roll back when something breaks.

Contents:

1.  [How main deploys](#how-main-deploys)
1.  [Render service settings](#render-service-settings)
1.  [Environment variables](#environment-variables)
1.  [Health check](#health-check)
1.  [Checking a deploy](#checking-a-deploy)
1.  [Rolling back](#rolling-back)

## How main deploys

There is no staging environment. Every squash merge to `main` triggers the `CI` workflow (`.github/workflows/ci.yml`), and Render deploys `main` only after `CI` passes.

`CI` runs on `ubuntu-latest` with an empty Postgres 17 service container (`TEST_DATABASE_URL=postgres://mortar:mortar@localhost:5432/mortar_test`) and executes:

1. Pull request checks (on pull requests only): runs `bun run audit`, and validates the pull request header (`bun scripts/pr-header.ts`).
2. Secret scan: runs Gitleaks 8.30.1 across the commit range using `.gitleaks.toml`.
3. `bun run verify`: runs `bun run check` (`lint` and `format:check`), `bun run typecheck`, `bun run test`, and `bun run floor-guard`.
4. `bun run build`: runs `tsc -b && vite build` in `frontend/` to produce `frontend/dist`.

Render uses a build filter that ignores `docs/**` and `**/*.md`, so a commit that touches only documentation does not trigger a redeploy.

## Render service settings

The live demo runs as a single Render web service, `mortar-server`, built from the root `Dockerfile` (`oven/bun:1.4.2-alpine` build and runtime stages). One Bun process (`bun server/src/index.ts`) serves both `/api/*` and the compiled `frontend/dist` assets on port `8080`.

| Setting                    | Value                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------- |
| Service name               | `mortar-server`                                                                                   |
| Runtime                    | Docker (root `Dockerfile`)                                                                        |
| Region                     | Singapore (next to Neon PostgreSQL in `ap-southeast-1`)                                           |
| Branch                     | `main`                                                                                            |
| Auto-deploy                | After CI checks pass                                                                              |
| Repository                 | `https://github.com/TolongLabs/Mortar`, branch `main`                                             |
| GitHub access              | Render's GitHub App in the TolongLabs organization must list `Mortar` under its repository access |
| Build filter ignored paths | `docs/**`, `**/*.md`                                                                              |
| Health check path          | `/api/health`                                                                                     |

The root `render.yaml` records these settings and the names of the environment variables. The service is not synced from that file, so the dashboard stays the authority: change both in the same pull request.

On startup, `server/src/index.ts` runs `applySchema` (`server/db/schema.sql`) idempotently before serving traffic.

## Environment variables

Production environment variables are configured in the Render dashboard under the `mortar-server` service Environment tab and never pass through GitHub or browser bundles.

| Variable            | Purpose                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------- |
| `DATABASE_URL`      | Required Postgres connection string for the Neon production branch                          |
| `TYPESAFE_API_KEY`  | Optional TypeSafe API key for live Jev classification                                       |
| `GEMINI_API_KEY`    | Optional Google Gemini API key for Ask Mortar AI (`POST /api/assistant`)                    |
| `ANTHROPIC_API_KEY` | Optional Claude API key for Ask Mortar AI, read with `AI_PROVIDER=anthropic`                |
| `GEMINI_MODEL`      | Optional Gemini model override (defaults to `gemini-3.5-flash-lite`)                        |
| `MORTAR_DEMO_RESET` | Optional switch; set to `off`, `false`, `0`, or `no` to disable demo data mutations (`403`) |
| `PORT`              | Port exposed by the container (`8080` in `Dockerfile`)                                      |
| `RENDER_GIT_COMMIT` | Set automatically by Render on each deploy and surfaced by `/api/health`                    |

## Health check

`GET /api/health` is public (no session cookie required) and reports live status in JSON (`server/src/app.ts`):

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

- `ok` and `db` report whether `db.ping()` succeeded against Postgres (`jevAnswers` is `null` when the ping fails).
- `jev` reports whether a live Jev service (`TYPESAFE_API_KEY` or `JEV_PROXY_URL`) is configured, not whether the last call succeeded.
- `assistant` reports whether a chat model is configured.
- `jevLastError` surfaces the last live Jev error when using `JEV_PROXY_URL` (`null` in TypeSafe API-key mode).
- `commit` reports `RENDER_GIT_COMMIT` (or `null` locally) so you can verify which commit is live.

## Checking a deploy

List recent deploys with the Render CLI:

```sh
render deploys list <service>
```

Once a deploy finishes, confirm the running commit and database connectivity against the live `/api/health` endpoint:

```sh
curl -sS https://mortar-d18f.onrender.com/api/health
```

## Rolling back

1. Open the merged pull request that introduced the regression on GitHub.
2. Click **Revert** and open the generated revert pull request.
3. Wait for `CI` to pass and merge the revert pull request to `main`.
4. Confirm Render builds and deploys the revert commit and check `/api/health` for the new `commit` SHA.
