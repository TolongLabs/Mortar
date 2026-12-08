# 0002. Each Mortar deployment serves one property developer instance

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar tracks bookings, loan applications, playbooks and project settings for one developer's active launches. Multi-tenant isolation across unrelated companies would require tenant keys on every table, tenant-scoped caching, per-tenant authentication and cross-tenant administration screens. Keeping the deployment dedicated to one developer lets the schema, snapshot cache and shared project settings stay simple.

## Decision

Each Mortar deployment serves one property developer instance with a single PostgreSQL schema and one shared `ProjectSettings` configuration. Tables in `server/db/schema.sql` carry no tenant identifier, and `server/src/app.ts` scopes records by internal staff profile rather than by organization.

## Consequences

- Every query, snapshot build and forecast model aggregate runs across one shared project dataset without tenant joins.
- Shared project settings live in `meta`, unit layout rules live in `unit_layouts`, and the panel law-firm catalog is a source-code constant.
- Supporting multiple independent developers requires separate deployments or adding a tenant column across `server/db/schema.sql` and `packages/core/src/profiles.ts`.

## Alternatives

| Option                                  | Why not                                                                                         |
| --------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Multi-tenant schema in one database     | Tenant partitioning adds complexity across every query, cache key and route for zero demo gain. |
| Client-side tenant switching in storage | Per-organization data cannot live safely in the browser and would duplicate server state rules. |

## References

- [`docs/PRD.md`](/docs/PRD.md): single-developer deployment scope under Out Of Scope and Assumptions.
- [`server/db/schema.sql`](/server/db/schema.sql): single-instance relational tables without tenant identifiers.
- [`packages/core/src/projectSettings.ts`](/packages/core/src/projectSettings.ts): shared `ProjectSettings` and `DEFAULT_PROJECT_SETTINGS`.
