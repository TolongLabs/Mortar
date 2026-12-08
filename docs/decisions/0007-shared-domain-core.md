# 0007. The browser and server share pure domain rules in `@mortar/core`

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar derives case stages, stall reasons, ball-in-court ownership, financing risk, forecast figures and playbook search on both the server (for scoping, validation and Ask Mortar AI tools) and the React client (for views, filters and live previews). Reimplementing these rules separately in the browser and API server would let stage thresholds, conversion numbers or error checks drift apart. Keeping domain math pure and dependency-free lets both environments run identical logic.

## Decision

All pure domain types, case derivation, ball-in-court logic, risk scoring, forecasting, sheet parsing and playbook helpers live in `packages/core` (`@mortar/core`) with zero DOM or server runtime dependencies. Both `frontend` and `server` import `@mortar/core` straight from its TypeScript source (`packages/core/src/index.ts`) without a separate package build step.

## Consequences

- Server routes, Ask Mortar AI tools, forecast reports and browser desks evaluate the exact same functions and constants.
- Spreadsheet validation (`checkBookingDraft`), unit normalization (`layoutUnit`) and case access rules run consistently before and after network submission.
- `packages/core` stays constrained to pure TypeScript without Node, Bun or browser-only imports.

## Alternatives

| Option                                      | Why not                                                                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Duplicate domain rules in server and client | Separate implementations drift on edge cases such as same-day stalls and document ledger rules. |
| Server-compute every UI view model via API  | Moving every filter and derivation onto dedicated endpoints adds latency and API surface.       |

## References

- [`docs/TRD.md`](/docs/TRD.md): Pure Core Library under Architecture And Components.
- [`docs/agents/notes.md`](/docs/agents/notes.md): Toolchain shared types and workspace recipe.
- [`packages/core/package.json`](/packages/core/package.json): `@mortar/core` package manifest and subpaths.
- [`packages/core/src/index.ts`](/packages/core/src/index.ts): shared domain exports.
