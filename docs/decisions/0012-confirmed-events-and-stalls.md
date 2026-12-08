# 0012. Confirmed events determine case stages, and confirmed crises stall on the same day

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar ingests automated message proposals from Jev, document extractions, and staff hand entries. If unverified proposals advanced funnel stages, forecasts and worklists would count unconfirmed events and lose auditability. Conversely, waiting seven days of silence before flagging a buyer concern, an all-bank rejection or a valuation shortfall would delay rescue on urgent blockers.

## Decision

`summarizeCases` and `deriveCase` in `packages/core/src/sim/cases.ts` derive case stage and document requests exclusively from `confirmed` events (`provisional`, `disputed` and `superseded` events never advance stage). Confirmed `buyer_hesitant`, `valuation_shortfall` and exhausted `loan_rejected` (no bank still deciding) stall immediately on the day they are confirmed (`buyerConcern`, `valuationShortfall`), and a missed SPA appointment stalls the next working day (`SPA_MISSED_AFTER_WORK_DAYS = 1`).

## Consequences

- Every funnel transition and forecast input maps to a human-verified event with `verifiedBy` and `recordedAt`.
- High-urgency financing and buyer blockers surface on Today immediately without waiting out a weekly silence threshold.
- `server/src/app.ts` and `packages/core/src/caseRules.ts` enforce invariants such as refusing `loan_agreement_signed` or `disbursed` before a confirmed `spa_signed` and refusing unscoped document receipts while multiple banks are deciding.

## Alternatives

| Option                                 | Why not                                                                                            |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Advance stage on provisional AI events | Unverified AI classifications would corrupt conversion forecasts and hide staff review errors.     |
| Wait seven silent days for every stall | Confirmed buyer hesitation, valuation gaps and final rejections require immediate same-day action. |

## References

- #75: same-day stalls and document receipt scoping rules.
- [`docs/TRD.md`](/docs/TRD.md): Case Derivation Rules.
- [`docs/agents/notes.md`](/docs/agents/notes.md): same-day stall rules under Gotchas.
- [`packages/core/src/caseRules.ts`](/packages/core/src/caseRules.ts): `caseRuleProblem` and `signedSpaProblem`.
- [`packages/core/src/ball.ts`](/packages/core/src/ball.ts): `ballInCourt` priority order.
