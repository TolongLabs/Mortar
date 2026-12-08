# 0013. Closing a task records its result and raises any follow-up task in one transaction

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff often close a chase task after a call or banker check that did not yet resolve the blocker and need another follow-up scheduled for a future date. If closing the task and creating the follow-up happened in two separate API requests, a partial failure or double submission could leave the booking without an open chase or raise duplicate follow-up tasks.

## Decision

`PATCH /api/tasks/:id` in `server/src/app.ts` accepts `result` and `followUpOn` alongside `status: 'done'` and executes `db.updateTaskStatus` (`server/db/index.ts`) in one database write that records the close-out and optionally inserts the next dated task. Once a task leaves `open` status, subsequent close-outs with `result` or `followUpOn` return `409` so racing clicks cannot raise duplicate follow-ups.

## Consequences

- Chases that produce no immediate resolution stay visible on their owner's queue with a dated follow-up and clear audit trail.
- Concurrent or repeated close-out submissions cannot spawn two follow-up tasks for one completed task.
- A plain `status: 'done'` retry on an already `done` task remains idempotent (`200` returning the current task) without erasing its stored `result`.

## Alternatives

| Option                                  | Why not                                                                                             |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Separate close and create-task requests | A failed second request drops the booking off Today, and racing retries can create duplicate tasks. |
| Reopen the same task row in place       | Overwriting the task loses the timestamped record of what the completed attempt found.              |

## References

- [`docs/agents/notes.md`](/docs/agents/notes.md): task close-out rules under Gotchas.
- [`server/src/app.ts`](/server/src/app.ts): `PATCH /api/tasks/:id` close-out validation and `409` guard.
- [`server/db/index.ts`](/server/db/index.ts): `updateTaskStatus` atomic update and follow-up creation.
- [`server/db/__tests__/integration.test.ts`](/server/db/__tests__/integration.test.ts): close-out and concurrency tests.
