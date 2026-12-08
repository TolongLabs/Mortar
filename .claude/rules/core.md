---
paths:
  - 'packages/**'
---

# Core and Jev rules

Shared domain logic (`packages/core/`) and the Jev client (`packages/jev/`). Both workspaces stay free of browser, React and database side effects.

Contents:

1.  [Purity and workspace exports](#purity-and-workspace-exports)
1.  [Simulation and forecasting determinism](#simulation-and-forecasting-determinism)
1.  [Access, units and document rules](#access-units-and-document-rules)
1.  [Jev service and fallback ladder](#jev-service-and-fallback-ladder)

## Purity and workspace exports

- **Keep `@mortar/core` pure, DOM-free and network-free.** Export shared types and helpers from `packages/core/src/index.ts` (and CAD functions from `packages/core/src/cad/index.ts`). Both `frontend/` and `server/` resolve `@mortar/core` directly to TypeScript source with no build step.
- **Cover shared rules with sibling unit tests.** Place `*.test.ts` beside the module so `bun run test` exercises it directly.

## Simulation and forecasting determinism

- **Keep generation deterministic and bounded by `REFERENCE_DATE`.** `generateDataset` (`packages/core/src/sim/generate.ts`) reads `createRng(seed)` (`packages/core/src/sim/random.ts`) and `REFERENCE_DATE` (`2026-09-18`); no generated event may carry an `occurredAt` after `REFERENCE_DATE`.
- **Keep `forecastInsights()` as the single forecast calculation (`packages/core/src/sim/insights.ts`).** Read only authorized bookings and confirmed events known by the report date, end the conversion horizon at day 30 (`HORIZON_DAYS`), report exact independent-outcome count ranges (never confidence intervals), and treat missing history as unavailable rather than a supported zero.
- **Distinguish `open` from `live`.** `deriveCase` computes both (`packages/core/src/sim/cases.ts`): `open` means unsigned and not exited; `live` adds `ageDays < HORIZON_DAYS`. `stallReasons` and Ask's `isOpen` (`packages/core/src/brain/helpers.ts`) filter on `open`, never `isLive`.
- **Isolate backtest history.** `backtest` (`packages/core/src/sim/forecast.ts`) consumes no event recorded after `cutoffDate`.

## Access, units and document rules

- **Derive access from confirmed case state (`packages/core/src/profiles.ts`).** `canAccessBooking`, `currentCaseAssignee`, `scopeSnapshot` and `canManageTaskStatus` use confirmed case summaries and open tasks only, never AI suggestions or law firm names.
- **Normalize units through `layoutUnit` and `unitKey` (`packages/core/src/units.ts`).** Validate unit codes against `ProjectSettings` (`skip-four` vs `plain`) so held-unit checks compare like with like.
- **Keep AI-assisted document readings provisional (`packages/core/src/documents/decide.ts`).** `decide()` returns `{ kind: 'auto' }` only when all sure-rule conditions hold and `ctx.ai` is `false`; `ctx.ai === true` caps the result at `proposal`. `canUndo` (`packages/core/src/documents/undo.ts`) enforces the 24-hour undo window and blocks undo once a dependent confirmed event exists.
- **Gate playbooks and Ask matching carefully.** `playbookValidated` (`packages/core/src/jev.ts`) requires `status === 'approved'` and a non-empty `reviewer`. `matchQuestion` (`packages/core/src/brain/index.ts`) gates on query coverage (`MIN_COVERAGE`) with keyword score as a floor.

## Jev service and fallback ladder

- **Respect the 3-second timeout and fallback order (`packages/jev/src/service.ts`).** `createJevService` defaults to `timeoutMs = 3000` with `maxRetries: 0` and falls back in order: live call -> exact-hash cache -> stale cache -> neutral answer (`UNAVAILABLE`).
- **Keep cache-first vs live-first job modes distinct.** `rankPlaybooks` and `signals` (`cacheFirst: true`) serve exact-hash cache hits without calling the model; `extract` and `nextAction` (`cacheFirst: false`) call the model first when configured and cache the result.
- **Use `createProxySystemOne` (`packages/jev/src/proxyClient.ts`) for local synthetic runs only** when `TYPESAFE_API_KEY` is unset.
