# Testing strategy

Mortar runs automated tests across every workspace package and root scripts, backed by `TEST_DATABASE_URL` PostgreSQL integration suites and `scripts/floor-guard.ts`.

Contents:

1.  [Runners and test layout](#runners-and-test-layout)
1.  [Unit and determinism tests](#unit-and-determinism-tests)
1.  [Service and integration tests](#service-and-integration-tests)
1.  [User interface verification](#user-interface-verification)
1.  [The floor guard and verify gate](#the-floor-guard-and-verify-gate)

## Runners and test layout

Root `bun run test` (`package.json`) runs `bun run --filter '*' test && bun run test:scripts`. Each workspace and root directory uses the runner and layout below:

| Scope           | Runner and command                                                                          | Environment     | Test locations                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------- |
| `packages/core` | `vitest run` (`packages/core/vitest.config.ts`)                                             | `node`          | Sibling `src/**/*.test.ts` and `src/cad/__tests__/*.test.ts`                                                        |
| `packages/jev`  | `vitest run` (`packages/jev/vitest.config.ts`)                                              | `node`          | Sibling `src/*.test.ts` (`service.test.ts`, `proxyClient.test.ts`)                                                  |
| `frontend`      | `vitest run --dir src` (`frontend/vite.config.ts`)                                          | `jsdom`         | `src/**/__tests__/*.test.ts(x)` and `src/tour/*.test.ts(x)`                                                         |
| `server`        | `bun --env-file=../.env test src && bun --env-file=../.env test db` (`server/package.json`) | Bun test runner | `server/src/**/__tests__/*.test.ts` and `server/db/__tests__/*.test.ts`                                             |
| Root `scripts`  | `vitest run` (`vitest.config.mts`)                                                          | `node`          | `scripts/*.test.ts` (`floor-guard.test.ts`, `house-style.test.ts`, `pr-header.test.ts`; excludes `scripts/demo/**`) |

`server/package.json` invokes `bun test src` and `bun test db` as two separate processes because Bun's `mock.module` in `server/src/__tests__/app.test.ts` rewrites module bindings for the whole process and would otherwise leak into database tests.

## Unit and determinism tests

Located in `packages/core/src/` (including `sim.test.ts`, `sim/*.test.ts`, `banks.test.ts`, `bank-clocks.test.ts`, `ball.test.ts`, `profiles.test.ts`, `units.test.ts`, `documents/*.test.ts`, `brain/*.test.ts`, and `cad/__tests__/*.test.ts`):

- **Deterministic generation (`sim.test.ts`):** Verifies that `generate({ seed: DEFAULT_SEED })` produces identical datasets across runs and splits sales ownership reproducibly.
- **Temporal integrity (`sim.test.ts`):** Asserts that zero generated events have an `occurredAt` or `recordedAt` date later than `REFERENCE_DATE` (`2026-09-18`).
- **Funnel progression and ordering (`sim.test.ts`, `sim/order.test.ts`, `sim/stage.test.ts`):** Validates that each booking has one `booked` event, monotonic funnel progression, SPA-gated stage progression, exit termination (`cancelled`, `lapsed`), and insertion-order preservation for same-day events.
- **Known-value math (`sim.test.ts`, `sim/forecast-range.test.ts`, `sim/cohort.test.ts`):** Verifies the Wilson 95% score interval (`[0.2366, 0.7634]` for 5/10), Poisson-binomial exact count ranges, cohort conversion rates, and annuity instalment math.
- **Backtest temporal isolation (`sim.test.ts`):** Verifies that `backtest` consumes no event recorded after `cutoffDate` during rate estimation.
- **Document ledger and CAD parsing (`banks.test.ts`, `bank-clocks.test.ts`, `cad/__tests__/*.test.ts`):** Verifies document request/receipt scoping, working-day bank clocks, DXF floor-plan and site-plan parsing, and layout rule resolution.

## Service and integration tests

Located in `packages/jev/src/` (`service.test.ts`, `proxyClient.test.ts`) and `server/` (`server/src/**/__tests__/`, `server/db/__tests__/`):

- **Database integration suite (`TEST_DATABASE_URL`):** `server/db/__tests__/integration.test.ts`, sibling `server/db/__tests__/*.test.ts` suites (`a23-delete-imported.test.ts`, `a25-appointment-date.test.ts`, `demo-units.test.ts`, `plan-list.test.ts`, `renovation.test.ts`, `replace-lock.test.ts`), and `server/src/documents/__tests__/*.test.ts` read `process.env.TEST_DATABASE_URL` and skip via `describe.skipIf(!TEST_DATABASE_URL)` when unset. They never read `DATABASE_URL`, preventing accidental execution against production. `integration.test.ts` applies the schema and calls `addDemoData` explicitly in `beforeAll`. Locally the team targets an isolated Neon test database (`mortar-test`); CI starts an empty `postgres:17` service container per run.
- **Assistant service and tools (`server/src/assistant/__tests__/assistant.test.ts`):** Tests read-only tool execution, booking access scoping, untrusted message fencing, rate limits, 30-second deadline enforcement, and `503 { fallback: true }` fallback when `GEMINI_API_KEY` is missing or calls fail.
- **Jev client and fallback ladder (`packages/jev/src/service.test.ts`, `proxyClient.test.ts`):** Tests question generation, fan-out assembly, Anthropic-Messages proxy adaptation, and degradation across live call, exact cache, stale cache, and unavailable states.
- **Document upload and extraction (`server/src/documents/__tests__/`):** Covers magic-byte sniffing, PII masking (`mask.test.ts`), deterministic reading, Gemini backup (`ai-backup.test.ts`, `with-ai.test.ts`), auto-update and 24-hour undo (`auto-update.test.ts`), linking/dismissal (`link-dismiss.test.ts`), and concurrency races (`race.test.ts`).
- **Database mappers and provenance (`server/db/__tests__/mappers.test.ts`, `integration.test.ts`):** Validates snake-case/camel-case mapping, snapshot caching (`snapshot-cache.test.ts`), idempotent `addDemoData`, and non-destructive `deleteDemoData`.

## User interface verification

Located in `frontend/src/` under `__tests__/` subdirectories and `frontend/src/tour/`:

- **Theme and design tokens (`frontend/src/__tests__/designTokens.test.ts`, `surfaces.test.ts`):** Verifies semantic CSS variables, card surfaces, and token coverage in `globals.css`.
- **Layout, routes, and table widths (`frontend/src/components/layout/__tests__/`, `frontend/src/pages/__tests__/LegalPage.test.tsx`):** Tests `PersonaRoute`, `AppSidebar` accessibility, `AppErrorBoundary`, `SiteShell`, and page rendering. `LegalPage.test.tsx` checks column sizing and non-truncation at desktop widths (1280 px and 1440 px), solid card surfaces, and queue sections.
- **Human-in-the-loop actions and tour (`BookingDetailPage.inlineReview.test.tsx`, `frontend/src/tour/*.test.ts(x)`):** Tests inline review of provisional Jev proposals (`confirm`, `dispute`, `dismiss`), Ask Mortar AI panel interactions (`AskPanel.test.tsx`), and tour anchors and keyboard behavior.
- **jsdom test boundaries (`docs/agents/notes.md`):** Tests mock `SalesChartBuilding` and `webgl.ts` because jsdom lacks WebGL 2 (`towerModel.test.ts` and `siteModel.test.ts` test the 3D geometry directly). Tests that open date pickers mock `@/components/ui/popover` with `frontend/src/components/bookings/__tests__/inlinePopover.tsx` to avoid Radix floating-ui stalls in jsdom.

## The floor guard and verify gate

`bun run verify` (`package.json`) runs four sequential checks:

1.  `bun run check`: `eslint --max-warnings 0` followed by `prettier --check .`.
1.  `bun run typecheck`: `bun run --filter '*' typecheck && tsc --noEmit -p scripts/tsconfig.json`.
1.  `bun run test`: all workspace tests plus `vitest run` on `scripts/*.test.ts`.
1.  `bun run floor-guard`: `bun scripts/floor-guard.ts --diff`.

`bun run house-style` (`scripts/house-style.ts`) checks all tracked and untracked text files (excluding `bun.lock`, `agent/`, `graphify-out/`, `.agents/skills/`, `.claude/skills/`, `docs/research/source/`, and `docs/demo/*.html|pdf`) for em dashes and emoji.

`scripts/floor-guard.ts --diff` diffs `origin/main`'s merge base against the working tree and untracked files (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.sql`, skipping `agent/`, `.agents/`, `.claude/skills/`, `graphify-out/`, `node_modules/`, and `scripts/floor-guard*.ts`) and exits `1` on any violation (or `2` if no merge base exists):

- New suppressions: `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`, `oxlint-disable`, or coverage ignores (`c8`, `v8`, `istanbul`).
- Skipped or focused tests: `skip`, `only`, `todo`, `xit`, `xdescribe`, or `xtest`.
- Net removal of assertions in test files.
- New empty `catch` blocks.
- New `TODO` or `FIXME` markers.
- Deleted test files.

A commit trailer `Floor-Guard-Allow: <reason>` on the branch converts violations into warnings (exit `0`).
