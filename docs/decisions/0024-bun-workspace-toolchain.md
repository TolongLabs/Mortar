# 0024. Bun runs every workspace check, with server source and database tests in separate processes

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar is a monorepo with `frontend`, `server`, `packages/core`, `packages/jev` and `scripts`. Running checks only at the root would miss workspace suites. Server source and database tests run in separate Bun processes to isolate process-wide module mocks.

## Decision

Bun (`packageManager: "bun@1.4.2"`) installs the workspaces; root `typecheck` and `test` fan out with `bun run --filter '*' <script>` in `package.json`, `build` targets `frontend`, and `lint` runs ESLint from the root. `server/package.json` executes its tests as two separate invocations (`bun --env-file=../.env test src && bun --env-file=../.env test db`). Adding a script of the same name to a new workspace joins root `typecheck` and `test` runs automatically.

## Consequences

- One lockfile (`bun.lock`) and one `bun run verify` command gate lint, formatting, house style, typechecking, tests and `scripts/floor-guard.ts`.
- `mock.module` overrides in `server/src/__tests__/` cannot pollute `server/db/__tests__/` because each runs in its own OS process.
- Merging `server/src` and `server/db` back into one `bun test` invocation remains disallowed.

## Alternatives

| Option                                          | Why not                                                                                                                                                              |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run root checks only without workspace fanout   | Workspace typecheck or test regressions would stay invisible unless every package ran explicitly.                                                                    |
| Combine server `src` and `db` in one `bun test` | Process-wide `mock.module` bindings would leak into downstream database integration tests.                                                                           |
| Stay on Bun 1.3.14                              | Its first load of the `unpdf` PDF bundle after a start peaks near 800 MB against about 90 MB on 1.4.2, which kills the 512 MB live instance on the first PDF upload. |

## References

- [`package.json`](/package.json): `packageManager`, `workspaces` and `--filter '*'` scripts.
- [#205](https://github.com/TolongLabs/Mortar/issues/205): the memory measurements behind the Bun version, and the `image` job in `.github/workflows/ci.yml` that guards it.
- [`server/package.json`](/server/package.json): split `src` and `db` `bun test` command.
- [`docs/agents/notes.md`](/docs/agents/notes.md): workspace layout and `mock.module` isolation note under Gotchas.
