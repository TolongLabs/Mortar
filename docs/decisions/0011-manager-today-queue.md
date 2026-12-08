# 0011. The Manager works one overdue queue on Today without percentages or Jev scores

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Early Manager views separated manager escalations into a separate `/manager` page with duplicate case lists and model confidence percentages. That split forced the Manager to check two places and cluttered escalation decisions with raw probabilities rather than concrete delays and ownership.

## Decision

The Manager lands on Today (`/chase`) and works one queue titled Decisions For You (`frontend/src/pages/ChasePage.tsx`, `packages/core/src/manager.ts`), listing open cases whose elapsed wait reaches at least 150% of expected duration or a missed SPA appointment (`SPA_MISSED_AFTER_WORK_DAYS = 1`). No percentages or Jev confidence scores appear on Today, while `/team` (with `/manager` redirecting to it) summarizes per-staff stalled booking value and overdue counts.

## Consequences

- Every persona opens Today (`/chase` for Manager and Sales Admin) rather than maintaining parallel escalation dashboards.
- Overdue thresholds share the same confirmed-event clocks and `DEFAULT_ASSUMPTIONS` as the core stall rules.
- Staff and Manager see plain-language blockers, overdue days and Follow-Up Owner accountability instead of raw scores.

## Alternatives

| Option                                    | Why not                                                                                        |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Dedicated `/manager` escalation dashboard | A separate page duplicated Today worklists and forced the Manager to jump between two queues.  |
| Display Jev probability scores on Today   | Raw percentages distract from operational blockers and imply precision that staff must verify. |

## References

- #60: Manager and Ask Mortar AI intake.
- #75: Decisions For You naming and superseded labels (`docs/PRD.md`).
- [`docs/agents/notes.md`](/docs/agents/notes.md): Manager workflows under Gotchas.
- [`packages/core/src/manager.ts`](/packages/core/src/manager.ts): `managerSuggestions` overdue clock rules.
- [`frontend/src/pages/ChasePage.tsx`](/frontend/src/pages/ChasePage.tsx): Manager Decisions For You queue.
- [`frontend/src/App.tsx`](/frontend/src/App.tsx): `/manager` redirect to `/team`.
