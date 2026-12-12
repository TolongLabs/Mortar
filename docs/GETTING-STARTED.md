# Getting started

From a fresh clone to a running Mortar app with demo data loaded. Allow about 15 minutes.

Contents:

1.  [What you need](#what-you-need)
1.  [1. Clone and install](#1-clone-and-install)
1.  [2. Start Postgres and set .env](#2-start-postgres-and-set-env)
1.  [3. Start the app](#3-start-the-app)
1.  [4. Sign in and load demo data](#4-sign-in-and-load-demo-data)
1.  [5. Run the verify gate](#5-run-the-verify-gate)
1.  [Where next](#where-next)

## What you need

| Tool                       | Why                                                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Bun 1.4.2                  | Runs every workspace and script; pinned by `packageManager` in root `package.json`                                |
| Git                        | Clones the repository and runs local hooks                                                                        |
| Postgres 17                | Stores bookings, events, messages, tasks, documents, and cached Jev answers                                       |
| Docker (optional)          | Runs a local Postgres 17 container if you do not have Postgres or a Neon dev branch                               |
| Gitleaks 8.30.1 (optional) | Scans staged changes in `.husky/pre-commit`; the hook warns and skips locally when missing, and CI always runs it |

## 1. Clone and install

```sh
git clone https://github.com/TolongLabs/Mortar.git
cd Mortar
bun install
```

`bun install` installs all workspaces (`frontend`, `server`, `packages/core`, `packages/jev`) and runs `prepare` (`husky`) to wire `.husky/` commit hooks.

## 2. Start Postgres and set .env

Start a local Postgres 17 container if you are not using a Neon dev branch:

```sh
docker run -d --name mortar-pg -e POSTGRES_PASSWORD=mortar -e POSTGRES_DB=mortar -p 5432:5432 postgres:17-alpine
```

Copy `.env.example` to `.env` at the repository root and set `DATABASE_URL`:

```sh
cp .env.example .env
```

Set `DATABASE_URL=postgres://postgres:mortar@localhost:5432/mortar` in `.env`. An empty database is fine because `server/src/index.ts` applies `server/db/schema.sql` on boot.

| Variable            | Required | What the app does without it                                                                                                                                                    |
| ------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`      | Yes      | Server exits on boot (`server/src/index.ts`)                                                                                                                                    |
| `TYPESAFE_API_KEY`  | No       | Jev runs cache-only unless `JEV_PROXY_URL` is set; Settings System Status shows `Missing` for Mortar AI Readings                                                                |
| `JEV_PROXY_URL`     | No       | Used only when `TYPESAFE_API_KEY` is unset; without both, Jev serves cached and neutral answers only                                                                            |
| `JEV_PROXY_KEY`     | No       | Sends an empty `x-api-key` header to the local Jev proxy                                                                                                                        |
| `JEV_PROXY_MODEL`   | No       | Defaults to `gemini-3.5-flash-lite` in `server/src/index.ts`                                                                                                                    |
| `GEMINI_API_KEY`    | No       | `POST /api/assistant` returns `503` `{ fallback: true }`, Ask Mortar AI falls back to scripted `askBrain` answers, and Settings System Status shows `Missing` for Ask Mortar AI |
| `GEMINI_MODEL`      | No       | Defaults to `gemini-3.5-flash-lite` in `server/src/assistant/index.ts`                                                                                                          |
| `TEST_DATABASE_URL` | No       | Database integration tests (`server/db/__tests__/integration.test.ts` and `server/src/documents/__tests__/`) skip without touching `DATABASE_URL`                               |
| `PORT`              | No       | Bun API defaults to port `8787` in every environment; Docker exposes `8080`, so set `PORT=8080` when serving on that container port                                             |
| `FRONTEND_PORT`     | No       | Vite dev server listens on `5173` (`frontend/vite.config.ts`)                                                                                                                   |

## 3. Start the app

```sh
bun run dev
```

This starts the Bun API server on `http://localhost:8787` and the Vite frontend on `http://localhost:5173` (proxying `/api` to the API). The database starts empty with zero bookings.

## 4. Sign in and load demo data

1. Open `http://localhost:5173/sign-in` in your browser.
2. Pick **Robert Khoo** on **Choose A Desk** and select **Continue As Robert Khoo**. Every profile opens **Overview** (`/chase`).
3. Open **Settings** (`/settings`) under **More** in the profile menu.
4. Click **Add Demo Data** in the **Demo Data** card.

Only Manager can run Add Demo Data. It loads the canonical synthetic dataset (140 generated bookings, 8 story cases `BK-9001` through `BK-9008`, loan applications, messages, events, playbooks, and precomputed Jev answers). You can also load the same seed from the terminal with `bun run db:reset`.

## 5. Run the verify gate

```sh
bun run verify
```

This runs `bun run check` (`lint` and `format:check`), `bun run typecheck`, `bun run test`, and `bun run floor-guard` (comparing against `origin/main`). It must pass before you open a pull request.

## Where next

1. Keep the [glossary](GLOSSARY.md) open while reading the code.
2. Use [DEVELOPMENT.md](DEVELOPMENT.md) for workspace scripts, testing, Jev proxy setup, and asset pipelines.
3. Read the [docs map](README.md) and the [technical requirements](TRD.md) for architecture and data retention rules.
4. Read [CONTRIBUTING.md](/.github/CONTRIBUTING.md) before creating your first branch.
