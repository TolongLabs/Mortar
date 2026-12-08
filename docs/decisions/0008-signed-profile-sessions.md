# 0008. Signed server sessions enforce profile data access, booking imports and task status changes

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff switch between five named demo profiles (`Nurul Aina`, `Farah Izzati`, `Tan Mei Ling`, `Arvind Raj` and `Robert Khoo`) in the browser without passwords. If the server trusted a client-supplied role header or relied on hidden UI pages alone, any request or second browser tab could widen access, import bookings as Loan or Legal Admin, or close another person's tasks. Every read and write boundary needs server-side enforcement tied to a signed session.

## Decision

`POST /api/session` issues an HMAC-SHA256 signed `HttpOnly` `mortar_session` cookie (`SameSite=Lax`, 12-hour expiry), and `server/src/app.ts` verifies that cookie and compares it against `X-Mortar-Profile` (returning `409` on mismatch). `scopeSnapshot` and `canAccessBooking` restrict reads and tools to the session profile's owned or assigned bookings, `POST /api/bookings/import` restricts imports to `sales-admin` and `manager` (`403` otherwise), and `PATCH /api/tasks/:id` enforces `canManageTaskStatus` (named owner in matching department, or `manager`).

## Consequences

- Switching profiles in a second browser tab cannot silently widen or cross-contaminate responses in the first tab.
- Hiding Add Bookings or task completion buttons in the UI is backed by identical `403` server checks.
- Loan and Legal Admins keep access only while a booking is assigned to them or holds an open task in their name.
- Replacing demo profile selection with real login requires swapping `POST /api/session` while keeping the downstream permission checks intact.

## Alternatives

| Option                                   | Why not                                                                                            |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Trust `X-Mortar-Profile` header alone    | Client-chosen headers let any caller impersonate Manager or widen API responses without a session. |
| Enforce role checks only in React UI     | Hiding pages or buttons leaves direct `POST` and `PATCH` routes open to unauthorized requests.     |
| Allow any staff member to close any task | Unrestricted task completion erases individual and department accountability for follow-ups.       |

## References

- [`docs/agents/notes.md`](/docs/agents/notes.md): #80 booking imports, #81 task status checks, and named profile access boundaries.
- [`server/src/app.ts`](/server/src/app.ts): `mortar_session` signing, `X-Mortar-Profile` check, import and task authorization.
- [`packages/core/src/profiles.ts`](/packages/core/src/profiles.ts): `DEMO_PROFILES`, `canAccessBooking`, `currentCaseAssignee` and `canManageTaskStatus`.
- [`packages/core/src/task-permissions.test.ts`](/packages/core/src/task-permissions.test.ts): owner and Manager permission coverage.
