# Simulation

How Mortar generates synthetic property-booking histories and derives case state from confirmed events. `generate` in `packages/core/src/sim.ts` runs a seeded stage-transition Monte Carlo model, and `summarizeCases` in `packages/core/src/sim/cases.ts` computes each booking's stage, waiting party, financing risk and stall reasons from the event log.

Contents:

1.  [Simulation method](#simulation-method)
1.  [Generator architecture](#generator-architecture)
1.  [Case derivation rules](#case-derivation-rules)

## Simulation method

The synthetic simulation generates realistic operational history for a property development project without exposing real consumer information.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/simulation-pipeline-dark.svg" />
    <img src="../assets/diagrams/simulation-pipeline-light.svg" alt="How the demo bookings are generated. One mulberry32 generator seeded with 20260918 produces 140 bookings, BK-0001 to BK-0140, whose stage transitions come from Monte Carlo dwell times. Eight hand-crafted story bookings, BK-9001 to BK-9008, carry written histories in English, Malay and Manglish. Both become dated events in the same events table, none after 2026-09-18." width="100%" />
  </picture>
</p>

## Generator architecture

`generate` (`packages/core/src/sim.ts`) delegates to `generateDataset` (`packages/core/src/sim/generate.ts`) to run a stage-transition Monte Carlo model. When called with the canonical demo options (`seed === DEFAULT_SEED` and `bookings === 140`), `generate` also shifts event and booking dates on a small set of generated cases (`addFarahOverdueExample` and `addSalesTodayOverdueExamples`) so the Today view includes overdue cases for both sales admins.

- **Population scale:** `generateDataset` synthesizes 140 baseline bookings (`BK-0001` through `BK-0140`) distributed over the 120 days preceding `REFERENCE_DATE` (`2026-09-18`) using `bookedAgo = Math.floor(119.9 * Math.pow(roll, 1.35))`. `addDemoData` (`server/db/reset.ts`) merges them with 8 hand-written story bookings (`BK-9001` through `BK-9008` in `packages/core/src/fixtures/stories.ts`), producing 148 cases in the demo dataset.
- **Project context:** Configured for one fictional development project (`Aster Heights` in `packages/core/src/sim/names.ts`) using `DEFAULT_PROJECT_SETTINGS` (`packages/core/src/projectSettings.ts`: blocks A to C, floors 3 to 28, 12 units per floor, `skip-four` numbering such as `A-12-03`). Property prices are drawn from four weighted bands between RM 350,000 and RM 900,000 (350k to 450k at 0.30, 450k to 600k at 0.35, 600k to 750k at 0.20, 750k to 900k at 0.15) and rounded to the nearest RM 500. `uniqueUnits` (`packages/core/src/units.ts`) assigns distinct units across generated bookings while keeping story fixture units reserved.
- **Seeded pseudo-randomness:** Uses `createRng` in `packages/core/src/sim/random.ts`, which implements the `mulberry32` PRNG seeded with `DEFAULT_SEED = 20260918` (`packages/core/src/sim/constants.ts`). `Math.random` is never used, ensuring identical output across server and client executions.
- **Demographic synthesis:** `packages/core/src/sim/names.ts` holds hand-written lists of Malay, Chinese and Indian names (selected at 55%, 30% and 15%), mapped to synthetic identity numbers (`000000-00-XXXX`) and phone numbers (`+60 00-000 XXXX`). Institutions use fictional panel bank (`BANKS`), banker, law firm (`LAW_FIRMS`) and solicitor lists.
- **Bank application chains:** Each booking spawns 1 to 3 sequential loan applications (`LA-nnnn-1` through `LA-nnnn-3`). Approval probability is `clamp(0.05, 0.97, (approvalRate - approvalDsrStep * (DSR percent - dsrCap)) / 100)` (defaults `62`, `1.5`, `40`), so DSR below the cap increases probability and DSR above it decreases probability.
- **Temporal dwell times and loops:** Complete-document credit assessments take 2 to 9 working days (`decisionMinWorkDays` to `decisionMaxWorkDays`), and outright rejections take 1 to 2 working days (`rejectionMinWorkDays` to `rejectionMaxWorkDays`), with a 40% chance (`slowDecisionRate`) of adding 4 to 20 calendar days. About 35% of initial submissions (`missingDocumentRate`) trigger a document deficit loop (`documents_requested` followed by `documents_received` in 2 to 9 days, or 10 to 21 days for the 25% `slowDocumentRate`), and 8% (`valuationShortfallRate`) trigger a `valuation_shortfall`.
- **Temporal cutoff and evidence status:** `generateDataset` emits no events past `REFERENCE_DATE` (`2026-09-18`) or after a terminal event (`cancelled` or `lapsed`). Recording lags `occurredAt` by 0 days (70%), 1 day (20%) or 2 days (10%), clamped to `REFERENCE_DATE`. Non-`booked` events within 7 days of `REFERENCE_DATE` have a 4% chance (`provisionalRate`) of `provisional` status, and With the default 4% provisional and 3% disputed thresholds sharing one draw, disputable events older than seven days have a 3% disputed chance, while recent events can become provisional but not disputed. Resolved bookings sign an SPA within 30 days roughly half the time (tested between 35% and 65% in `packages/core/src/sim.test.ts`).

## Case derivation rules

`deriveCase` and `summarizeCases` (`packages/core/src/sim/cases.ts`) derive operational state directly from the event stream, sorted chronologically by `byOccurred` (`occurredAt`, then storage sequence `seq`, then `recordedAt`, then `id`).

```typescript
export interface CaseSummary {
  bookingId: string
  stage: Stage
  spaSigned: boolean
  unknown: boolean
  bookingAgeDays: number
  daysSinceEvidence: number
  daysSinceLoIssued: number | null
  daysSinceSpaSet: number | null
  applications: {
    id: string
    bank: string
    status: ApplicationStatus
    pendingWorkDays?: number | null
    outstandingDocuments?: DocumentKind[]
    note?: string | null
  }[]
  outstandingDocuments: DocumentKind[]
  buyerWithdrew: boolean
  buyerConcern: boolean
  buyerConcernNote?: string | null
  valuationShortfall: boolean
  risk: FinancingRisk
  stallReasons: string[]
  openTasks: number
}
```

Rules governing summary derivation:

- **Stage derivation:** Determined solely by `confirmed` events whose `occurredAt` and `recordedAt` are on or before `asOf`. Provisional, disputed or superseded events never advance case stage. Funnel progression is monotonic: `booked` -> `loan_applied` -> `lo_issued` (Loan Approved) -> `spa_signed` -> `loan_agreement` -> `disbursed`, with `loan_agreement_signed` and `disbursed` counting only once a confirmed `spa_signed` exists on the log, or ending in terminal exit `cancelled` or `lapsed`.
- **Application state:** `deriveApplication` derives each bank's status from confirmed events: `'submitted'`, `'documents_pending'`, `'approved'`, `'rejected'` or `'withdrawn'`.
- **Outstanding documents:** `documentLedger` tracks open `(applicationId, document)` requests. A receipt for one bank clears that bank's request and matching unscoped requests. An unscoped receipt clears only unscoped requests and restarts no bank's decision clock while two or more banks are deciding at its `occurredAt` (`POST /api/events` in `server/src/app.ts` refuses unscoped receipts with `409` while two or more banks decide); with fewer deciding, an unscoped receipt also clears matching bank requests and restarts their clocks. Once a loan is approved, `outstandingDocs` counts only the approving bank's requests and unscoped requests.
- **Unanswered concern and shortfall:** `buyerConcern` is a confirmed `buyer_hesitant` with no later `buyer_contacted`, `buyer_withdrew` or `spa_appointment_set`, and `buyerConcernNote` is the reason recorded with it. `offersComparison` (`packages/core/src/nearby.ts`) offers Compare Nearby Projects on an open booking with such a concern, unless that reason is `Reconsidering Finances`. `valuationShortfall` is a confirmed `valuation_shortfall` with no later `loan_submitted`, `loan_approved` or `loan_rejected` on the same application (`POST /api/events` refuses a shortfall with `409` on an already decided application).
- **Waiting on (`ballInCourt`):** `ballInCourt` (`packages/core/src/ball.ts`) checks conditions in order and returns the first match: closed or `spaSigned` (nobody); `buyerWithdrew` (developer, `review_release`); `buyerConcern` (buyer, `call_buyer`); `valuationShortfall` (developer, `review_financing`); `outstandingDocuments` when not every bank has declined (buyer, `request_document`); `lo_issued` (solicitor, `escalate_legal` if an appointment is set, else `schedule_spa`); bank `documents_pending` (buyer, `request_document`); bank `submitted` (bank, `chase_banker`); all banks rejected or withdrawn (developer, `review_financing`); otherwise documents to collect (developer, `request_document`). `currentCaseAssignee` (`packages/core/src/profiles.ts`) assigns `call_buyer` to the sales owner and `review_financing` to the loan owner regardless of holder, while `canAccessBooking` also preserves access for the Loan or Legal Admin who holds the case without the concern or shortfall.
- **Unknown status flag:** An open booking (`booked`, unsigned, not exited) is marked `unknown = true` when `daysSinceEvidence >= unknownAfterDays` (10 calendar days).
- **Stall detection:** For open bookings (`facts.open`), `summarizeCases` accumulates short Title Case stall reasons when thresholds in `DEFAULT_ASSUMPTIONS` (`packages/core/src/sim/assumptions.ts`) are met:
  - `"No Update For N Days"` when `daysSinceEvidence >= 7` (`staleEvidenceDays`).
  - `"Buyer Raised A Concern"`, `"Loan Rejected, No Bank Still Deciding"` and `"Valuation Shortfall Confirmed"` on the day confirmed, unless `buyerWithdrew`.
  - `"<Document> Still Outstanding After N Days"` when `sinceDays >= 5` (`documentStallDays`).
  - `"<Bank> Has Not Decided After N Working Days"` while no loan is approved and `pendingWorkDays >= 9` (`undecidedStallWorkDays`).
  - Legal wait when `stage === 'lo_issued'`: `"SPA Appointment Missed N Day(s) Ago"` once working days since the Sent For Signing date reach `SPA_MISSED_AFTER_WORK_DAYS` (1 working day in `packages/core/src/sim/constants.ts`), `"SPA Set N Days Ago, Still Unsigned"` after 14 days (`spaSigningStallDays`) if the Sent For Signing note names no valid date on or after `bookingDate`, or `"SPA Not Scheduled N Days After LO"` after 10 days (`spaSchedulingStallDays`) when nothing is sent for signing.
  - `"Disputed Evidence Awaits Review"` when `disputedCount > 0`.

## Demo papers

`demoPaperEvents` (`packages/core/src/sim/demoPapers.ts`) adds confirmed `documents_received` events to the demo seed in `server/db/reset.ts` only, so Usual Papers shows a real mix: most of the six papers on file, one or two missing on some bookings, and on some a bank still deciding that asks again for a paper already on file (`to_send`). It is deterministic (a hash of the booking id, no draw from the simulation's random stream), gives the same papers on every seed day, adds no event after it, and leaves story bookings and every booking a saved Jev answer covers untouched, so `server/fixtures/jev-cache.json` keeps its input hashes.
