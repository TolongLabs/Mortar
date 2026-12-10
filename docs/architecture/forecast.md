# Forecast and backtest

How Mortar estimates 30-day SPA signings (`forecast` and `backtest` in `packages/core/src/sim/forecast.ts`), measures recorded intake cohorts (`cohortResult` in `packages/core/src/sim/cohort.ts`), and configures simulation parameters (`DEFAULT_ASSUMPTIONS` in `packages/core/src/sim/assumptions.ts`). Booking value is not cash collected or recognized revenue.

Contents:

1.  [Forecast and backtest method](#forecast-and-backtest-method)
    1.  [Statistical forecast](#statistical-forecast)
    1.  [Backtest validation](#backtest-validation)
    1.  [Cohort result](#cohort-result)
    1.  [The Manager's lead](#the-managers-lead)
    1.  [Parameter assumptions](#parameter-assumptions)
1.  [Methodology and technical foundations](#methodology-and-technical-foundations)

## Forecast and backtest method

Mortar's SPA signing forecast (`packages/core/src/sim/forecast.ts`, re-exported from `packages/core/src/sim.ts`) replaces uncalibrated booking counts with stage-weighted historical signing chances.

### Statistical forecast

The forecast measures the probability of a booking executing an SPA within 30 calendar days (`HORIZON_DAYS` in `packages/core/src/sim/constants.ts`) of the initial booking deposit:

- **Population filtering:**
  - _Live bookings:_ Active bookings (`facts.live` in `packages/core/src/sim/cases.ts`) that exist by `asOf`, have not reached an exit stage (`cancelled`, `lapsed`) or `spa_signed`, and have `ageDays < 30` on `asOf`.
  - _Resolved bookings:_ Bookings that exist by `asOf` and are no longer live (`spa_signed`, `cancelled`, `lapsed`, or `ageDays >= 30` before `asOf`).
- **Stratified stage rates:** Historical conversion probability is calculated from resolved bookings that occupied a given stage at a similar booking age (midpoint ages 5, 15 and 25 for age bands 0 to 9 days, 10 to 19 days and 20 to 29 days) and signed within 30 days. If a stage-and-age cell contains fewer than 8 resolved cases (`SMALL_SAMPLE = 8`), `probability` falls back to the aggregate stage rate (if at least 8 resolved cases), and then to the overall resolved rate.
- **Binomial confidence intervals:** Each stage conversion rate in `stageRates` is bounded by a Wilson 95% score interval (`wilsonInterval` with `z = 1.96`). Brown, Cai and DasGupta (2001) recommend Wilson or Jeffreys intervals for samples of 40 or fewer, where the textbook Wald interval is unreliable.
- **Exact aggregate distribution:** Expected signings (`expectedSignings`) equal the sum of individual booking probabilities. `exactCountRange` runs a Poisson-binomial dynamic program to calculate the independent-outcome count distribution exactly; `rangeLow` and `rangeHigh` are its 10th and 90th percentiles. Legacy `seed` and `draws` options on `forecast` remain accepted in the signature but do not change the result. This range assumes fixed rates and independent outcomes, and is not a confidence interval for all sources of forecast error.

### Backtest validation

`backtest(data, cutoff)` (`packages/core/src/sim/forecast.ts`) validates calibration through temporal backtesting:

- **Cutoff point:** `ForecastReports` (`frontend/src/components/forecast/ForecastReports.tsx`) splits historical logs at `asOf` minus 30 days (`2026-08-19` on `REFERENCE_DATE`).
- **Strict data isolation:** `backtest` filters events to `dateOf(e.recordedAt) <= cutoff`, builds the rate model and live booking set using only evidence recorded on or before `cutoff`, and predicts 30-day signing probabilities for bookings live on `cutoff`.
- **Scoring against truth:** Predicted probabilities are matched against confirmed `spa_signed` events within 30 days of `bookingDate` in the full event log.
- **Verification metrics:** Returns overall `brier` score (mean squared probability error) and a four-bucket `calibration` table (`0–25%`, `25–50%`, `50–75%`, `75–100%`) comparing mean predicted probability against observed signing proportions.
- **Use:** Signing Outlook's How This Is Counted (`AccuracyCheck` in `frontend/src/components/forecast/ForecastReports.tsx`) displays expected against observed signings, the calibration bands with booking counts, and bands that were over-confident by at least 0.1 (`OVER_CONFIDENT_BY = 0.1`). It never displays the Brier score, and labels the check `"Simulated history; not measured on real bookings."`. It runs only where the viewer's scope keeps every booking it ever held (`HistoryReach` `'all'` for Manager or `'own'` for Sales Admin); Loan Admin and Legal Admin (`reach === 'assigned'`) lose bookings once they sign or move on, so the accuracy check is hidden there.

### Cohort result

`cohortResult(data, from, to, asOf)` (`packages/core/src/sim/cohort.ts`) reads the 30-day verified SPA rate for an intake: every booking dated from `from` to `to` (on or before `asOf`), split into `signedByDay30`, `signedLater`, `exited` (`cancelled` or `lapsed`) and `unsigned`, alongside `maturing` (unsigned bookings not yet 30 days old). The `rate` is `signedByDay30 / enrolled`, keeping exited bookings in the denominator. It reads confirmed events recorded by `asOf` only, never the forecast. Conversion And Turnaround (`CohortSection` in `frontend/src/components/forecast/ForecastReports.tsx`) opens on the four weeks ending 30 days before `asOf`, with the same reach rules as the accuracy check.

### The Manager's lead

The Manager's Forecast (`ManagerForecast` in `frontend/src/components/forecast/lead/`) opens on three figures and one scenario from `packages/core/src/sim/planning.ts`, before the five reports, which sit behind Detailed Reports ([ADR 0034](/docs/decisions/0034-manager-forecast-one-scenario.md)):

- **30-day SPA rate:** `cohortResult` on `defaultCohortWindow(asOf)`, the four weeks ending 30 days before `asOf`, the same window Conversion And Turnaround opens on. It reads "recorded".
- **Booked against expected:** `bookedAgainstExpected(insights)` sums `priceRm` over the outlook's bookings (`bookedRm`) and `priceRm` times each booking's signing chance (`expectedRm`). A booking with no chance yet counts in `bookedRm` and `noChance`, never in `expectedRm`. The unit range is the forecast's own `rangeLow` to `rangeHigh`; there is no ringgit range. The gap between the two includes bookings that sign after day 30.
- **What To Change:** `secondBankScenario(insights)` reads `forecastInsights().secondBank`: bookings with a later confirmed submission to a different bank after a rejection, and of those how many signed, resolved and are pending; and the eligible list, live bookings rejected with no later submission and no bank still deciding. `sensitivity(eligible)` gives 1, 2 and 4 more SPAs per 20 eligible bookings for 5, 10 and 20 points of lift, and the same rows for the live count. The lift is a planning assumption that a pilot measures. `leakage()` is not used, because it counts parallel applications as retries.
- **Weekly summary:** `weeklySummary(data, insights)` returns the rate with its counts and window, `bookedRm`, `expectedRm` and `newStalls`, the bookings stalled at `asOf` that were not stalled `SUMMARY_DAYS` (7) days earlier. Copy Weekly Summary formats it as text; the webhook (#263) formats the same object.

### Parameter assumptions

Rates and thresholds used across generation, financing risk and stall detection live in `DEFAULT_ASSUMPTIONS` (`packages/core/src/sim/assumptions.ts`) and `HORIZON_DAYS` (`packages/core/src/sim/constants.ts`), matching the baseline table in [Front-End Simulation](/docs/research/company-brain/simulation.md). The core model parameters are listed below:

| Parameter                                                                        | Baseline             | Unit         | Tag          | Source                                                            |
| -------------------------------------------------------------------------------- | -------------------- | ------------ | ------------ | ----------------------------------------------------------------- |
| Bank approval per application (`approvalRate`)                                   | 62                   | %            | `industry`   | REHDA 2H2025 band 55-69%; BNM and ABM 2016-17 about 74% by number |
| Bank decision, complete documents (`decisionMinWorkDays`..`decisionMaxWorkDays`) | 2-9 (rejections 1-2) | working days | `industry`   | ABM, Oct 2017                                                     |
| Submissions missing a document (`missingDocumentRate`)                           | 35                   | %            | `assumption` | Assumptions panel                                                 |
| Debt service ratio ceiling (`dsrCap`)                                            | 40                   | %            | `industry`   | ABM, 2017: instalments at most 40% of gross income                |
| Mortgage interest rate (`interestRateAnnual`)                                    | 4.2                  | % p.a.       | `assumption` | Assumptions panel                                                 |
| Maximum loan tenure (`maxTenureYears`)                                           | 35                   | years        | `official`   | BNM, Jul 2013                                                     |
| Tenure age bound (`tenureAgeCap`)                                                | 70                   | years        | `assumption` | Assumptions panel                                                 |
| Margin cap, third home onward (`marginOfFinancingThirdHome`)                     | 70                   | %            | `official`   | BNM, Nov 2010                                                     |
| Margin cap, first and second home (`marginOfFinancingCap`)                       | 90                   | %            | `industry`   | Press practice; about 90% before the third home                   |
| Conversion horizon (`HORIZON_DAYS`)                                              | 30                   | days         | `assumption` | `packages/core/src/sim/constants.ts`                              |

## Methodology and technical foundations

- **Binomial confidence estimation:** Brown, L. D., Cai, T. T., and DasGupta, A. (2001). _Interval Estimation for a Binomial Proportion_. Statistical Science, 16(2), 101-133.
- **Synthetic mortgage benchmarking:** Columbia University (2026). _MortarBench: Evaluating Mortgage-Origination AI Agents on Synthetic Financial Dossiers_. arXiv:2606.19416.
- **TypeSafe AI:** TypeSafe SDK and Jev Specification (`https://docs.typesafe.ai/`). Fan-out pattern, Choice, Score and Noul primitive definitions.
