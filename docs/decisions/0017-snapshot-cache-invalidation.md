# 0017. Database snapshots are cached until a write or explicit invalidation clears them

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Building a snapshot requires eight database queries and a full case derivation pass across bookings, applications, events, messages and tasks. On a small Render container (512 MB RAM, 0.1 CPU), a burst of concurrent page loads rebuilding snapshots independently starves the process and risks failing health checks. At the same time, cached snapshots cannot serve stale records after a mutation or demo reset.

## Decision

`createDatabase` (`server/db/index.ts`) shares one built snapshot through `cacheSnapshot` (`server/db/snapshot-cache.ts`) with a 10-second TTL, and wraps every `Database` method not listed in `SNAPSHOT_READS` using `forgetOnWrite` so any write drops the cache on completion. `cacheBodies` further shares serialized per-profile JSON responses for the active snapshot promise, and raw SQL writers such as `addDemoData` and `deleteDemoData` call `db.forgetSnapshot()` explicitly.

## Consequences

- Bursts of simultaneous page loads share one database read and one per-profile serialization pass.
- New write methods added to `Database` automatically invalidate the snapshot cache unless explicitly registered in `SNAPSHOT_READS`.
- Any code that bypasses `Database` methods with direct SQL must call `db.forgetSnapshot()` or leave data stale up to the 10-second TTL.

## Alternatives

| Option                                     | Why not                                                                                             |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Query and derive snapshot on every request | Concurrent page loads starve the 0.1 CPU Render container and trigger health-check restarts.        |
| Manual cache invalidation per write route  | Per-route invalidation is easily forgotten on new mutations, whereas `forgetOnWrite` defaults safe. |

## References

- [`docs/agents/notes.md`](/docs/agents/notes.md): snapshot cache and raw SQL invalidation under Gotchas.
- [`server/db/snapshot-cache.ts`](/server/db/snapshot-cache.ts): `cacheSnapshot`, `forgetOnWrite` and `cacheBodies`.
- [`server/db/index.ts`](/server/db/index.ts): `SNAPSHOT_READS`, `forgetSnapshot` and `createDatabase`.
- [`server/src/app.ts`](/server/src/app.ts): `snapshotBodies` usage on `GET /api/snapshot`.
