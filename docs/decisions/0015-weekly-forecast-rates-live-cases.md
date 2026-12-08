# 0015. Historical forecast rates refresh weekly while current case state stays live

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

In Mortar, Sales, Loan and Legal staff only see their authorized subset of bookings in `scopeSnapshot`. If forecast conversion rates were calculated solely from each profile's scoped bookings, Loan and Legal views would drop signed bookings as cases leave their desk, skewing historical conversion rates. Rebuilding a full-project rate table from scratch on every snapshot request would also add repeated work.

## Decision

The server computes a case-free `ForecastModel` aggregate (`buildForecastModel`) from the full resolved booking history before profile scoping, persists it in `meta` under `forecast_model_v1`, and refreshes it on the next read after seven days of wall-clock time (`FORECAST_MODEL_TTL_MS` in `server/db/forecast-model.ts`). Live bookings and confirmed events remain current on every read, and demo-data resets invalidate the stored aggregate.

## Consequences

- Every persona uses the same project-wide historical conversion rates without exposing unrelated buyers' booking records.
- Forecast updates reflect newly confirmed case stages and new bookings immediately while keeping rate denominators stable across the week.
- An empty resolved history stays `insufficient-history` rather than synthesizing a supported zero rate.

## Alternatives

| Option                                     | Why not                                                                                            |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Compute rates from each profile's scope    | Loan and Legal views drop signed bookings, hiding resolved successes and biasing stage rates down. |
| Rebuild project-wide rate model every read | Re-aggregating full resolved history on every request wastes work when weekly cadence suffices.    |

## References

- #79: weekly forecast rate refresh and live booking state.
- [`docs/agents/notes.md`](/docs/agents/notes.md): weekly forecast rate refresh under Gotchas.
- [`server/db/forecast-model.ts`](/server/db/forecast-model.ts): `FORECAST_MODEL_KEY`, `FORECAST_MODEL_TTL_MS`, `forecastModelExpired` and `isForecastModel`.
- [`packages/core/src/sim/forecast.ts`](/packages/core/src/sim/forecast.ts): `buildForecastModel` and `forecast`.
