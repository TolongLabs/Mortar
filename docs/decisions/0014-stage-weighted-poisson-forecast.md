# 0014. The 30-day forecast weights live bookings by historical SPA conversion with an exact Poisson-binomial range

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Counting booking face value or unweighted unit counts treats a stalled new deposit the same as a loan-approved case, distorting developer cash projections. Historical conversion also varies sharply by stage and age cohort, and small sample buckets make naive normal-approximation intervals unreliable. At the aggregate level, running random Monte Carlo simulation draws on every calculation would add noise or require fixed seeds without improving precision.

## Decision

`forecast` in `packages/core/src/sim/forecast.ts` weights each live booking by the historical 30-day SPA signing rate of resolved bookings in its `(stage, ageBucket)` cell (falling back below `SMALL_SAMPLE = 8` to stage rate, then overall rate), bounds stage rates with 95% Wilson score intervals (`wilsonInterval`), and computes the 10th to 90th percentile aggregate signing range with an exact Poisson-binomial dynamic program (`exactCountRange`).

## Consequences

- Expected signings reflect verified stage evidence rather than booking face value.
- Forecast outputs are deterministic and exact without relying on random draws (`seed` and `draws` options are ignored).
- Small stage cohorts show realistic uncertainty bounds via Wilson intervals rather than collapsing to zero width.
- The Poisson-binomial range assumes fixed stage rates and independent outcomes across live bookings.

## Alternatives

| Option                                    | Why not                                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Count booking face value or raw counts    | Unweighted totals treat stalled bookings as cash collected and inflate short-term revenue forecasts.    |
| Seeded Monte Carlo draws for count range  | Dynamic programming calculates the exact independent-outcome count distribution without simulation lag. |
| Wald intervals for stage conversion rates | Textbook normal intervals fail at small sample sizes where Wilson score bounds stay well-behaved.       |

## References

- [`docs/PRD.md`](/docs/PRD.md): Honest Accounting and 30-day forecast goal under Goals And Non-Goals.
- [`docs/TRD.md`](/docs/TRD.md): Forecast And Backtest Method.
- [`packages/core/src/sim/forecast.ts`](/packages/core/src/sim/forecast.ts): `forecast`, `wilsonInterval`, `exactCountRange` and `backtest`.
