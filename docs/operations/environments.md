# Environments

Local development, CI, and the live demo: what runs where, which database each uses, and every environment variable with where it is set and what happens without it.

Contents:

1.  [Environment matrix](#environment-matrix)
1.  [Variables](#variables)
1.  [Where values are set](#where-values-are-set)

## Environment matrix

| Environment | What runs                                                                                                                                                                | Database                                                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local       | Bun workspaces (`frontend`, `server`, `packages/core`, `packages/jev` in `package.json`); `bun run dev` starts the Bun API on `8787` and Vite on `5173`                  | Local Postgres 17 container (`docker compose up -d` via `docker-compose.yml`, or `docker run` in `docs/GETTING-STARTED.md`) or a Neon dev branch, via `DATABASE_URL` |
| CI          | GitHub Actions (`CI` in `.github/workflows/ci.yml`) with an empty Postgres 17 service container; `TEST_DATABASE_URL=postgres://mortar:mortar@localhost:5432/mortar_test` | Throwaway `mortar_test` database, fresh per run                                                                                                                      |
| Live demo   | Render web service `mortar-server`, built from the root `Dockerfile` (`oven/bun:1.4.2-alpine`); one Bun process serves `/api/*` and `frontend/dist` on `8080`            | Neon production branch, via `DATABASE_URL` in the Render Environment tab (`docs/operations/deployment.md`)                                                           |

There is no staging environment and no preview deployment with a database. Render deploys `main` only after `CI` passes; a commit touching only `docs/**` or `**/*.md` is skipped by the build filter (`docs/operations/deployment.md`).

## Variables

| Variable            | Required                 | Where it is set                                                                 | What happens without it                                                                                                                                                                               |
| ------------------- | ------------------------ | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`      | Yes                      | `.env` locally; Render Environment tab                                          | The server exits on boot (`DATABASE_URL is not set` in `server/src/index.ts`)                                                                                                                         |
| `TYPESAFE_API_KEY`  | No                       | Render Environment tab                                                          | Jev runs cache-only unless `JEV_PROXY_URL` is set; Settings System Status shows `Missing` for Mortar AI Readings (`docs/GETTING-STARTED.md`)                                                          |
| `JEV_PROXY_URL`     | No                       | `.env` locally                                                                  | Used only when `TYPESAFE_API_KEY` is unset; without both, Jev serves cached and neutral answers only                                                                                                  |
| `JEV_PROXY_KEY`     | No                       | `.env` locally                                                                  | Sends an empty `x-api-key` header to the local Jev proxy                                                                                                                                              |
| `JEV_PROXY_MODEL`   | No                       | `.env` locally                                                                  | Defaults to `gemini-3.5-flash-lite` in `server/src/index.ts`; read with `\|\|`, not `??`, because `.env.example` ships it empty (`docs/agents/notes.md`)                                              |
| `AI_PROVIDER`       | No                       | Render Environment tab                                                          | Gemini. `openai-compatible` switches Ask Mortar AI and the document AI backup to `AI_BASE_URL`; any other value stops the server on boot (`readAiProvider` in `server/src/assistant/model.ts`)        |
| `AI_BASE_URL`       | With `openai-compatible` | Render Environment tab                                                          | The OpenAI-compatible provider is not configured, so Ask Mortar AI falls back as with no key. Must be https, or http on localhost only, or the server stops on boot (`readAiBaseUrl`)                 |
| `AI_MODEL`          | With `openai-compatible` | Render Environment tab                                                          | OpenAI-compatible: not configured. Gemini: falls back to `GEMINI_MODEL`, then `gemini-3.5-flash-lite`                                                                                                 |
| `AI_API_KEY`        | No                       | Render Environment tab                                                          | OpenAI-compatible: no `authorization` header is sent, which suits a self-hosted model. Gemini: falls back to `GEMINI_API_KEY`                                                                         |
| `GEMINI_API_KEY`    | No                       | Render Environment tab                                                          | With Gemini and no `AI_API_KEY`, `POST /api/assistant` returns `503` `{ fallback: true }`, Ask Mortar AI falls back to scripted answers, and Settings System Status shows `Missing` for Ask Mortar AI |
| `GEMINI_MODEL`      | No                       | Render Environment tab                                                          | Defaults to `gemini-3.5-flash-lite` (`DEFAULT_GEMINI_MODEL` in `server/src/assistant/model.ts`)                                                                                                       |
| `MORTAR_DEMO_RESET` | No                       | Render Environment tab (real-data hosts)                                        | Demo data actions stay enabled; any server holding real data must set it to `off`, `false`, `0` or `no` or both demo endpoints stay open (`server/src/util.ts`)                                       |
| `TEST_DATABASE_URL` | No                       | Local shell; `CI` sets its own                                                  | Database integration tests skip without touching `DATABASE_URL`; never point it at production (`docs/operations/demo-data.md`)                                                                        |
| `POSTGRES_PORT`     | No                       | `.env` or shell locally                                                         | `docker-compose.yml` maps local Postgres 17 on port `5434` to container port `5432` (creating `mortar` and `mortar_test` via `scripts/postgres-init.sql`)                                             |
| `PORT`              | No                       | Render Environment tab (set `PORT=8080` to match `EXPOSE 8080` in `Dockerfile`) | Bun API defaults to `8787`; the container exposes `8080`, so set `PORT=8080` when serving there (`docs/GETTING-STARTED.md`)                                                                           |
| `FRONTEND_PORT`     | No                       | `.env` locally                                                                  | Vite dev server listens on `5173` (`frontend/vite.config.ts`)                                                                                                                                         |
| `RENDER_GIT_COMMIT` | No                       | Set automatically by Render                                                     | `/api/health` reports `commit: null` instead of the running SHA (`server/src/app.ts`)                                                                                                                 |

`AI_API_KEY` and `AI_BASE_URL` are read only by the Bun server (`server/src/index.ts`). `TYPESAFE_API_KEY`, `JEV_PROXY_KEY` and `GEMINI_API_KEY` are read only by the Bun server and local workspace CLI scripts (`packages/jev/scripts/precompute.ts`, `server/src/assistant/live-check.ts`) and never reach the browser or the log (`DATABASE_URL` is read in `server/src/index.ts` and `server/db/cli.ts`). No `VITE_*` variable holds a secret (`docs/architecture/security-privacy.md`).

## Where values are set

Local values live in `.env` at the repository root, copied from `.env.example` (gitignored, never committed). The `server/db` tests read `TEST_DATABASE_URL` only and skip when it is unset (`server/src/documents/__tests__/` follow the same rule).

CI sets its own `TEST_DATABASE_URL` pointing at its Postgres 17 service container (`.github/workflows/ci.yml`); production credentials never appear there.

Production values live in the Render dashboard under the `mortar-server` service Environment tab and never pass through GitHub or browser bundles (`docs/operations/deployment.md`). Updating a Render variable needs a redeploy before the new value takes effect. Do not put secrets in this repository; Gitleaks scans each commit range in `CI` (`.gitleaks.toml`).
