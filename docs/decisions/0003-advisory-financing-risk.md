# 0003. Financing risk stays advisory and does not gate bookings

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Property sales teams resist strict upstream buyer pre-qualification because blocking bookings at the sales gallery slows launch momentum. At the same time, finance and loan administration teams need early warning when a buyer's debt service ratio exceeds typical bank caps or when tenure or third-home margin limits compress borrowing capacity. Mortar resolves this tension by scoring risk after intake without refusing bookings.

## Decision

Financing risk in `packages/core/src/sim/risk.ts` stays advisory and never blocks booking import or manual entry. `computeFinancingRisk` labels each booking `low`, `medium` or `high` from gross monthly income, commitments, age and existing properties, and surfaces those reasons on the case record and daily queue so staff prioritize early follow-up.

## Consequences

- Sales teams retain full launch velocity while high-risk bookings are flagged immediately for loan screening.
- Units with doomed financing are surfaced early for follow-up or re-release instead of sitting silent.
- Downstream systems cannot assume an imported booking already passed bank pre-qualification.

## Alternatives

| Option                                     | Why not                                                                                  |
| ------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Block high-DSR bookings at intake          | Strict pre-qualification gates throttle launch sales and cause staff to bypass the tool. |
| Hide financing ratios until bank rejection | Waiting for a bank decline wastes weeks on the statutory delivery clock before action.   |

## References

- [`docs/PRD.md`](/docs/PRD.md): advisory financing-risk goal under Goals And Non-Goals.
- [`docs/PRODUCT.md`](/docs/PRODUCT.md): Sales versus Finance tension and 48-hour screening workflow.
- [`packages/core/src/sim/risk.ts`](/packages/core/src/sim/risk.ts): `computeFinancingRisk` and `financingRiskFor`.
- [`packages/core/src/import.ts`](/packages/core/src/import.ts): booking draft validation without risk gating.
