# 0025. Database integration tests require `TEST_DATABASE_URL` and never read `DATABASE_URL`

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

`server/db/__tests__/integration.test.ts` and `server/src/documents/__tests__/` apply schemas, insert test rows, run demo resets and delete rows. `server`'s test script loads `../.env`, where `DATABASE_URL` frequently points to the shared or production Neon database. Reading `DATABASE_URL` in tests could corrupt or wipe live data.

## Decision

Database integration tests read only `process.env.TEST_DATABASE_URL` and skip cleanly via `describe.skipIf(!TEST_DATABASE_URL)` when it is unset. Local development targets the isolated Neon `mortar-test` database, while `.github/workflows/ci.yml` runs `bun run verify` against an ephemeral `postgres:17` service container created per job.

## Consequences

- Running `bun run test` locally without a disposable database never touches `DATABASE_URL`.
- Every CI run executes the full PostgreSQL integration suite on a clean, isolated Postgres 17 instance.
- Contributors running database tests locally must configure `TEST_DATABASE_URL` explicitly in `.env`.

## Alternatives

| Option                                 | Why not                                                                                            |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Fall back to `DATABASE_URL` when unset | Local `.env` files often target production, so falling back risks destructive writes to live data. |
| Mock SQL in every database test        | Mocks would not verify `schema.sql`, SQL constraints, transactions or Postgres error handling.     |

## References

- [`docs/TRD.md`](/docs/TRD.md): Service And Integration Tests under Testing Strategy.
- [`docs/agents/notes.md`](/docs/agents/notes.md): `TEST_DATABASE_URL` rule under Gotchas.
- [`server/db/__tests__/integration.test.ts`](/server/db/__tests__/integration.test.ts): `TEST_DATABASE_URL` guard and suite setup.
- [`.github/workflows/ci.yml`](/.github/workflows/ci.yml): ephemeral `postgres:17` service container and `TEST_DATABASE_URL` env.
