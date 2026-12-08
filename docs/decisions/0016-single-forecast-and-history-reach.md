# 0016. Every surface reads one forecast calculation, counts open cases for stalls and live cases for forecasts, and gates cohort reports on history reach

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff read conversion numbers and stall queues across Forecast, Forecast Documents, Today and Ask Mortar AI. If different pages or assistant answers ran separate calculations, or filtered stalled cases on the 30-day forecast horizon (`isLive`), figures would disagree and the oldest stalled cases past 30 days would vanish from stall answers. Similarly, showing cohort completion or historical accuracy on Loan or Legal views that drop signed bookings would misreport real conversion.

## Decision

`forecastInsights` in `packages/core/src/sim/insights.ts` supplies Forecast (`frontend/src/pages/ForecastPage.tsx`), `ForecastDocuments` and Ask Mortar AI (`server/src/assistant/tools.ts`, `packages/core/src/brain/`) from one calculation using confirmed events known by the report date. Forecasts count `isLive` bookings (`bookingAgeDays < HORIZON_DAYS`), while stall reasons and chase answers read `isOpen` (`packages/core/src/brain/helpers.ts`) so bookings older than 30 days stay visible. `ForecastReports` takes `HistoryReach` (`all`, `own`, `assigned`) and hides cohort and accuracy checks on `assigned` desks (`loan-admin`, `legal-admin`).

## Consequences

- Headline figures, the five forecast document reports and Ask Mortar AI answers never drift out of step.
- Cases stalled past 30 days remain at the top of stall answers and worklists instead of disappearing at day 30.
- Loan and Legal views avoid misleading accuracy or cohort percentages caused by scoped history loss.
- Adding a new report or assistant forecast metric means extending `forecastInsights` once for every consumer.

## Alternatives

| Option                                    | Why not                                                                                              |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Separate calculations per page and engine | Independent implementations drift on date cutoffs, scoping and second-bank attribution.              |
| Filter stall reasons on `isLive`          | Restricting stalls to the 30-day forecast horizon hid the longest-stuck cases needing urgent action. |
| Show cohort and accuracy on all personas  | Incomplete profile history on Loan and Legal desks drops signed cases and distorts results.          |

## References

- #54: restored forecast document stack.
- [`docs/agents/notes.md`](/docs/agents/notes.md): single forecast calculation, `open` vs `live`, forecast documents and reach rules.
- [`packages/core/src/sim/insights.ts`](/packages/core/src/sim/insights.ts): `forecastInsights`.
- [`packages/core/src/brain/helpers.ts`](/packages/core/src/brain/helpers.ts): `isLive` and `isOpen`.
- [`frontend/src/pages/ForecastPage.tsx`](/frontend/src/pages/ForecastPage.tsx): `REACH` mapping per persona.
- [`frontend/src/components/forecast/ForecastReports.tsx`](/frontend/src/components/forecast/ForecastReports.tsx): `HistoryReach` gating.
