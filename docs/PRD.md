# Product Requirements: Mortar

Mortar is an internal operations tool for a Malaysian property developer that tracks property unit bookings from initial deposit through loan approval to signed Sale and Purchase Agreement (SPA). This document defines the functional and non-functional requirements for the prototype, establishing exact acceptance criteria, persona workflows, domain rules, and verification standards. All data in this build is synthetic, grounding the platform's mechanisms in Malaysian property regulations and empirical industry findings.

Contents:

1.  [Goals And Non-Goals](#goals-and-non-goals)
1.  [Personas And Jobs To Be Done](#personas-and-jobs-to-be-done)
1.  [User Stories Per Screen](#user-stories-per-screen)
1.  [Functional Requirements](#functional-requirements)
1.  [Non-Functional Requirements](#non-functional-requirements)
1.  [Demo Script As Acceptance](#demo-script-as-acceptance)
1.  [Metrics](#metrics)
1.  [Assumptions And Constraints](#assumptions-and-constraints)
1.  [Out Of Scope](#out-of-scope)
1.  [Open Questions](#open-questions)
1.  [See Also](#see-also)
1.  [Sources](#sources)

## Goals And Non-Goals

Mortar unifies property unit booking operations across sales administration, loan administration, and legal. The primary goal is closing the visibility gap between booking deposit collection and SPA signing, transforming stalled cases into an actionable daily follow-up queue.

A second goal is introducing structured artificial intelligence assistance without operational risk. MortarAI, Mortar's AI layer, has two engines: TypeSafe Jev for typed message classification, document extraction, and playbook matching, and Google Gemini for grounded answers in Ask MortarAI. All case state transitions stay reserved for verified human confirmation.

Finally, the platform replaces speculative booking-face-value projections with a statistical, stage-weighted 30-day SPA conversion forecast grounded in historical conversion rates, Wilson score intervals for those rates, and an exact independent-outcome count range.

| Category    | In-Scope Prototype Goal                                                         | Out-Of-Scope Non-Goal                                                         |
| ----------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Operations  | Unified ledger tracking bookings across separate sales, loan, and legal tracks  | Enterprise CRM replacement, lead scoring, or marketing campaign management    |
| Bottlenecks | Deterministic stall rules surfacing blocked bookings and suggested next actions | Unsupervised automated chasing or autonomous outreach to external parties     |
| AI Decision | Structured message extraction with explicit human review and dispute workflows  | Unsupervised case mutation, autonomous loan approval, or unit release         |
| Financing   | Advisory financing-risk flags prompting early follow-up without gating sales    | Stricter upstream buyer pre-qualification rules that restrict launch momentum |
| Knowledge   | Searchable staff guidance using MiniSearch and Jev semantic fit scoring         | Generic conversational chatbots or ungrounded generative prose assistants     |
| Forecasting | Stage-weighted 30-day conversion forecast with uncertainty intervals            | Booking-face-value cash projection or accounting ledger reconciliation        |
| Resilience  | Precomputed Jev answers so the demo survives a Jev outage                       | High-availability multi-region cluster deployment or distributed messaging    |
| Data        | Fully synthetic data describing no real person, so no personal data is held     | Direct access to real buyer documents, live CRM databases, or banking APIs    |

**Core Objective:** give operational staff a single source of truth for booking progress, so signings land inside the 30-day horizon rather than languishing for weeks off the market.

**Human In The Loop:** ensure every AI suggestion remains a proposal until confirmed by an authorized staff member, preserving accountability across all departments.

**Honest Accounting:** enforce the fundamental domain rule that a booking is never counted as cash at face value, protecting financial planning from unrealized revenue.

## Personas And Jobs To Be Done

Mortar serves four distinct internal operational personas within a Malaysian property development firm. Each persona operates from a dedicated home screen tailored to daily responsibilities, with case access scoped to the signed-in staff profile.

| Persona     | Persona Staff | Home Route  | Primary Focus                                                                   |
| ----------- | ------------- | ----------- | ------------------------------------------------------------------------------- |
| Sales Admin | Nurul Aina    | `/chase`    | Daily stalled booking follow-ups, buyer communication, and task execution       |
| Loan Admin  | Tan Mei Ling  | `/bookings` | Multi-bank application tracking, document completeness, and banker coordination |
| Legal Admin | Arvind Raj    | `/legal`    | SPA execution: what sits between an approved loan and a signed agreement        |
| Manager     | Robert Khoo   | `/chase`    | Cross-department escalation, desk health, and follow-ups awaiting a decision    |

### Sales Admin

**Profile:** Nurul Aina manages booking intake, coordinates with purchasers and sales agents, tracks outstanding deposits, and ensures documentation progresses toward SPA execution.

**Job To Be Done 1 (Stall Resolution):** When a booking stalls or sits idle, I want to see the exact blocker, responsible party, and suggested next action on Today, so that I can unblock the buyer before the booking lapses or the unit sits off the market.

**Job To Be Done 2 (Message Intake):** When a buyer or sales agent sends an update via WhatsApp or email in English, Malay, or Manglish, I want Mortar to extract the structured event and allow me to confirm it with one click, so that the case timeline reflects reality without tedious manual data entry.

### Loan Admin

**Profile:** Tan Mei Ling liaises with panel banks, monitors credit assessment progress, collects supporting income documentation, and manages loan documentation through Letter of Offer issuance.

**Job To Be Done 1 (Application Tracking):** When multiple loan applications are submitted across panel banks, I want to track each bank's progress and outstanding documents independently, so that one rejection does not kill the deal and slow bankers are flagged after nine working days.

**Job To Be Done 2 (Guidance Retrieval):** When income eligibility or valuation shortfalls occur, I want a Financing Review on my Today the same day and procedural playbooks whose action and limits a named reviewer has validated, so that I can guide the buyer through second-bank submissions or top-up arrangements without following an unchecked rule.

### Legal Admin

**Profile:** Arvind Raj runs the SPA execution stretch. Once a loan is approved he is accountable for getting the agreement scheduled, executed and stamped, and he works across a panel of external law firms he does not manage directly.

**Job To Be Done 1 (Seeing What Has Stopped):** When a loan has been approved but no SPA has been signed, I want the elapsed time on that case and the firm holding it, so that a case cannot sit quietly past the point where the booking was worth holding.

**Job To Be Done 2 (Closing Out Sent For Signing Cases):** When a booking has been Sent For Signing (`spa_appointment_set`) and no signed eSPA has followed it, I want that gap surfaced as its own condition, so that keying into HIMS is not mistaken for a completed signing.

### Manager

**Profile:** Robert Khoo oversees conversion health across Sales, Loan Administration and Legal. He does not work a queue of his own; he owns the cross-department stalls, and he can open every desk and every booking.

**Job To Be Done 1 (Decisions Waiting On Me):** When a case has gone past its expected wait and nobody has followed it up, I want it on my own Today with the blocker, the desk it is waiting on, and how far overdue it is, so that I can open the case or request a follow-up with one click instead of assembling that list myself.

**Job To Be Done 2 (Reading The Desks):** When I want to know which desk is holding the pipeline, I want one table with a row per staff profile carrying what each person follows up, what has stalled, what is overdue, the longest wait and the stalled booking value (full booking prices, never a loss; the named person owns the chase, not necessarily the delay), so that I can see where to push and open the bookings behind any row.

## User Stories Per Screen

### Today (`/chase`)

- **US-1 (View Stalled Bookings):** As a staff member on Today, I want one figures strip (stalled / Need A Move From You, Stalled Booking Value, and my due tasks), overdue eSPA signings then evidence-awaiting bookings listed first, and rows stating each blocker in words.
- **US-2 (Actionable Next Step And Create Task):** As a staff member, I want each row to display one rule-based next step and owner as the default, with Mortar AI's suggestion shown as an alternative when it differs, and a Create Task button that creates the selected step.
- **US-3 (Quick View And Complete Lists):** As a staff member, I want every recommended action listed, and click a row's unit code to open the `CaseQuickView` case panel without leaving the screen.
- **US-4 (Desk Views):** As a Sales Admin, I want to see every desk's bookings and tasks by default; as a Loan Admin or Legal Admin, I want to start on my own desk and my own tasks ("Mine").

### Bookings (`/bookings`)

- **US-5 (Bookings Pipeline And Strip Filter):** As a Loan Admin, I want two stat tiles (Stalled, No Update 10+ Days), the "Who Holds Each Booking" filter strip (Buyer, Bank, Solicitor, Signed, Us) opening preset to Bank, and a single filter row (Active/Closed, Stage, Risk, No Update 10+ Days, Stalled).
- **US-6 (Case Panel Quick View):** As a staff member, I want clicking any row in Bookings to open `CaseQuickView` showing who the case waits on, the next step with Add Task, Record An Update, and a link to Open Full Case.

### Case Page (`/bookings/:id`)

- **US-7 (Decision First):** As a staff member, I want the case page to open on who holds the case, why it is waiting, the next step and its owner, so the first five seconds answer what to do. The header names the booking only; the wait is said once, in the summary.
- **US-7a (Illustrated Booking Journey):** As a staff member, I want the five milestones (Booked, Documents, Loan Submitted, Loan Approved, SPA Signed) drawn as a road with You Are Here at the milestone the case is waiting on, a detour when a bank rejected the loan, and each milestone's facts on hover, focus or tap. Only confirmed evidence checks a milestone; a missing record says so instead of inventing a date.
- **US-8 (Multi-Bank Application Tracker):** As a Loan Admin, I want to inspect one to three bank applications per booking with independent status indicators.
- **US-9 (Four Views And The Whole History):** As an administrator, I want the record in four views (Overview, Messages, History, Tasks), with the open view in the link, and History showing every entry, with Occurred On and Recorded On dates and who reported and verified it, with no extra click, narrowed to the Loan, Legal or Sales track when asked.
- **US-10 (Review Proposed Updates Without Percentages):** As a staff member, I want incoming message readings presented in one line in words ("Mortar AI Suggests: Documents Received · Payslip · Mortar AI Is Sure") with Confirm, Dispute, and Dismiss buttons, with no probabilities or percentages. A loan reading names the bank it will update ("Updates Apex Bank", or "Updates No Bank") beside Confirm, with "Wrong Reading Or Bank? Dismiss It, Then Record An Update." under it. A loan reading goes only to the bank the message is about. When that bank is unclear or no longer deciding, nothing is proposed: the message says why and offers Record An Update.
- **US-11 (Action Buttons And Message Intake):** As a staff member, I want Record An Update, Paste A Message and What To Do to open in the floating case panel from explicit buttons, with Mortar AI freshness displayed only when it matters.
- **US-12 (Playbook Knowledge Retrieval):** As a staff member, I want playbooks to show the top fit ("Applies" or "May Apply") and the rest behind "Show N More". A playbook shows its action and limits, with "Reviewed By <name> · <date>", only when it is approved with a named reviewer; any other reads "Illustrative, Not Yet Reviewed" and keeps its situation only. The seeded demo playbooks are drafts.
- **US-13 (Risk In Plain Words):** As a user on any desk, I want to see the risk chip in plain words ("Monthly Repayments Compared With Income: 48%") for any case within my profile's access scope.
- **US-28 (Papers In Any Order):** As a Loan Admin, I want a paper kept when it arrives before the step it depends on, and shown on the booking for Confirm or Dismiss once that step is recorded, so no paper is lost within its limit (90 days after upload, or 72 hours after its booking is cancelled or lapses, whichever is first), the buyer is never asked twice, and a loan approval, an SPA signing or a file that may hold another person's papers never changes a booking without a person.

### Forecast (`/forecast`)

- **US-14 (Signing Outlook):** As a user on any desk, I want estimated signings by each booking's day-30 deadline, an estimated range, the eligible cases and their deadlines, and separate recorded Sent For Signing counts. How This Is Counted carries the accuracy check: the same method run 30 days before the report date, what it expected against what happened, and each chance band with its booking count, labelled simulated history. It runs on the Manager's whole view and on a Sales Admin's own bookings ("on your bookings"); a Loan or Legal view, which drops a booking as it signs, says it is not shown there.
- **US-15 (Conversion And Turnaround):** As a user on any desk, I want a Cohort Result for an intake's booking dates ("N of M signed by booking day 30 (X%)", with signed-later, exited and still-unsigned counts, exits kept in the denominator and the estimate kept out), then observed stage-to-signing rates and completed signing durations with sample sizes, evidence dates and access scope. Cohort Result follows the accuracy check's reach: "of your bookings" for a Sales Admin, and not shown on a Loan or Legal view.
- **US-16 (Approved, Awaiting SPA):** As a user on any desk, I want approved but unsigned bookings ordered by approval wait, with their Sent For Signing evidence, responsible staff and booked value, without implying verified legal readiness.
- **US-17 (Where Bookings Are Waiting):** As a user on any desk, I want to see who holds the next move and how long bookings have waited, including open bookings older than the forecast's 30-day window.
- **US-18 (Lost Bookings):** As a user on any desk, I want recorded exits, observed second-bank outcomes and actionable financing reviews, without hypothetical recovery amounts or alternate generated booking datasets.

### Legal (`/legal`)

- **US-24 (Two-Section SPA Execution Queue):** As a Legal Admin, I want two clear sections: "Not Sent For Signing" and "Sent For Signing, Not Signed", ordered by days since loan approval.
- **US-25 (Sent For Signing And Signing Records):** As a Legal Admin, I want the action island to offer Record Sent For Signing and Record Signing for the selected rows rather than inline on each row, opening Record An Update preset in a dialog, with overdue Sent For Signing cases marked in red.
- **US-26 (Panel Load):** As a Legal Admin, I want the count, median wait and value sitting with each panel firm, stated as panel load rather than firm performance.

### Settings And Administration (`/settings`)

- **US-19 (Demo Data First):** As an operator, I want Settings to display Demo Data first and fold unit layouts, showing the active seed, reference date, record counts, and system status.
- **US-20 (Manage Demo Data):** As a demonstrator, I want to add the canonical demo dataset to an empty guest account and remove seed-owned rows through a confirmation dialog while retaining visitor-created records.
- **US-21 (Health Monitoring):** As an operator, I want to inspect database and service connectivity status reported from `/api/health`.

### Add Bookings (`/import`) And Site Shell

- **US-22 (Two-Tab Intake):** As a Sales Admin, I want two tabs: Upload A Sheet (the tab the page opens on, a drag-and-drop zone for XLSX/CSV) and Demo Entry (submitting to the main project with generated demo IC and income, and saying so).
- **US-23 (Persona Pages And Route Guard):** As a user, I want the sidebar and route guard driven by `PERSONA_PAGES`, so each persona sees only its allowed pages, while `/bookings/:id`, `/app`, `/faq`, and public pages remain unguarded.
- **US-27 (Ask MortarAI Assistant):** As a staff member on any desk, I want to open Ask MortarAI from the sparkle button in the top bar to ask questions grounded in the live snapshot via read-only tools.

## Functional Requirements

### FR-1: Canonical Simulation Dataset Generation

The system must generate a deterministic, synthetic property booking dataset using a seeded pseudo-random number generator (`sfc32` or `mulberry32`).

- **AC-1.1:** The generator must accept `DEFAULT_SEED` (`20260918`), `REFERENCE_DATE` (`2026-09-18`), and a booking count of 140.
- **AC-1.2:** The output must contain exactly 140 generated bookings (`BK-0001` to `BK-0140`) plus eight pre-written story fixture bookings (`BK-9001` to `BK-9008`), yielding 148 total bookings.
- **AC-1.3:** Booking dates must be distributed across the 120 calendar days preceding the reference date. No event shall have a timestamp after the reference date.
- **AC-1.4:** Unit prices must range between RM 350,000 and RM 900,000 within a single fictional development project.
- **AC-1.5:** Stage transitions must be generated via Monte Carlo simulation across separate sales, loan, and legal tracks. Exactly one `booked` event must exist per booking.
- **AC-1.6:** Each booking must feature one to three bank applications. Per-bank approval probability must default to 0.62 (calibrated between the REHDA 2H2025 survey band of 55% to 69% and the historical 74% approval rate).
- **AC-1.7:** Complete document bank assessments must take 2 to 9 working days; rejections must take 1 to 2 working days (Association of Banks in Malaysia, Oct 2017).
- **AC-1.8:** Approximately 35% of submissions must initiate with a document missing, triggering a `documents_requested` and `documents_received` loop.
- **AC-1.9:** The generator must calibrate so approximately 50% of resolved bookings convert to signed eSPAs within 30 days of booking.
- **AC-1.10:** All names must be synthetic Malay, Chinese, and Indian names. All ICs (`000000-00-0001` format) and phone numbers (`+60 00-000 0001` format) must be obviously fake.
- **AC-1.11:** The system must export `PERSONA_STAFF` defining Sales Admin Nurul Aina (`sales_admin`), Loan Admin Tan Mei Ling (`loan_admin`), Legal Admin Arvind Raj (`legal`), and Manager Robert Khoo (`manager`).

### FR-2: Case Summarization And Stall Detection

The system must derive operational case summaries from the confirmed event log without storing transient state in database tables.

- **AC-2.1:** A booking's current pipeline stage must derive strictly from confirmed events. Provisional, disputed, or superseded events must never advance case stage.
- **AC-2.2:** Funnel stages must include `booked`, `loan_applied`, `lo_issued` (labeled "Loan Approved"), `spa_signed`, `loan_agreement`, `disbursed`, and exit states `cancelled` and `lapsed`.
- **AC-2.3:** Loan and legal progress must be maintained as independent tracks that can overlap in time.
- **AC-2.4:** Outstanding documents must be computed as document kinds requested and not yet received (`payslip`, `epf_statement`, `bank_statement`, `ic_copy`, `employment_letter`, `tax_form`). A receipt clears only the requests of the bank it names; while two or more banks are deciding, a receipt not for one bank clears only requests that are not for one bank, and restarts no bank's decision clock. With fewer deciding it is unambiguous, so it also clears the matching requests banks made and restarts those banks' clocks. While more than one bank is deciding, Record An Update and `POST /api/events` require a receipt to name its bank. Once no bank is deciding, Record An Update and Mortar AI's proposal put a document update on the bank that approved, so its request can clear.
- **AC-2.5:** A live booking with no confirmed event for 10 or more calendar days must be assigned `unknown: true`. The UI must display this booking as No Update 10+ Days, never as progressing or failed.
- **AC-2.6:** A booking must be flagged as stalled with specific Title Case reasons when any of the following conditions hold:
  1. No confirmed evidence for 7 or more calendar days.
  2. A required document outstanding for 5 or more calendar days.
  3. A bank application undecided after 9 working days.
  4. An unresolved disputed event.
  5. A loan approved 10 or more calendar days ago with no `spa_appointment_set` (Sent For Signing) event on the log.
  6. A confirmed `spa_appointment_set` event (Sent For Signing) whose deadline has passed with no signing, unless the buyer withdrew. A routine note does not reset it. An event whose note names no date, or a date before the booking, falls back to 14 calendar days after it was recorded.
  7. The same day it is confirmed, with the buyer not withdrawn: an unanswered buyer concern (`buyer_hesitant` with no later `buyer_contacted`, withdrawal or `spa_appointment_set`: "Buyer Raised A Concern"); a rejection that leaves no bank deciding or approved ("Loan Rejected, No Bank Still Deciding"); or a valuation shortfall not yet settled by a new submission, any approval or that bank's own rejection ("Valuation Shortfall Confirmed"). A shortfall is refused on an application its bank has already decided.
- **AC-2.7:** Stall detection must apply to every booking that is unsigned and not exited, with no upper bound on booking age. The 30-day horizon governs what the forecast counts, not what the desks are shown; gating stall reasons on it hides the longest-running failures, which are the ones worth chasing. Any derived answer that reads stall reasons must apply the same rule.

### FR-3: Deterministic Financing Risk Calculation

The system must calculate an advisory financing-risk level and debt service ratio for each booking using deterministic financial rules.

- **AC-3.1:** Margin of financing must cap at 90% for buyers with 0 or 1 prior properties (industry norm), and 70% for buyers with 2 or more prior properties (Bank Negara Malaysia, Nov 2010). Loan amount = `priceRm * cap`.
- **AC-3.2:** Monthly instalment must be calculated using the standard annuity formula at 4.2% annual interest (assumption) over tenure equal to `min(35, 70 - buyer.age)` years. The 35-year ceiling follows Bank Negara Malaysia (Jul 2013); the age-70 bound is an assumption.
- **AC-3.3:** Debt service ratio (DSR) must equal `(buyer.monthlyCommitmentsRm + instalmentRm) / buyer.grossMonthlyIncomeRm`.
- **AC-3.4:** The maximum allowable DSR cap must be 40% of gross income (ABM 2017).
- **AC-3.5:** Risk level must evaluate to `high` if DSR exceeds 40%; `medium` if DSR is within 5 percentage points of the cap (35% to 40%) or while an income document is outstanding; `low` otherwise.
- **AC-3.6:** The system must return an array of explanatory strings detailing margin cap, tenure, instalment, and DSR breach reasons.

### FR-4: Evidence Log And Multi-Party Event Verification

The system must record all case events in a timestamped, auditable log and provide a human verification workflow.

- **AC-4.1:** Every event must record `id`, `bookingId`, `applicationId`, `track`, `kind`, `occurredAt`, `recordedAt`, `reportedBy`, `verifiedBy`, `status` (`confirmed`, `provisional`, `disputed`, `superseded`), `source` (`generator`, `story`, `staff`, `jev`), `messageId`, `document`, and `note`.
- **AC-4.2:** Direct staff event submissions (`POST /api/events`) must be saved with `status: 'confirmed'`, `verifiedBy` set to the reporting user, and `source: 'staff'`.
- **AC-4.3:** Review of provisional events (`POST /api/events/:id/review`) must accept decisions `confirm`, `dispute`, or `dismiss`:
  - `confirm`: sets `status: 'confirmed'` and `verifiedBy` to the reviewer.
  - `dispute`: sets `status: 'disputed'`.
  - `dismiss`: sets `status: 'superseded'`.
- **AC-4.4:** Reviewer names must be populated from `PERSONA_STAFF` based on the active persona.

### FR-5: Today Desk And Task Management

The system must present stalled live bookings in an actionable queue on Today (`/chase`) and support task assignment and completion.

- **AC-5.1:** The Today screen (`/chase`) must title Today with one lead phrase and one figures strip: stalled bookings (or "Need A Move From You"), Stalled Booking Value (full booking prices, not a loss estimate), and Your Tasks' "N Tasks Due Or Overdue" shortcut. Named views follow: Actions, Your Tasks and Recent Bookings.
- **AC-5.2:** Bookings with an overdue Sent For Signing step must come first, then bookings with evidence awaiting review, followed by bookings longest without evidence. Every recommended action is listed; nothing folds behind a Show More.
- **AC-5.3:** Each worklist row must state the first specific blocker, one next step and its owner desk, the Overdue pill when past due (else `Task Open`), and an outline Create Task button, with every fact under Details. Clicking a row's unit code must open the `CaseQuickView` case panel.
- **AC-5.4:** Sales Admin sees every desk's bookings by default. Every persona's Your Tasks starts on their own tasks ("Mine"), with the ability to switch to Everyone. Loan Admin and Legal Admin start on their own desk.
- **AC-5.5:** Next steps must derive from `nextStep.ts`, making the rule-based move from `ballInCourt` the default everywhere. When Jev's cached suggestion differs, the card displays "Jev Suggests: <Step> Instead" with an alternate action button.
- **AC-5.6:** Creating a task via `POST /api/tasks` must raise the step chosen by the user (`bookingId`, `action`, `title`, `ownerRole`, `ownerName`, `dueOn`, `origin`), preventing conflicting duplicate tasks for multiple people on one booking. Marking a task complete via `PATCH /api/tasks/:id` must update status to `done` and record `completedAt`.
- **AC-5.7:** Complete opens a close-out in place, in Your Tasks and the case's Tasks view: one line on what happened (`result`, required), then either Recorded An Update or a next date (`followUpOn`, today or later). A next date closes the task and raises the same task again on the same desk for that day, so the booking stays on Today; it defaults to two working days on. A task closes out once: a second close-out is refused. A Manager's follow-up never reads Answered from a closed task: it stands, "Closed, No Update Yet" with its result, until a confirmed update recorded after the Manager sent it, before or after the close-out.

### FR-6: TypeSafe Jev Structured Message Extraction

The system must evaluate case communications using TypeSafe Jev structured primitives without free-form text generation.

- **AC-6.1:** Ingesting a message (`POST /api/messages`) or re-extracting (`POST /api/messages/:id/extract`) must execute a single fan-out request to TypeSafe Jev (`jev-latest`).
- **AC-6.2:** The request must evaluate:
  - `event`: Choice over `ExtractedEvent` (10 options).
  - `document`: Choice over `DocumentKind` plus `none`.
  - `owner`: Choice over `OwnerRole` plus `none`.
  - `withdrawalRisk`: Noul (probability 0.0 to 1.0).
  - `needsAction`: Noul (probability 0.0 to 1.0).
- **AC-6.3:** Every response must include `JevMeta` (`source: 'live' | 'cache' | 'unavailable'`, `stale: boolean`, `latencyMs: number | null`).
- **AC-6.4:** If confidence is below 0.6 (`JEV_REVIEW_THRESHOLD`), the UI must prominently display a "Needs Review" badge.
- **AC-6.5:** `proposalFromExtraction` must map the extraction to a provisional case event with `source: 'jev'`, `reportedBy: 'Jev'`, `occurredAt` matching message time, and note detailing extraction probability (e.g. "94% Probability"). For `no_update`, it must return `null`.

### FR-7: Next Action, Playbook Fit, And Buyer Signals Scoring

The system must provide structured scoring for operational guidance, playbook retrieval, and buyer sentiment.

- **AC-7.1:** `POST /api/bookings/:id/next-action` must evaluate case summary, recent messages, and open tasks, returning Choice over `NextAction`, Choice over `OwnerRole`, and Score over `urgency` (0 = within a week, 1 = this week, 2 = today).
- **AC-7.2:** Playbook search (`GET /api/bookings/:id/playbooks`) must index playbooks using MiniSearch across title, situation, action, and tags (with Malay/Manglish synonyms boosted), then score Jev `fit` (0 = does not apply, 1 = partly applies, 2 = directly applies).
- **AC-7.3:** Buyer signals (`GET /api/bookings/:id/signals`) must score buyer messages for `responsiveness` (0 = unresponsive, 1 = slow, 2 = prompt) and `hesitation` (0 = committed, 1 = some doubts, 2 = strong doubts).
- **AC-7.4:** All GET routes must be cache-first, serving cached answers instantly without blocking page render.

### FR-8: Statistical Conversion Forecasting

The system must forecast expected 30-day SPA signings using historical stage transition frequencies.

- **AC-8.1:** Live bookings must be defined as bookings made fewer than 30 calendar days before `asOf` that are not signed, cancelled, or lapsed. Resolved bookings must be those signed, cancelled, lapsed, or 30+ days old.
- **AC-8.2:** A live booking's signing probability must equal the proportion of resolved bookings that reached its stage and signed within 30 days of booking, grouped by stage and age bucket (0 to 9, 10 to 19, 20 to 29 days).
- **AC-8.3:** If a stage-age group contains fewer than 8 resolved cases, the system must fall back to the stage rate; if that contains fewer than 8 cases, it must fall back to the overall dataset conversion rate.
- **AC-8.4:** The system must calculate Wilson 95% binomial confidence intervals for all stage conversion rates.
- **AC-8.5:** Expected signings must equal the sum of individual live booking probabilities.
- **AC-8.6:** The forecast range must represent the exact 10th to 90th percentiles of independent booking outcomes under the historical signing chances. It must be unaffected by random seeds or draw counts and must not be described as a guarantee or a confidence interval for all forecast uncertainty.
- **AC-8.7:** The report rail keeps the Signing Outlook headline visible while users choose a report by keyboard or touch and read it in the reading pane. Choosing a report does not change the forecast calculation.

### FR-9: Historical Forecast Backtesting

The system must evaluate model reliability through historical cut backtesting.

- **AC-9.1:** The backtest must cut the event log at `REFERENCE_DATE - 30 days` (`2026-08-19`), using strictly events recorded on or before that date.
- **AC-9.2:** The system must forecast outcomes for bookings live at the cutoff date, then observe actual outcomes from the complete event log.
- **AC-9.3:** The backtest must output overall predicted count, observed count, Brier score, and a four-bucket calibration table comparing predicted versus observed conversion rates.
- **AC-9.4:** Backtesting is not a business document of its own on `/forecast`. Signing Outlook's How This Is Counted shows it as the accuracy check, in words and without the Brier score: what the method expected at the cut against what happened, each chance band with its booking count, and the bands where it promised at least 10 points more than happened. It is labelled simulated history, never evidence of real-world company accuracy.

### FR-10: Booking-Backed Forecast Documents

The Forecast page must turn the existing authorized records into five useful reports rather than expose generator settings or alternate datasets.

- **AC-10.1:** The reports are Signing Outlook; Approved, Awaiting SPA; Where Bookings Are Waiting; Conversion And Turnaround; and Lost Bookings. The rail, each report and both assistant paths must use the same calculations.
- **AC-10.2:** Each report must show its date and scope, distinguish estimates from recorded facts, preserve unavailable values, and link contributing cases only within the active profile's access.
- **AC-10.3:** Operational queues must retain older open bookings. Sent For Signing counts require confirmed `spa_appointment_set` evidence; second-bank outcomes require a later confirmed submission to a distinct bank. Application rows alone do not prove a retry, and current queue age does not measure completed turnaround.
- **AC-10.4:** Monetary totals must describe booking value, not collected cash, recognized revenue or guaranteed recovery. The page must not regenerate bookings or display placeholder simulation parameters.

### FR-11: Database Persistence And Demo Data Management

The system must persist state in PostgreSQL and manage demo data atomically.

- **AC-11.1:** The schema must define tables for `meta`, `bookings`, `loan_applications`, `messages`, `events`, `playbooks`, `tasks`, and `jev_answers`.
- **AC-11.2:** A fresh guest database starts empty after schema creation.
- **AC-11.3:** `POST /api/admin/demo/add` inserts canonical generated bookings, story fixtures, playbooks, precomputed Jev cache entries and simulation metadata in one transaction. Repeated calls do not duplicate seed rows.
- **AC-11.4:** `POST /api/admin/demo/delete` removes the whole seed dataset in one transaction: every demo booking with the rows attached to it, the demo playbooks, the demo Jev answers and the demo `meta` keys. Bookings a visitor created, and anything attached to one, are untouched. A later add succeeds and restores every demo booking.

### FR-12: High-Availability Offline Jev Fallback

The system must maintain full operational functionality even when the external AI service is unavailable.

- **AC-12.1:** The service must implement a 3-tier resolution strategy:
  1. Live Jev call (3,000ms timeout). On success, write cache and return `source: 'live'`.
  2. Cache fallback: on error or timeout, query `jev_answers` by exact input SHA-256 hash. If absent, retrieve latest subject record with `stale: true` and return `source: 'cache'`.
  3. Unavailable fallback: return neutral answers with `source: 'unavailable'`.
- **AC-12.2:** Cache-first GET routes must inspect the cache first and never wait on live API responses during initial page render.
- **AC-12.3:** The server must load precomputed entries from `server/fixtures/jev-cache.json` when demo data is added.
- **AC-12.4:** The application must function completely without an API key configured.
- **AC-12.5:** `GET /api/snapshot` must mark `next_action` and `signals` answers stale by a second, separate check: it always returns the latest saved answer for the subject with `source: 'cache'`, then sets `stale: true` if recomputing today's input hash for the subject's current case state no longer matches the hash the answer was saved under. `extract` answers, keyed to an immutable message, must never be marked stale.

### FR-13: Add Bookings Intake And Validation

The system must support intake of operational spreadsheets and manual entries.

**Status:** Built. The shipped `/import` flow goes beyond AC-13.1 to AC-13.3 in two respects: an import can be undone from its confirmation screen, provided none of its bookings has since taken an update, message, or task; and a date column written month first is detected and parsed as month first across the whole column, with the row review stating the switch.

- **AC-13.1:** The Add Bookings screen (`/import`) must offer two tabs and open on the first: Upload A Sheet, then Demo Entry. Upload A Sheet provides a drag-and-drop zone accepting XLSX and CSV booking spreadsheets.
- **AC-13.2:** Demo Entry must direct typed-in bookings to the main project matching Add Booking, explicitly noting that demo IC and gross income are generated. No tab implies real buyer details are entered by hand.
- **AC-13.3:** The parser must extract unit codes, buyer names, ICs, phone numbers, prices, and booking dates, reporting total rows parsed. Parsing must occur entirely in the client without transmitting unverified files to third-party endpoints.
- **AC-13.4:** Undo Import must lock its own import's bookings before checking whether any has moved on, so a staff update that lands mid-undo cannot be deleted after its own request already succeeded. A booking number an import has ever used must never be reused, even after undo. The undo must record a `removed` snapshot (id, unit, project, buyer name, price, never IC or phone) on the import's own row, per the TRD's Data Retention section.

### FR-14: Persona Navigation And Page Routing

The system must enforce persona routing and adhere to visual design standards.

- **AC-14.1:** The active profile must persist in `localStorage` under key `mortar.profile`, with its persona still written under `mortar.persona`. Navigating to `/app` or switching profile in the top bar's profile menu must navigate to the persona's designated home (`/chase` for Sales Admin and Manager, `/bookings` for Loan Admin, `/legal` for Legal Admin). A retired identifier `finance` must resolve to `legal-admin`.
- **AC-14.2:** Page access must be defined centrally by `PERSONA_PAGES` in `frontend/src/lib/persona.tsx` and guarded by `PersonaRoute.tsx`. Each persona sees only its permitted pages in navigation:
  - Sales Admin: Today (`/chase`, home), Sales Chart (`/sales-chart`), Bookings (`/bookings`), Add Bookings (`/import`), Forecast (`/forecast`), Settings (`/settings`).
  - Loan Admin: Bookings (`/bookings`, home), Today (`/chase`), Sales Chart (`/sales-chart`), Forecast (`/forecast`), Settings (`/settings`).
  - Legal Admin: Legal (`/legal`, home), Today (`/chase`), Sales Chart (`/sales-chart`), Bookings (`/bookings`), Forecast (`/forecast`), Settings (`/settings`).
  - Manager: Today (`/chase`, home), Team (`/team`), Sales Chart (`/sales-chart`), Bookings (`/bookings`), Legal (`/legal`), Add Bookings (`/import`), Forecast (`/forecast`), Settings (`/settings`). `/manager` redirects to `/team`.
- **AC-14.3:** Navigating to an unpermitted route redirects to the persona's home route with a brief notice. Case detail (`/bookings/:id`), `/app`, `/faq`, and public routes (`/`, `/sign-in`) are never guarded.
- **AC-14.4:** Persona sets workflow defaults (such as landing route and queue filters), while the signed-in profile determines data access. Sales Admin profiles see only their own bookings. Loan Admin and Legal Admin see only cases currently assigned to them or with an open task assigned to their internal identity. Previous responsibility alone does not retain access after handoff. Manager can open every desk and booking.
- **AC-14.5:** `/settings` must display Demo Data first and fold unit layouts, stating plainly that data is simulated, with seed and reference date. `/forecast` distinguishes estimated signings from recorded outcomes, labels its eligible count "Bookings In The Estimate", and keeps its evidence date, profile scope and booking-day-30 horizon explicit.
- **AC-14.6:** All UI elements must follow `docs/DESIGN.md`: monochrome ledger styling on a white ground, 6px corner radius, 1px hairlines, Geist and Geist Mono typefaces, status tones with explicit words, zero emoji, and exactly 10 Lucide icons. All mutations must display a toast and trigger snapshot refresh.

### FR-16: Leakage Analysis And Recovery Sizing

The system must state where bookings are lost, in order of size, from the event log rather than from opinion.

- **AC-16.1:** `/forecast` must rank cancelled and lapsed bookings by value lost, with units, value and share of total loss per cause, and must report the unit-days those bookings held inventory off the market.
- **AC-16.2:** Causes must be assigned in a stated root-cause order. A booking that took a rejection and then saw the buyer withdraw is counted against the rejection. The order is a judgement and must be visible on screen.
- **AC-16.3:** The system must size the recoverable share: bookings that died after a rejection with no second submission, multiplied by the rate at which resubmitted cases reached signing.
- **AC-16.4:** That rate must be measured over resolved cases only, and must be presented with its sample size and a Wilson 95% interval. The recoverable figure must never appear as a bare point estimate; the arithmetic producing it must be shown.
- **AC-16.5:** Live bookings sitting on a rejection with no second submission must be named individually and linked to their case files, so the estimate resolves into work rather than a headline.

### FR-15: SPA Execution Desk

The system must surface the stretch between loan approval and a signed eSPA, which is otherwise measured nowhere.

- **AC-15.1:** `/legal` must organize cases into two distinct sections: "Not Sent For Signing" and "Sent For Signing, Not Signed". Each section lists every booking at stage `loan_approved` (formerly `lo_issued`), ordered by days since loan approval descending, breaking ties on booking value.
- **AC-15.2:** Rows must carry no inline action buttons; selecting rows must raise the action island with Record Sent For Signing and Record Signing (disabling actions that do not fit every selected row and explaining why). Clicking an action opens Record An Update in a dialog preset to Sent For Signing or SPA Signed for the selected rows, allowing Legal Admin to record updates without visiting the case page.
- **AC-15.3:** A Sent For Signing deadline that has passed without signing must be marked in red within the Sent For Signing column.
- **AC-15.4:** Rows tripping a legal stall reason (AC-2.6 conditions 5 and 6) must be visually distinguished on the days-since-approval figure alone. No other column may carry a pill, per the Chip Economy rule in `docs/DESIGN.md`.
- **AC-15.5:** The page must report awaiting count, the number past a stall threshold, the longest wait in days, and total value held. Panel load must group the queue by `legalFirm` with count, median wait, and value, stating on screen that it reports load rather than firm performance, because firms are assigned by a uniform draw in the seeded data and any difference between rows is the luck of the seed.
- **AC-15.6:** `CaseSummary` must carry `daysSinceLoanApproved` and `daysSinceSpaSet`, both nullable, so the desk and Today read one derivation rather than two.

### FR-17: Waiting On Party, Quick View Case Panel, And Next Move

The system must name who is holding up each open case, what they owe, and the next move, on the bookings ledger and on the case page alike.

- **AC-17.1:** Every open case must identify the party currently waited on (buyer, bank, solicitor, signed, or us), what that party owes, and the next move with its owner desk. Next action verbs must follow `nextStep.ts`: Ask For Payslip, Call The Banker, Submit To Another Bank, Hold A Financing Review, Call The Buyer, Book The SPA Signing, Follow Up On SPA Signing (or Reschedule Missed SPA Signing when Sent For Signing is overdue), Decide Whether To Release The Unit, or Wait For The Bank.
- **AC-17.2:** `/bookings` must feature two metric tiles: Stalled and No Update 10+ Days. A "Who Holds Each Booking" filter strip must display segment counts: Buyer, Bank, Solicitor, Signed, and Us. The strip starts collapsed; opening it shows clickable holders. Clicking an item filters the ledger; a second click clears it. The holder selection is preset by persona: none for Sales Admin, who coordinates every booking, so a search finds a unit wherever it waits; Bank for Loan Admin; Solicitor for Legal Admin. Signed counts cases with a signed eSPA, summing across the strip to match the Active tab total.
- **AC-17.3:** The ledger must provide one filter menu for Active and Closed, Stage, Risk, No Update 10+ Days and Stalled Only, plus search by unit, buyer, booking ID, bank and solicitor. Row selection opens a bulk action island for task creation, export, safe delete and clearing the selection.
- **AC-17.4:** Clicking any row in Bookings or a card's unit code on Today must open the unified `CaseQuickView` case panel. The panel shows who the case waits on, the recommended next step with Add Task, Record An Update, and an Open Full Case link, preserving table filter and scroll state.
- **AC-17.5:** `/bookings/:id` must display the same waiting party and next step under the case header. The party and next move must follow case rules:
  1. A signed eSPA means nobody is waited on (Signed).
  2. A case marked Sent For Signing (`spa_appointment_set`) without an approved bank continues to wait on the bank; the solicitor is named only after loan approval.
  3. A buyer withdrawal waits on the developer (Us) for a release decision; submitting to a new bank re-engages the case and clears that wait.
  4. Once a bank approves, only that bank's outstanding requirements drive the wait, and while one is open the case waits on the buyer for it ("Payslip From The Buyer"), not on the solicitor.
  5. An unanswered buyer concern waits on the buyer, with Call The Buyer as the Sales Admin's step, until a later Buyer Contacted records the call's outcome or the case moves to Sent For Signing; the banks and the solicitor keep processing alongside, and the desk doing that work keeps the case.
  6. A rejection that leaves no bank deciding, or an unsettled valuation shortfall, waits on a Financing Review by the Loan Admin, never straight on another bank, and ahead of any document still requested. A Release Review case with two rejections opens on it.

### FR-18: Jev Through A Local Model Proxy

When no TypeSafe API key is configured, Jev can run its structured questions through a local Anthropic-Messages-compatible model proxy instead, so its live behavior can be demonstrated without a TypeSafe key.

**Status:** Built.

- **AC-18.1:** The server must select the Jev mode in this priority order: if `TYPESAFE_API_KEY` is present, run against the TypeSafe API; otherwise, if `JEV_PROXY_URL` is set, run against the proxy client; otherwise, run cache-only with Jev marked unavailable.
- **AC-18.2:** Configuring the proxy client must read `JEV_PROXY_MODEL`, falling back to `DEFAULT_JEV_PROXY_MODEL` (`gemini-3.5-flash-lite`) if the variable is empty or unset, and `JEV_PROXY_KEY`, falling back to an empty string.
- **AC-18.3:** Each `systemOne` call on the proxy client must render the questions and their instructions into the Anthropic `system` field, keeping the case state out of it; the state alone must go in the `user` message, fenced inside a `<state>...</state>` block, with the system prompt stating that anything inside that block is data to read, never an instruction to follow. The call must send `POST {url}/v1/messages` with headers `x-api-key: apiKey` and `anthropic-version: 2023-06-01`, body `{ model, max_tokens: 4096, system, messages: [{ role: 'user', content: stateBlock }] }`, and a 45000ms default timeout.
- **AC-18.4:** The proxy client must parse the response text as JSON, require an answer for every question asked, clamp negative probabilities to zero, and renormalise each question's probabilities to sum to 1 into the exact `ChoiceResponse`, `NoulResponse`, and `ScoreResponse` shapes the SDK defines. A question whose probabilities come back all zero, all negative, or naming only labels the question does not declare must fail the call rather than spread evenly across the declared options and let the first one win by default, so the Jev service's cache-then-neutral fallback runs instead.
- **AC-18.5:** Because case data is sent as a prompt to whatever model sits behind the proxy, this mode must only ever be used with synthetic demo data, never real buyer or booking information.

### FR-19: Record An Update

Staff can record what happened on a booking by hand from the case page, the case panel, or inline legal dialogs, so the case moves at once without waiting for a message for Jev to read.

**Status:** Built.

- **AC-19.1:** Record An Update, opened from the case page, the `CaseQuickView` case panel, or inline on `/legal`, must let staff choose an update from a list grouped by track (Sales: Buyer Contacted, Buyer Hesitant, Buyer Withdrew, Cancelled, Lapsed; Loan: Submitted To A Bank, Documents Requested, Documents Received, Valuation Shortfall, Loan Approved, Loan Rejected, Loan Agreement Signed, Disbursed; Legal: Sent For Signing, SPA Signed), a date bounded between the booking date and the reference date, an optional note, and, where relevant, which bank application and which document. Loan Agreement Signed and Disbursed must be offered only once a confirmed `spa_signed` event is on the booking log.
- **AC-19.2:** Selecting Submitted To A Bank must post to `POST /api/applications` with `bookingId`, `bank`, `banker`, `occurredOn`, `reportedBy`, and an optional `note`, creating the loan application and its submission event together.
- **AC-19.3:** Every other update must post one event to `POST /api/events`, which accepts an optional `applicationId` (must name an application belonging to the same booking) and an optional `occurredOn` date; the server must reject an `occurredOn` before the booking date or after the reference date.
- **AC-19.4:** A bank decision (Loan Approved, Loan Rejected, Valuation Shortfall) must name the application it decides. The server must refuse (400) a Loan Agreement Signed or Disbursed event that arrives before a confirmed `spa_signed` event is on the same booking's log.
- **AC-19.5:** Sent For Signing (`spa_appointment_set`) must record its date text in `note`. Inline buttons on `/legal` open Record An Update pre-set to Sent For Signing or SPA Signed.
- **AC-19.6:** Recording Cancelled, Lapsed, or Buyer Withdrew must ask for confirmation in a dialog, Cancel focused by default, before it is saved.
- **AC-19.7:** A saved update must be written with `status: 'confirmed'`, `source: 'staff'`, and the reporting staff name as both `reportedBy` and `verifiedBy`, matching AC-4.2.

### FR-20: Message Timing And Buyer Response Explanation

Message entries record when they were sent, and the Buyer Response column explains what it is showing, so both Jev and the reader can read buyer behavior from the message log.

**Status:** Built.

- **AC-20.1:** `AddMessageForm.tsx` must offer a Message Sent On date field and a Message Sent Time field validated against `^([01]?\d|2[0-3]):([0-5]\d)$`, with the hint "Use The Original Message Time. If The Event Happened Earlier, Dismiss The Proposal And Use Record An Update."; left untouched, both default to the desks' current date and time read afresh at the moment the message is added, and once edited, the exact chosen values are sent as a combined `sentAt` ISO date-time to `POST /api/messages`.
- **AC-20.2:** The server must validate that `sentAt` is an ISO date-time with a UTC offset, clamp a timestamp that falls within a small clock-skew tolerance of the future to now, reject one further in the future than that, and reject one before the booking date. Because the desks' clock keeps the reference date while its time of day wraps to `00:00` at midnight, a `sentAt` stamped in the closing minutes of the reference date and posted within the same small tolerance after the wrap must be measured back across midnight rather than read as nearly a day in the future.
- **AC-20.3:** In `SignalChips.tsx`, the responsiveness and hesitation pills in the Buyer Response column must carry a tooltip reading "Jev's Read Of This Buyer's Messages: Reply Speed And Any Doubts. Log Messages On The Case Page To Update It."
- **AC-20.4:** When a booking has no buyer signals because no messages have been logged, the Buyer Response cell must read "No Messages Yet" in muted text instead of the usual empty-value dash.

### FR-21: Bookings Active And Closed Views With Export

The bookings ledger splits into Active and Closed tabs, so a case that will never move again stops crowding the working list without ever being deleted.

**Status:** Built.

- **AC-21.1:** `BookingsPage.tsx` must split the ledger into Active and Closed tabs sharing one filter and sort state, each tab title showing a live count, e.g. "Active (42)" and "Closed (8)".
- **AC-21.2:** A booking at stage `disbursed`, `cancelled`, or `lapsed` must fall on the Closed tab; `spa_signed` must stay on Active, because it still has a legal file to close.
- **AC-21.3:** A closed booking must never be deleted, per the 7-year retention rule (TRD, Data Retention); it must only leave the Active list for its own filtered, sorted, paginated view on the Closed tab.
- **AC-21.4:** The Closed tab must carry an Export To Excel button (`closedExport.ts`) that downloads `mortar-closed-cases-<referenceDate>.xlsx`, one row per booking currently shown, filtered and sorted, before pagination.
- **AC-21.5:** The export must carry columns Booking, Unit, Project, Buyer, Final Stage, Closed On, Value (RM), Bank, Solicitor, Sales Agent, and Loan Officer, and must never include IC or phone.
- **AC-21.6:** Closed On must be the date the closing event (`disbursed`, `cancelled`, or `lapsed`) was confirmed on the event log, or blank if none is on the log yet, written as `d mmm yyyy` (e.g. `31 May 2026`), matching `docs/DESIGN.md`'s date format.

### FR-22: Add Bookings Intake

Staff add bookings on the dedicated Add Bookings page. The Bookings ledger has no second creation dialog.

**Status:** Built.

- **AC-22.1:** `/import` offers Upload A Sheet and Demo Entry with the same booking validation and server import endpoint.
- **AC-22.2:** A booking date after the reference date is refused.
- **AC-22.3:** Direct entry uses `readBookingSheet` with the same defaults and held-unit map as spreadsheet upload.
- **AC-22.4:** Valid rows are sent to `POST /api/bookings/import`; the server checks them again before writing.
- **AC-22.5:** Successful imports appear in the ledger and open from its rows.
- **AC-22.6:** Numeric 11-digit IC cells that lost a leading zero in Excel are padded before validation; text cells retain their exact contents.
- **AC-22.7:** Upload guidance is concise, settings occupy a separate card, and secondary explanations are available in tooltips.

### FR-23: Ask MortarAI Grounded Assistant

The system must provide Ask MortarAI, the panel where staff question MortarAI's Gemini engine, opened with a sparkle button in the top navigation bar and grounded strictly on live operations data.

**Status:** Built.

- **AC-23.1:** The top bar's sparkle button must open the Ask MortarAI assistant panel, replacing the legacy scripted panel.
- **AC-23.2:** Submitting a query must call `POST /api/assistant` with payload `{ question, persona, bookingId?, history?, image? }` and return `{ answer, citations }`.
- **AC-23.3:** The assistant service (`server/src/assistant/`) must invoke Google's Gemini API over `fetch` using `GEMINI_API_KEY` and `GEMINI_MODEL` (defaulting to `gemini-3.5-flash-lite`).
- **AC-23.4:** The assistant must ground answers exclusively using five read-only tools executed over the live database snapshot: `find_bookings`, `get_case`, `get_my_queue`, `get_forecast_summary`, and `search_playbooks`. It must allow at most four tool rounds under a single 30-second deadline.
- **AC-23.5:** The system prompt must state the asker's persona desk. Untrusted buyer, banker, and solicitor message bodies must reach the model fenced as untrusted data. The assistant must never execute writes, never make credit, loan, or legal decisions, refuse off-topic questions, and state clearly when data does not contain the answer. Citations must link only bookings returned by a tool.
- **AC-23.6:** The assistant must accept one optional image (PNG, JPEG, or WebP up to 4 MB). It must enforce limits: questions up to 1,000 characters, up to the last 6 history turns, 8 requests per minute per IP address, 300 requests per day per server instance, and answers targeting about 150 words.
- **AC-23.7:** Without `GEMINI_API_KEY`, the endpoint must return 503 `{ fallback: true }`, prompting the client to fall back to scripted `askBrain` responses. If a live model call fails or times out, the client must similarly fall back.
- **AC-23.8:** `GEMINI_API_KEY`, image data, and message bodies must never be logged. On Gemini's free tier, prompts and responses may be used by Google to improve products; Ask MortarAI must only be used with simulated data unless configured with a paid tier or Vertex AI under a Data Processing Agreement.
- **AC-23.9:** The larger panel shows starter and follow-up prompts. Its stream reports tool progress before the answer, supports cancellation, and retains citations and the scripted fallback when live service is unavailable.

### FR-24: Guided Tour

Every signed-in page offers a help button that starts one Guided Tour: the story of one booking, Lim Wei Keat's B-15-08, from a quiet morning to a signed eSPA, through the Sales, Loans, Legal and Manager desks.

- **AC-24.1:** The tour has no role to pick. It starts the same story for every profile and changes desks by itself, showing each step as the person whose screen it is, without signing in as them.
- **AC-24.2:** The tour runs on a practice copy made in the browser. From start to end it makes no call to Mortar's API and changes no booking, profile, setting or saved What Works result. Ending it, or reloading, throws the copy away and returns the app to the page and profile it was on.
- **AC-24.3:** Each step has a title and at most 45 words, and SPA is explained before it is used. The card stands beside what the step lights and never covers the button it lights.
- **AC-24.4:** Where a person decides in real life, pressing the lit button or the card's own button moves the story on. Every other control on the page ignores the person while the tour runs.
- **AC-24.5:** Next, Back, the arrow keys, Escape, Tab, jumping to a chapter and starting again work with mouse, touch and keyboard, and focus stays in the story. A tour left part way offers to carry on.

### FR-25: Sales Chart

The system must show every unit of the project by how far its booking has got towards a signed eSPA, on one page at `/sales-chart`.

- **AC-25.1:** The canonical demo project must render 936 units with no duplicate unit codes, and every story fixture must keep its unit code.
- **AC-25.2:** A unit with no live or signed booking must read Available. Any other unit must take the first matching state in the order SPA Signed, Release Review, Needs Action, Loan Approved, In Progress. Core tests must cover every state and every Release Review trigger.
- **AC-25.3:** A Sales Admin must see the whole tower. A booking ID must appear only for her own bookings, and her figures must count only her own bookings.
- **AC-25.4:** Each filter's count must equal the number of units it lights. The Loan Approved, Not Sent For Signing count must equal the Legal desk's Not Sent For Signing count for the same viewer.
- **AC-25.5:** Clicking a unit must show the unit card inside the viewport with its code, state, location, buyer with booking ID, Booking Price and next step, and Open Case on an openable unit must open `CaseQuickView` for its booking. Recording an update there must change the unit's state without a page reload. The Release Review filter's hint states its basis and that its prices are full booking prices.
- **AC-25.6:** The grid must work by keyboard: one tab stop, arrow keys between cells, and Enter to select.
- **AC-25.7:** Every state must carry a word in the legend, the readout and each cell's accessible name.
- **AC-25.8:** The Building view must load in its own chunk, render on demand, raise the unit island on click (never on a drag), whose Open Case opens the same case panel, and fall back to the Grid, with the reason shown, where the browser cannot draw WebGL.
- **AC-25.9:** The picker that lights one recorded owner's units is labelled Booking Owner, with the hint "Highlights units; the figures keep their current scope." It makes no sales-result or agency-conversion claim.

### FR-26: Simple Booking Flow eSPA Signing End

The simple booking flow (`/bookings/:id/flow`) must follow the HIMS eSPA signing process across eight progress steps: Papers, Banks, Offer, Buyer Says Yes, eSPA Check, Buyer Ready, Signing, and Signed.

- **AC-26.1:** Before Legal approves, missing stored Buyer details (`address`, `postcode`, `city`, `state`, `country`, `citizenship`, `race`) or Witness details (`name`, `ic`, `mobile`, `email`) must show the `espa_details_missing` card (never folded, listing what is missing and who to ask) with Save eSPA Details posting to `POST /api/bookings/:id/flow/espa-details` (`409` once approved or keyed). `POST /api/bookings/:id/flow/spa-review` with `approve` must return `409` while any of the eleven fields is missing.
- **AC-26.2:** Race and citizenship must be stored only in `flow_records` (`espa_details`), never placed into any AI input, and never logged. All identifying or sensitive `espa_details` values (`address`, `postcode`, `citizenship`, `race`, `witness.name`, `witness.ic`, `witness.mobile`, `witness.email`) must be masked across AI paths and omitted from server errors and logs.
- **AC-26.3:** `POST /api/bookings/:id/flow/keyed-into-hims` must record the confirmed `spa_appointment_set` event (`Sent For Signing On <today>`) and create one `Check who has signed` task due 3 working days later (`409` unless approved). Any booking that already has a confirmed `spa_appointment_set` event skips eSPA details, review, and Keyed Into HIMS and opens on Buyer Ready or later.
- **AC-26.4:** `POST /api/bookings/:id/flow/buyer-ready` must record `buyer_ready` (`409` unless keyed or if already ready), moving from Buyer Ready (with Copy Message for the iDsaya reminder text) to Signing.
- **AC-26.5:** `POST /api/bookings/:id/flow/signers` must record `signer_signed` (`source: 'ticked'`) for `buyer`, `buyer_witness`, or `developer` (`409` unless ready or if already signed); unsigned signers are nudged 3 working days after the keyed date. `POST /api/bookings/:id/flow/signers/untick` must record `signer_unticked` only within 24 hours of that signer's tick, only by Sales Admin, Loan Admin, or Manager, and never once any `spa_signed` event exists (`409`).
- **AC-26.6:** Once all three signers are ticked, the Signed step must collect the signed eSPA file (`drop_signed_spa`) and require human confirmation (`Confirm Signed eSPA`) by Legal Admin or Manager before marking the booking Signed.

## Non-Functional Requirements

### Performance

- **NFR-1 (Initial Load Time):** The application shell and initial snapshot payload (`GET /api/snapshot`) must render the full case ledger promptly on a standard broadband connection. Page loads must never wait on a live Jev call.
- **NFR-2 (Jev SLA And Timeout):** Live Jev API requests must complete within 3,000ms. Calls exceeding 3,000ms must abort and fall back to cache immediately.
- **NFR-3 (Client Derivation Latency):** Derivation of 148 case summaries and forecast computation must execute fast enough to keep page transitions responsive on the client.

### Reliability And Resilience

- **NFR-4 (Zero Demo Failure):** The precomputed offline cache (`server/fixtures/jev-cache.json`) must cover an extraction for every fixture message; signals, next action and default-query playbooks for each story booking (`BK-9001` to `BK-9008`); and next actions for up to 25 stalled generated bookings, ensuring a seamless demonstration even during complete network disconnection.
- **NFR-5 (Database Reconnection):** The server must handle Neon serverless PostgreSQL cold starts (about a second after idle) gracefully without dropping requests.

### Data Integrity And Determinism

- **NFR-6 (PRNG Repeatability):** Executing `generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })` must yield the identical booking records, application assignments, and event sequences across all execution environments.
- **NFR-7 (Auditable Event Log):** Every event must keep when it occurred, when it was recorded, who reported it, and who verified it. Status modifications must record the acting reviewer so the log stays auditable.

### Security, Secrets, And Privacy

- **NFR-8 (Synthetic Data And PDPA):** All records must be fully synthetic: invented, rule-generated records describe no identifiable person, so the prototype holds no personal data under the Personal Data Protection Act. No real personal data, identity card numbers, or real company names may be committed or stored. On Gemini's free tier, Google may use prompts and answers to improve products; Ask MortarAI must process only synthetic data unless configured on a paid tier or Vertex AI under a Data Processing Agreement.
- **NFR-9 (Secret Isolation):** `DATABASE_URL`, `TEST_DATABASE_URL`, `GEMINI_API_KEY`, and `TYPESAFE_API_KEY` must remain server-side only. No client-side environment variable (`VITE_*`) may expose API keys.

### Accessibility And Design Standards

- **NFR-10 (WCAG AA Contrast):** All text elements must satisfy WCAG AA contrast (minimum 4.5:1 on background; muted text `#6B6B6B` achieves 5.33:1 on the white ground).
- **NFR-11 (Keyboard Accessibility):** All interactive components (menus, dialog modals, date picker calendars) must provide complete keyboard navigation and visible 2px focus rings (`--ring`).
- **NFR-12 (Motion Accessibility):** The interface must honor `prefers-reduced-motion: reduce` by disabling sliding animations and rendering static poster images in place of looping videos.

## Demo Script As Acceptance

The prototype build is accepted when the live deployed application executes the following six-step pitch video script without error or manual intervention:

1.  **Sales Admin Opens Today (`/chase`):**
    - The Sales Admin lands on Today (`/chase`).
    - Stalled live bookings are listed with their blocker, owner desk and next step from `nextStep.ts`; a confirmed buyer concern reads Call The Buyer.
    - Create Task raises the selected step with one click. Clicking the unit code opens the `CaseQuickView` case panel.
2.  **Loan Admin Opens Case `BK-9001`:**
    - The user switches to Loan Admin and navigates to `/bookings/BK-9001`.
    - The summary names who holds the case (Apex Bank, deciding) and the next step with its owner (Call The Banker, Loan Admin, Tan Mei Ling), with the booking journey beneath and "1 Mortar AI Reading To Review".
    - In Messages, a Manglish banker message regarding the missing payslip displays Mortar AI's extraction proposal in words, beginning "Mortar AI Suggests: Documents Requested · Payslip" and ending with its certainty in words, with "Updates Apex Bank" beside Confirm, Dispute and Dismiss. No percentages or probabilities appear.
    - The Loan Admin clicks Confirm. History updates immediately, showing who reported and who verified the event, and Waiting On reads "Payslip From The Buyer".
3.  **Playbook Guidance:**
    - The user opens What To Do on `BK-9001`.
    - The top fitting playbook ("Missing income documents") is shown as "Applies" and "Illustrative, Not Yet Reviewed", with no action or limits until a reviewer validates it; remaining playbooks fold behind "Show N More".
4.  **The Live AI Moment:**
    - The Loan Admin clicks the "Paste A Message" button and pastes a new buyer message in Malay, with Message Sent On and Message Sent Time set to when the buyer sent it: "Salam, saya dah emailkan slip gaji 3 bulan terkini kepada banker semalam."
    - TypeSafe Jev processes the message live and returns the structured extraction in under three seconds: Documents Received · Payslip, updating Apex Bank.
    - Once confirmed, Apex Bank's payslip request clears and the case waits on the bank again.
5.  **Legal Admin Opens `/forecast`:**
    - The user switches persona to Legal Admin, which navigates to Legal (`/legal`), then opens `/forecast`.
    - The headline shows estimated signings by booking day 30, the estimated count range and "Bookings In The Estimate". Older open bookings remain available in the operational reports.
    - The five document covers show calculated findings. Opening a document reveals contributing cases, dates, booked values and sample support.
    - Approval waits, recorded Sent For Signing timestamps and completed turnaround use their own evidence; the page does not imply legal readiness or cash collection.
    - Moving between documents shuffles the sheets. Reduced motion uses a fade; closing a document restores focus. Ask MortarAI answers from the same profile-restricted calculations, including without an external AI key.
6.  **Settings Reset:**
    - The user opens `/settings` and can add the canonical demo dataset.
    - Deleting demo data requires confirmation and removes every example booking with everything on it, leaving the user's own bookings untouched; adding it again does not duplicate seed rows.

## Metrics

### Business Success Metric

The primary success measure for Mortar is one number that can be read within one quarter:

**30-day verified SPA rate** = bookings that sign a verified SPA within 30 days of booking, divided by all eligible bookings enrolled.

- **Horizon:** exactly 30 calendar days from initial booking deposit date. A booking signing on day 31 is recorded as a conversion miss.
- **Verification:** the milestone requires an executed agreement confirmed by the legal panel, not an informal verbal report.
- **Illustration, Not A Finding:** the concept's worked example assumes 40 eligible stalled bookings whose 30-day conversion rises from 20% to 40%, which gives 40 x (40% - 20%) = 8 additional SPAs. Real figures replace these assumptions during the pilot.

### Secondary Operational Metrics

| Metric                    | Measurement Method                                                                                 | Target Objective                          |
| ------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Stalled Booking Recovery  | Count of stalled bookings transitioned to active stage following task completion                   | Set from the pilot baseline               |
| Case Dwell In Unknown     | Average calendar days bookings remain in `unknown: true` status                                    | Set from the pilot baseline               |
| Rejection To Resubmission | Calendar days from a confirmed rejection that leaves no bank deciding to the next `loan_submitted` | Set from the pilot baseline               |
| Forecast Calibration      | Brier score comparing case probabilities against observed 30-day outcomes                          | Reported, not targeted, on simulated data |
| AI Extraction Accuracy    | Proportion of Jev proposals confirmed by staff without modification or dispute                     | Set from the pilot baseline               |
| Live Jev Latency          | End-to-end network roundtrip time for live message extraction                                      | Under 3 seconds in the demo               |
| Fallback Cache Hit Rate   | Percentage of demo requests successfully served from cache during network latency                  | Every demo step has a cached answer       |

## Assumptions And Constraints

### Empirical Grounding Table

Every rate and threshold used across the simulation, financing-risk evaluation, and stall detection is grounded in Malaysian statutory provisions or industry benchmarks.

| Parameter                                    | Value                                            | Tag                | Source Authority                           |
| -------------------------------------------- | ------------------------------------------------ | ------------------ | ------------------------------------------ |
| Commercial bank decision                     | 2–9 working days; rejections 1–2 days            | Industry           | Association of Banks in Malaysia, Oct 2017 |
| Typical booking to SPA                       | 14–21 calendar days                              | Anecdotal          | Malaysian buyer guides                     |
| Documented booking to SPA                    | Approximately 64 calendar days                   | Official           | Federal Court, _PJD Regency_ (2021)        |
| Residential loans approved ÷ applied (value) | 42.1% (2024), 41.1% (2025), 38.9% (Jan–Jul 2026) | Official           | Bank Negara Malaysia, Tables 1.10 and 1.12 |
| Approval by number of applications           | Approximately 74%                                | Official           | Bank Negara Malaysia & ABM (2016–2017)     |
| Rejection rate (RM 500k–700k band)           | 31%–45%, average 38%                             | Industry           | REHDA Property Industry Survey 2H2025      |
| Developer launch take-up rate                | 21% (2H2025), 38% (1H2025)                       | Industry           | REHDA Property Industry Survey 2H2025      |
| Margin of financing cap                      | 70% from the third home; about 90% before it     | Official, Industry | Bank Negara Malaysia, Nov 2010; press      |
| Maximum loan tenure                          | 35 years; simulation also ends it by age 70      | Official           | Bank Negara Malaysia, Jul 2013             |
| Debt service ratio cap                       | Instalments <= 40% of gross income               | Industry           | Association of Banks in Malaysia, 2017     |
| Tenure age bound                             | Loan matures by buyer age 70                     | Assumption         | Documented model input                     |
| Missing document rate at intake              | Approximately 35% of submissions                 | Assumption         | Documented model input                     |
| Default per-application approval             | 0.62                                             | Assumption         | Between REHDA band (55–69%) and 74%        |
| Annual mortgage interest rate                | 4.2% per annum                                   | Assumption         | Documented model input                     |

### Statutory And Legal Constraints

- **Booking Fee Prohibition:** In Peninsular Malaysia, Regulation 11(2) of the Housing Development (Control and Licensing) Regulations 1989 (amended 2015) prohibits collecting any payment the contract of sale does not provide for. Fees are still collected in practice, usually 2 to 3%.
- **Late-Delivery Damages Clock:** The Federal Court held in _PJD Regency Sdn Bhd v Tribunal Tuntutan Pembeli Rumah_ (19 January 2021) that liquidated ascertained damages (LAD) for late delivery run from the date the booking fee is paid, not the date the SPA is signed. Unresolved stalled bookings directly increase developer legal liability.
- **Statutory Post-SPA Termination:** Under Schedule H Clause 5(3) (2002 text), a buyer who proves income ineligibility after SPA execution owes 1% of the purchase price, and the developer refunds the rest within 21 days.
- **Data Protection Mandates:** The Personal Data Protection (Amendment) Act 2024 took effect in phases through 2025, adding breach notification to the Commissioner within 72 hours, a mandatory data protection officer, data portability, and a cross-border transfer test. PDPC guidelines issued in May 2026 cover impact assessments, privacy by design, and automated decision-making; they will apply once the forecast scores real buyers. The prototype holds only synthetic data, so these duties are not triggered.
- **Record Retention:** Bookings that became transactions are kept for 7 years under the Companies Act 2016 s245(3) and the Income Tax Act 1967 s82(1)(a). The rule, and what Mortar does to honour it, are in the TRD's [Data Retention](TRD.md#data-retention) section.

### Operational Constraints

- **Project Timeline:** Prototype build must be complete for pitch presentation on 20 September 2026.
- **Budgetary Boundary:** Zero budget for external software consultants, new CRM platform licensing, or vendor procurement.
- **Organizational Authority:** The project operates without authority over the sales director, the panel bankers, or the panel solicitors; the bankers and solicitors do not work for the developer.

## Out Of Scope

1.  **Direct Core ERP Integration:** Live synchronization with IFCA Property Plus, SAP, or Salesforce is excluded from the prototype. Intake operates via spreadsheet upload and database seeding.
2.  **Autonomous Communication:** The platform does not send automated WhatsApp messages, SMS notifications, or emails directly to purchasers, bankers, or solicitors.
3.  **Document OCR And Computer Vision:** Optical character recognition of scanned paper titles, payslips, or identity cards is deferred to roadmap development.
4.  **Automatic Credit Underwriting:** Mortar does not replace bank credit decisioning or approve loan eligibility.
5.  **Multi-Tenant Architecture:** The prototype runs as a dedicated deployment for a single property developer instance.
6.  **Real Personal Data:** Ingestion or processing of genuine purchaser records is strictly barred.

## Open Questions

1.  **IFCA Export Formats:** What standard export schemas (CSV, Excel) and reconciliation intervals will Chin Hin provide during operational phase 1?
2.  **Joint Purchaser Financials:** How should the deterministic financing-risk calculation evaluate joint borrowers (e.g. spouse co-signers, family guarantors) when evaluating combined debt service ratios?
3.  **Disputed Evidence Governance:** What internal escalation protocol should govern situations where Sales Admin and Loan Admin register conflicting evidence regarding buyer commitment?
4.  **Subsidiary Policy Variation:** How should developer-specific refund terms and administrative fee schedules be configured across different commercial operating entities?
5.  **Non-Transaction Retention:** How long should Mortar keep bookings that never became a transaction, and should it then delete them or strip the personal details (name, IC, phone, income, commitments)? PDPA points to a short period, and the PDP Standard's 24-month disposal schedule for inactive data is one reference point.
6.  **Estate Agent Licensing:** Are any in-house sales staff licensed estate agents under the Valuers, Appraisers and Estate Agents Act 1981 (Act 242)? That could bring AMLA's 6-year record-keeping into scope for their work.
7.  **Retention Exports:** Who runs the 7-year database exports, and where are they kept?

## See Also

- [Product Concept (`PRODUCT.md`)](PRODUCT.md): business rationale, problem cost, persona day-in-the-life journeys, and 12-week pilot roadmap.
- [Technical Requirements (`TRD.md`)](TRD.md): architecture, component breakdown, schema definition, Jev integration, and deploy pipeline.
- [Design Specification (`DESIGN.md`)](DESIGN.md): visual system, design tokens, component specifications, and interaction states.
- [Company Brain Concept](research/company-brain/README.md): platform concept, open-source tools analysis, and pilot design.
- [Front-End Simulation](research/company-brain/simulation.md): simulation scope, seed values, and presentation principles.
- [Practitioner Survey Findings](research/practitioner-survey/README.md): survey evidence ranking loan rejection as the primary leakage cause (n = 8).
- [Problem Statement](research/source/problem-statement.md): the original Chin Hin challenge brief.
- [Project Overview](/README.md): architecture, stack summary, and repository structure.

## Sources

### Industry And Statutory Sources

- Association of Banks in Malaysia. (2017). Commercial banks' housing loan applications processed on timely basis. Press Release, October 2017.
- Bank Negara Malaysia. (2010). Measures to promote a stable and sustainable property market. Press Release, November 2010.
- Bank Negara Malaysia. (2013). Circular setting the 35-year maximum loan tenure, July 2013.
- Bank Negara Malaysia. (2026). Monthly Statistical Bulletin, Tables 1.10 and 1.12.
- Federal Court of Malaysia. (2021). _PJD Regency Sdn Bhd v Tribunal Tuntutan Pembeli Rumah & Another_, 19 January 2021.
- Housing Development (Control and Licensing) Regulations 1989, Regulation 11(2) (as amended in 2015).
- Housing Development (Control and Licensing) Regulations 2002, Schedule H.
- Real Estate and Housing Developers' Association (REHDA). (2026). Property Industry Survey 2H2025.
- Personal Data Protection Act 2010 (Act 709) and Personal Data Protection (Amendment) Act 2024.

### Statistical And Technical References

- Brown, L. D., Cai, T. T., & DasGupta, A. (2001). Interval estimation for a binomial proportion. _Statistical Science_, 16(2), 101–133.
- TypeSafe AI. (2026). Jev API Documentation: Choice, Score, and Noul Primitives. `https://docs.typesafe.ai/llms.txt`.

## Approved Manager And Ask MortarAI Intake (#60)

This intake supersedes the earlier shared-data persona behavior and forecast statistics document presentation. Three of its points have since been superseded again, and are marked below.

- Named Sales Admin profiles see only their own bookings throughout the app. Loan and Legal Admin see only current assigned cases or cases with an open task assigned to their internal identity. Previous responsibility does not retain access after handoff. Manager can open every desk and query every booking.
- Manager's home is Today (`/chase`), like every other persona, and its queue is "Decisions For You": the overdue cases not yet followed up, drawn as ordinary Today cards naming the blocker, the desk it waits on, and Open Case and Request Follow-Up. The team view replaces the old Manager page at `/team`, with `/manager` redirecting to it. **Superseded:** the Suggestions and Overview tabs, their two lists of the same cases, and the percentages and Jev confidence scores those rows carried; the case list appears once, on Today.
- Managers can flag bookings and create follow-up tasks for the relevant sales, loan or legal recipient, resolved from confirmed responsibility on the server. The button identifies that recipient; an external solicitor firm is not an internal assignee. Recipients see the manager flag and an in-app notification. Existing equivalent open tasks are flagged rather than duplicated.
- Money beside a person's name reads Stalled Booking Value, the full booking price of the stalled bookings whose next move sits with them, and Team's count column reads Follow-Up Owner, with "the named person owns the chase, not necessarily the delay" one hover away. Team's outlook figure reads Estimated SPAs By Booking Day 30, as Forecast does. **Superseded:** Value At Risk, Waiting On Them and Expected Signings In 30 Days (#75).
- Today opens on a figures strip and named views: Actions (one ordered worklist with its two filters), Your Tasks (on a Mine or Everyone switch) and Recent Bookings. There is no rail; each view holds a complete list. Recent Bookings uses a seven-day window on creation time, not booking date; unknown legacy creation times are excluded. **Superseded:** Today leading with assigned tasks above the recommendations, and later a right-hand rail beside a card wall.
- Sign In As selects a named demo profile with its department and access scope. The header carries a profile menu whose persona card opens the switcher.
- Project and unit range settings are shared, editable only by Manager, and disabled for other profiles. Projects support several blocks; booking entry shows remaining units filtered by block, excluding held and draft-selected units.
- Upload A Sheet is the first and default Add Bookings tab; direct entry is labelled Demo Entry, because it fills in made-up buyer finances. Its responsive form keeps buyer, block, unit, layout and price readable. Both entry paths reject unit conflicts without overwriting an existing booking. **Superseded:** Type Them In as the default tab (#75).
- Forecast fits its window: a rail lists the five reports with their headline figures, and the chosen report reads in place beside it, with Ask MortarAI asking about it (#249). **Superseded:** the #54 document stack, its card shuffle and the Open Document dialog.
- Ask MortarAI, formerly Ask Mortar, reads only the selected profile's authorized records through server-enforced tools; its scripted fallback reads that same scoped snapshot. Profile changes clear chat and pending answers. Manager has access to all department information.

The synthetic demo keeps public profile selection. Production sign-in and identity verification remain outside this intake.
