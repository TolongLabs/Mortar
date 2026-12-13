# Development

Day-to-day commands, tests, checks, local AI setup, and asset pipelines for Mortar.

Contents:

1.  [Root scripts](#root-scripts)
1.  [Workspace scripts](#workspace-scripts)
1.  [Running one workspace](#running-one-workspace)
1.  [Tests and the test database](#tests-and-the-test-database)
1.  [Formatting and house style](#formatting-and-house-style)
1.  [The floor guard](#the-floor-guard)
1.  [Git hooks](#git-hooks)
1.  [The code graph](#the-code-graph)
1.  [Jev locally](#jev-locally)
1.  [Ask Mortar AI locally](#ask-mortar-ai-locally)
1.  [Demo video pipeline](#demo-video-pipeline)
1.  [Diagram pipeline](#diagram-pipeline)
1.  [CAD samples](#cad-samples)

## Root scripts

Run these from the repository root (`package.json`).

| Command                  | What it does                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run dev`            | Starts `server` (`:8787`) and `frontend` (`:5173`) together with `concurrently`                                                                               |
| `bun run build`          | Builds `frontend` (`tsc -b && vite build` into `frontend/dist`)                                                                                               |
| `bun run db:reset`       | Runs `server/db/cli.ts`: applies `server/db/schema.sql`, then `deleteDemoData` and `addDemoData` (`resetDemoData`), so visitor work on demo bookings goes too |
| `bun run jev:precompute` | Runs `@mortar/jev` `precompute.ts` to refresh `server/fixtures/jev-cache.json`                                                                                |
| `bun run lint`           | Runs ESLint across TypeScript and JS sources with `--max-warnings 0`                                                                                          |
| `bun run typecheck`      | Runs `typecheck` in every workspace and `tsc --noEmit -p scripts/tsconfig.json`                                                                               |
| `bun run test`           | Runs `test` in every workspace and `bun run test:scripts`                                                                                                     |
| `bun run test:scripts`   | Runs Vitest on root script tests (`scripts/*.test.ts`)                                                                                                        |
| `bun run check`          | Runs `bun run lint` and `bun run format:check`                                                                                                                |
| `bun run house-style`    | Runs `scripts/house-style.ts` to reject em dashes and emojis                                                                                                  |
| `bun run deck:notes`     | Copies `docs/demo/final/pitch-script.md` into the final deck as its speaker notes                                                                             |
| `bun run floor-guard`    | Runs `scripts/floor-guard.ts --diff` against `origin/main`                                                                                                    |
| `bun run verify`         | Runs `check`, `typecheck`, `test`, and `floor-guard` in sequence                                                                                              |
| `bun run format`         | Rewrites repository files with Prettier                                                                                                                       |
| `bun run format:check`   | Checks Prettier formatting without modifying files                                                                                                            |
| `bun run audit`          | Runs `scripts/audit.ts` (`bun audit --json` against allowed advisories)                                                                                       |
| `bun run graph`          | Runs `graphify update .` to rebuild the local `graphify-out/` code graph                                                                                      |
| `bun run prepare`        | Runs `husky` to wire git hooks on `bun install`                                                                                                               |

## Workspace scripts

| Workspace      | Script              | What it does                                                                                |
| -------------- | ------------------- | ------------------------------------------------------------------------------------------- |
| `frontend`     | `dev`               | Starts the Vite development server                                                          |
| `frontend`     | `build`             | Runs `tsc -b` and writes the production bundle to `frontend/dist`                           |
| `frontend`     | `preview`           | Serves the built `frontend/dist` bundle with `vite preview`                                 |
| `frontend`     | `typecheck`         | Runs `tsc -b` on the frontend project                                                       |
| `frontend`     | `template:bookings` | Runs `frontend/scripts/booking-template.mjs` to regenerate the booking spreadsheet template |
| `frontend`     | `test`              | Runs Vitest under `frontend/src` in jsdom                                                   |
| `server`       | `dev`               | Loads root `.env` and runs `server/src/index.ts` with `--hot` reload                        |
| `server`       | `start`             | Starts `server/src/index.ts` using process environment variables                            |
| `server`       | `db:reset`          | Loads root `.env` and runs `server/db/cli.ts`                                               |
| `server`       | `typecheck`         | Runs `tsc --noEmit` for the server                                                          |
| `server`       | `test`              | Loads root `.env` and runs `bun test src` and `bun test db` in separate processes           |
| `@mortar/core` | `typecheck`         | Runs `tsc --noEmit` for `packages/core`                                                     |
| `@mortar/core` | `test`              | Runs the Vitest suite for `packages/core`                                                   |
| `@mortar/jev`  | `typecheck`         | Runs `tsc --noEmit` for `packages/jev`                                                      |
| `@mortar/jev`  | `test`              | Runs the Vitest suite for `packages/jev`                                                    |
| `@mortar/jev`  | `jev:precompute`    | Runs `packages/jev/scripts/precompute.ts`                                                   |

## Running one workspace

Pass `--filter` from the repository root to target a single workspace by package name or folder name:

```sh
bun run --filter frontend dev
bun run --filter server test
bun run --filter @mortar/core test
bun run --filter @mortar/jev typecheck
```

## Tests and the test database

- `frontend`, `@mortar/core`, `@mortar/jev`, and `scripts/` run under Vitest. Frontend tests use jsdom via `frontend/vite.config.ts`.
- `server` runs `bun test src` and `bun test db` as two separate `bun test` processes because `mock.module` in `server/src/__tests__/app.test.ts` alters module bindings across the whole process.
- Database integration tests (`server/db/__tests__/integration.test.ts` and `server/src/documents/__tests__/`) read `TEST_DATABASE_URL`, never `DATABASE_URL`, and skip cleanly when `TEST_DATABASE_URL` is unset.
- Never point `TEST_DATABASE_URL` at production. Locally the team uses the separate Neon project `mortar-test`; in CI (`.github/workflows/ci.yml`) each run starts an empty Postgres 17 service container.

## Formatting and house style

- Prettier settings live in `.prettierrc.json` (120 print width, single quotes, no semicolons, no trailing commas). Run `bun run format` before committing.
- Markdown documents follow [markdown-style.md](/docs/agents/markdown-style.md) (one line per paragraph, `Contents:` list, sentence case headings, explicit `/docs/...` cross-folder links).
- `bun run house-style` runs `scripts/house-style.ts` and fails on any em dash or emoji outside `bun.lock`, `graphify-out/`, `.agents/skills/`, `.claude/skills/`, `docs/research/source/`, and `.html`/`.pdf` files in `docs/demo/`.

## The floor guard

`bun run floor-guard` runs `scripts/floor-guard.ts --diff`, comparing the working tree and untracked code files against the merge base with `origin/main`. It fails if a diff introduces:

- Suppressions (`@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`, `oxlint-disable`, `c8`/`v8`/`istanbul ignore`)
- Skipped or focused tests (`skip`, `only`, `todo`, `xit`, `xdescribe`, `xtest`) or deleted test files
- Net fewer test assertions
- Empty `catch {}` blocks or unfinished-work markers (`scripts/floor-guard.ts`)

If a violation is genuinely intended (such as removing dead code along with its tests), only a human author may add a `Floor-Guard-Allow: <reason>` trailer on a branch commit to turn the failure into a warning.

## Git hooks

`bun install` configures `.husky/` via `prepare` (`package.json`):

- `.husky/pre-commit`: runs `gitleaks git --config .gitleaks.toml --redact --no-banner --staged --pre-commit` when Gitleaks is installed (warns and skips locally when absent; CI runs Gitleaks 8.30.1 on every pull request), and runs `bunx lint-staged` (`eslint --fix` on `.ts`/`.tsx`/`.mjs`/`.mts` and `prettier --write --ignore-unknown` on all staged files).
- `.husky/commit-msg`: runs `bunx commitlint --edit "$1"` to enforce Conventional Commits (`<type>(<scope>): <description>`).

## The code graph

`bun run graph` runs `graphify update .` using `graphifyy[sql]==0.9.71` (`docs/agents/graphify.md`). `graphify-out/` is gitignored and never committed: run `bun run graph` after cloning and after pulling. A build from nothing takes about 20 seconds and needs no model.

## Jev locally

Without `TYPESAFE_API_KEY`, Jev serves precomputed and cached answers only unless `JEV_PROXY_URL` is configured. Setting `JEV_PROXY_URL` (base URL without `/v1/messages`), optional `JEV_PROXY_KEY`, and `JEV_PROXY_MODEL` (defaults to `gemini-3.5-flash-lite`) routes Jev calls through `createProxySystemOne` (`packages/jev/src/proxyClient.ts`) to a local Anthropic-Messages-compatible proxy.

Never point `JEV_PROXY_URL` at real buyer or booking records, because case state and message bodies are sent to the model behind the proxy.

To refresh `server/fixtures/jev-cache.json` against the TypeSafe API, set `TYPESAFE_API_KEY` in `.env` or the shell and run:

```sh
bun run jev:precompute
```

`packages/jev/scripts/precompute.ts` makes the calls `precomputeSteps` lists (`packages/jev/src/precomputePlan.ts`): fixture message extractions, story signals, next action and default-query playbooks, and next actions for up to 25 stalled generated bookings. With `JEV_PROXY_URL` set it calls the local model proxy, otherwise TypeSafe with `TYPESAFE_API_KEY`. It retries a failed call once and writes nothing unless every call returns a live answer. `packages/jev/src/precomputePlan.test.ts` fails when the file no longer holds an exact-hash answer for each call, so run the script again after a change to stall wording, a question or the demo dataset.

## Ask Mortar AI locally

Set `GEMINI_API_KEY` in `.env` to enable `POST /api/assistant` and `POST /api/assistant/stream` (`server/src/assistant/index.ts`), optionally overriding `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`). To use a local or other OpenAI-compatible model instead, set `AI_PROVIDER=openai-compatible`, `AI_BASE_URL` (such as `http://localhost:11434/v1`) and `AI_MODEL` (`docs/architecture/mortar-ai.md#provider`). With no model configured, `/api/assistant` returns `503` `{ fallback: true }` and `AskPanel` falls back to the scripted `askBrain` responses in `packages/core/src/brain/`.

On Gemini's free tier, Google may use prompts and answers to improve its products; use only synthetic demo data.

## Demo video pipeline

See [scripts/demo/README.md](/scripts/demo/README.md) for the Playwright capture, pitch-deck slide rendering, narration synthesis, subtitle burning, and MP4 mux pipeline. Recording targets an explicit disposable deployment (`DEMO_WEB`) and leaves edits on the target.

## Diagram pipeline

Architecture and documentation diagrams are rendered from sources in `docs/assets/diagrams/src/`:

```sh
node scripts/diagrams/render.mjs <name>
```

See [docs/assets/diagrams/README.md](/docs/assets/diagrams/README.md) for authoring and rendering details.

## CAD samples

Floor-plan and site-plan DXF layer rules (`M-WALL`, `M-ROOM`, `M-DOOR`, `M-WINDOW`, `M-FURN`, `M-UNIT`) and sample files (`layout-a.dxf`, `layout-b.dxf`, `site-plan.dxf`, generated by `node scripts/make-sample-dxf.mjs`) are documented in [docs/cad/README.md](/docs/cad/README.md).
