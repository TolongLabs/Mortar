# 0020. Rule-based ball-in-court logic supplies the default next step when Jev disagrees

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar displays a recommended next step and Create Task action across Today, Bookings and `CaseQuickView`. Previously, one screen led with Jev's suggested action while another led with rule-based `ballInCourt` logic, causing one booking to spawn duplicate open tasks for different staff members. When Jev is cached, unavailable or disagrees with confirmed case rules, staff still need one consistent default action across every screen.

## Decision

`nextStepFor` in `frontend/src/components/case/nextStep.ts` always uses the rule-based move from `ballInCourt` (`packages/core/src/ball.ts`) as `defaultStep`, overriding `escalate_legal` to `Reschedule Missed SPA Signing` when a missed appointment is active. When Jev's `NextActionSuggestion` names a different `NextAction`, it appears as an explicit `alternativeStep` ("Jev Suggests: <Step> Instead"), and Create Task or Add Task buttons raise only the step the staff member chose.

## Consequences

- Today, Bookings and `CaseQuickView` agree on one default owner and action per booking.
- Staff never accidentally create competing tasks from conflicting rule and AI defaults.
- Jev's differing suggestion remains visible for human judgement without silently overriding confirmed case rules.

## Alternatives

| Option                                     | Why not                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Let Jev silently replace the default step  | Divergent Jev suggestions across views caused duplicate tasks and bypassed confirmed stall rules. |
| Hide Jev's next-action suggestion entirely | Showing the differing suggestion beside the rule default lets staff weigh AI context explicitly.  |

## References

- [`docs/TRD.md`](/docs/TRD.md): Unified Next Step Derivation.
- [`docs/agents/notes.md`](/docs/agents/notes.md): One next step per case under Gotchas.
- [`packages/core/src/ball.ts`](/packages/core/src/ball.ts): `ballInCourt` deterministic holder and move rules.
- [`frontend/src/components/case/nextStep.ts`](/frontend/src/components/case/nextStep.ts): `nextStepFor` default and `alternativeStep` logic.
