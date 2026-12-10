# 0034. The Manager Forecast leads with one planning scenario and labels its lift an assumption

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

The sponsor asks for one practical change with a measurable number and its derivation. Mortar already computed the inputs (the recorded 30-day SPA rate, each booking's signing chance, second-bank outcomes) but showed no number tied to a change. A lift in signings from any change has not been measured on real bookings, so a figure that read as a measured gain would overstate the evidence. Money shown beside it could be read as cash or a recovered amount.

## Decision

The Manager's Forecast opens on the recorded 30-day SPA rate, booked value against value expected to sign by day 30, and one scenario: after a first rejection, the Loan Admin reviews each willing buyer for a second bank. The scenario shows observed counts and the eligible bookings from confirmed events, and a sensitivity table whose lift is stated as a planning assumption that a pilot measures. The five reports move behind one control below.

## Consequences

- A manager reads one number, its derivation and one change on first load; the same data feeds Copy Weekly Summary and the webhook (#263) through `weeklySummary()`.
- Every figure comes from `forecastInsights()` and `cohortResult()`; `leakage()`, which counts parallel applications as retries, is not used.
- The page shows no ringgit range and no figure called cash, revenue, lost value or recovered; the difference between booked and expected value includes bookings that sign after day 30, and the page says so.
- Only one scenario is offered; a second needs its own record.
- The desks keep their current Forecast content.

## Alternatives

| Option                              | Why not                                                                |
| ----------------------------------- | ---------------------------------------------------------------------- |
| A recovered-value figure in ringgit | It reads as cash and claims a measured gain the data does not hold.    |
| Several scenarios side by side      | More on screen for a busy reader, and each lift is equally unmeasured. |
| Keep the five reports as the lead   | No number is tied to a change, which is the gap the sponsor named.     |

## References

- #256: the ticket and its acceptance criteria.
- [`docs/architecture/forecast.md`](/docs/architecture/forecast.md): how each figure is computed.
