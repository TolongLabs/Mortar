# Track A: Frontend Revamp

Briefs for orchestrator A. Read `.claude/specs/finals-refinement.md` first: it holds the rules, the loop, the worker choice and the demo facts, and its Figma Is The Source section says who reads Figma and how. Read `.claude/rules/frontend.md`, `docs/DESIGN.md` and `docs/agents/frontend-design.md` before any ticket here.

Contents:

1.  [Approach](#approach)
1.  [Figma Node IDs](#figma-node-ids)
1.  [Contracts](#contracts)
1.  [How To Verify A Screen](#how-to-verify-a-screen)
1.  [A0, Figma (#252)](#a0-figma-252)
1.  [A1, Shell (#253)](#a1-shell-253)
1.  [A2, Overview (#254)](#a2-overview-254)
1.  [A3, Case (#255)](#a3-case-255)
1.  [A4, Manager Forecast (#256)](#a4-manager-forecast-256)
1.  [A5, Remaining Screens (#257)](#a5-remaining-screens-257)
1.  [A6, Walk-In Cover (#258)](#a6-walk-in-cover-258)
1.  [A7, Drop Simulated-Data Wording (#259)](#a7-drop-simulated-data-wording-259)
1.  [A8, Reconcile (#260)](#a8-reconcile-260)
1.  [B2, Follow-Up Draft (#262)](#b2-follow-up-draft-262)

## Approach

The revamp moves the app shell to the v2 design system in `docs/DESIGN.md` (ADR 0031). Reuse the existing components and table pattern where they fit, restyle them through the new tokens, and add no UI dependency (framer-motion is already installed).

Principles, in order:

1.  One job per screen, and one primary action.
1.  A person sees their own work first.
1.  Everything coming in (a message, a document, a booking, a sheet) enters through one Add menu.
1.  Detail sits behind the row or the card, one click away.
1.  A number has one short label and no sentence under it.

The users are busy, non-technical sales staff. When a choice is open, pick the one with fewer things on screen.

**The approved Figma frame decides layout.** The approved screens are on the Figma page `Website v2`. Where a brief below and the approved frame differ on how something looks, the frame wins. Where they differ on behaviour, access or what a figure means, the brief wins; say so on the issue.

## Figma Node IDs

File key `CTy3FDK15W2QLQmB3h5f1I`, page `Website v2` (`139:5`). Read a frame with `get_screenshot`, `get_design_context` and `get_metadata` on its node ID, as Figma Is The Source in `finals-refinement.md` sets out. A worker brief without the frame's screenshot and node ID is incomplete.

| Frame                            | Node ID    | Ticket        |
| -------------------------------- | ---------- | ------------- |
| Section: Sales Admin             | `139:6`    | all           |
| Section: Loan Admin              | `139:7`    | all           |
| Section: Legal Admin             | `139:8`    | all           |
| Section: Manager                 | `139:9`    | all           |
| Section: States                  | `139:10`   | all           |
| Overview, Sales Admin            | `148:18103` | #254          |
| Overview, Loan Admin             | `146:1477`  | #254          |
| Overview, Legal Admin            | `148:20236` | #254          |
| Overview, Manager                | `148:19819` | #254          |
| Bookings, Sales Admin            | `148:11164` | #257          |
| Case BK-9001, Sales Admin        | `148:22457` | #255          |
| Legal, Legal Admin               | `148:12720` | #257          |
| Team, Manager                    | `148:10458` | #257          |
| Forecast, Manager                | `148:13813` | #256          |
| Sales Chart, Sales Admin         | `148:14887` | #257          |
| Sales Chart, Unit Selected       | `174:19493` | #257          |
| Sales Chart, Grid View           | `174:19809` | #257          |
| Sales Chart, Fullscreen          | `176:18326` | #257          |
| Sales Chart, Fullscreen Unit Selected | `176:20519` | #257     |
| Upload Document, Sales Admin     | `148:28141` | #257          |
| Add Bookings, Sales Admin        | `148:28305` | #257          |
| Settings, Sales Admin            | `148:33044` | #257          |
| Ask Mortar AI Answer, Sales Admin | `172:14842` | #253          |
| Sidebar component set            | `144:2674`  | #253          |
| Profile Menu set                 | `132:2054`  | #253          |
| Selection Island                 | `153:2228`  | #253          |

Other frames (states, Scrolled, Rows Selected, menus open) sit in the same sections, named `<Page> · <Role> · <State>`. Find them with `get_metadata` on the section. The Motion board is `172:18016` and the sidebar motion spec is `169:14888`, both on the `Design System` page.

## Contracts

These are fixed so that parallel work fits together. Change one only by a comment on the ticket that owns it.

- **Add menu (owned by #253).** One component, `AddMenu`, in `frontend/src/components/layout/`. It takes the signed-in persona and an optional `bookingId`. Entries: Paste A Message, Upload Document, New Booking, Import A Sheet. With a `bookingId` it opens the existing message and update forms for that booking; without one, Paste A Message and Upload Document first ask which booking. An entry the persona may not use is absent, not disabled. #255 mounts the same component on the case page as Add Update, with `bookingId` set.
- **Navigation (owned by #253).** `PERSONA_PAGES` in `frontend/src/lib/persona.tsx` stays the single map for the sidebar and the route guard. A page that leaves the sidebar keeps its route and its guard. Add a third `group` value for pages reached from the account menu.
- **Next-step card (owned by #255).** One primary button, then a secondary row. #262 adds Copy Message to that secondary row and nothing else on the page.
- **Weekly summary (owned by #256).** A pure function in `packages/core/src/sim/` returns the summary as data: the rate with numerator, denominator and cohort dates, booked value, expected-to-sign value, and the count of new stalls. #256 renders it and offers Copy Weekly Summary. #263 formats the same data as text for the webhook. No second calculation.
- **Row count rule.** "Buttons in `main`" means `document.querySelectorAll('main button, main [role=button]').length` on first load at 1440 by 900.

## How To Verify A Screen

Every screen ticket ends with these, in this order:

1.  `bun run verify` is green.
1.  `bun run dev`, sign in as the profile the ticket names, open the route, and do the ticket's Verify steps by hand.
1.  Take before and after screenshots at 1440 by 900 from the running build, synthetic data only.
1.  Check 1280, 1440 and 1920 wide: nothing scrolls sideways.
1.  Check keyboard reach: every action on the screen can be reached and triggered without a mouse.
1.  Run `/impeccable audit` and `break-ui` on the screen.
1.  Compare with the approved Figma frame.

## A0, Figma (#252)

**Builder:** the owner, in a separate session. Not an orchestrator ticket.

**What the orchestrator needs from it:** the owner's "approved" on each proposed frame, and an exported image of each frame attached to the matching ticket, so a worker brief can carry it.

**Order in the file:** the current screens on the Website page, drawn from the live build. The approved revamp is on the Website v2 page: every role's shell with the Add menu, Overview, Case, Forecast and the remaining screens, with their states. Only variables and styles from the Design System page.

## A1, Shell (#253)

**Estimate:** half a day. **Builder:** the orchestrator. **Second Opinion:** yes. Lands first and alone on `revamp`.

**Start at:** `frontend/src/lib/persona.tsx` (`PERSONA_PAGES`), `frontend/src/components/layout/AppSidebar.tsx`, `frontend/src/components/layout/AppNav.tsx`, `frontend/src/App.tsx`.

**Today:** an icon-only rail with no labels until hover or focus. A Sales Admin sees 7 pages and a Manager 9. Upload Document and Add Bookings are pages. The content area has a dotted background.

**Build:**

1.  Sidebar items show icon and label at all times on desktop.
1.  Sidebar pages per persona, Overview first for everyone. Today is renamed Overview and is everyone's home:
    - Sales Admin: Overview, Bookings, Sales Chart.
    - Loan Admin: Overview, Bookings, Sales Chart.
    - Legal Admin: Overview, Legal, Bookings.
    - Manager: Overview, Team, Forecast, Sales Chart, Bookings.
1.  Forecast (for the three desks), Settings (for everyone), Legal (for the Manager) and Sales Chart (for the Legal Admin) move to the account menu.
1.  Add the `AddMenu` component to the header, as the contract above says. `/documents/upload` and `/import` keep their routes and guards; they are reached from the menu.
1.  Plain content background. The collapsed sidebar is a 72 px rail.
1.  Check the `docs/DESIGN.md` sections on navigation and the shell against the build.

**Must not change:** the route guard's behaviour; which persona may open which route; the mobile drawer's focus trap; keyboard focus styles; the Ask Mortar AI entry.

**Verify:** as each of the five profiles, count sidebar items (3, 3, 3, 3 for the two Sales Admins and the Loan and Legal Admins; 5 for the Manager). Open every route that persona could open before, through the sidebar, the Add menu or the account menu. Type a route the persona may not open and confirm it is still refused. `PERSONA_PAGES` tests pass.

## A2, Overview (#254)

**Estimate:** half a day. **Builder:** AgentRun, two chunks (the page, then the row). **Depends on:** #253 and the approved frame.

**Start at:** `frontend/src/pages/ChasePage.tsx` (1,190 lines), `frontend/src/components/chase/`, `frontend/src/components/case/nextStep.ts`.

**Today:** three figure tiles, three tabs (Actions, Your Tasks, Recent Bookings), Risk and Desk filters, a checkbox column with a bulk bar, and on most rows a reading button and a role pill. 82 buttons in `main`. For a Sales Admin most rows are owned by Loan or Legal.

**Build:**

1.  The default view is the signed-in person's own items: rows whose owner is this persona, plus their open tasks, in one list, overdue first.
1.  One control switches to everyone's items. The Risk and Desk filters sit behind a single Filters control.
1.  A row shows unit and buyer, the blocker, the owner and one primary action.
1.  The opened row holds the Mortar AI alternative, readings to review, and the other actions.
1.  Recent Bookings leaves Overview; it is a sort on Bookings.
1.  Today is renamed Overview. It becomes the bento of widgets that never scrolls, as `docs/DESIGN.md` sets out: a KPI strip and widgets per role.
1.  The Manager's Overview (Decisions For You, Follow-Ups You Sent) keeps its content and takes the same row shape.

**Must not change:** how `nextStepFor` picks the step; which cases appear in a person's scope; the rule that a case with an open covering task leaves the action list; bulk task creation stays reachable after selecting rows.

**Verify:** as `sales-nurul-aina` on `/chase`: every row on first load is hers; buttons in `main` are 30 or fewer; open one row and create a task; confirm the row leaves the list and the task appears. As `manager`: Decisions For You still lists its items and Request Follow-Up still works.

## A3, Case (#255)

**Estimate:** three quarters of a day. **Builder:** AgentRun, two chunks (header and next step; journey and sections). **Depends on:** #253 and the approved frame.

**Start at:** `frontend/src/pages/BookingDetailPage.tsx`, `frontend/src/components/bookings/CaseHeader.tsx`, `MessagesPanel.tsx`, `AddMessageForm.tsx`, `RecordUpdateForm.tsx`, `PlaybooksPanel.tsx`.

**Today:** 12 section headings. Five actions above the fold: Record An Update, Paste A Message, Add Task, Use This Action, What To Do, plus a reading button. An illustrated five-step journey about 300 px tall. Four tabs below.

**Build:**

1.  The header carries one Add Update control: the `AddMenu` with `bookingId` set.
1.  The next-step card has one primary button (Add Task, or Review Reading when a reading waits). Use This Action and What To Do move to a secondary row.
1.  The journey becomes a five-step bar, 96 px tall at most. Selecting a step still shows its detail.
1.  Below it, one timeline of messages and history.
1.  Bank Applications, Documents, Assigned Team, Financing Risk, Buyer Response and Tasks become collapsed sections, each with a count.

**Must not change:** every action the page offers today stays reachable in 2 clicks or fewer; the proposal Confirm and Dismiss flow; the per-bank decision clocks; who may record what; the refusal reasons the forms show.

**Verify:** as `sales-nurul-aina` on `/bookings/BK-9001`: headings on first load are 6 or fewer; paste a banker message through Add Update and confirm the proposal; record an update; add a task. Each lands in the timeline.

## A4, Manager Forecast (#256)

**Estimate:** one day. **Builder:** the orchestrator writes the core functions and their tests; AgentRun builds the components from the approved frame. **Second Opinion:** yes. **Depends on:** #253 and the approved frame.

**Start at:** `frontend/src/pages/ForecastPage.tsx`, `frontend/src/components/forecast/ForecastReports.tsx`, `OutlookReport.tsx`, `ConversionReport.tsx`, `LostReport.tsx`, `packages/core/src/sim/insights.ts`, `forecast.ts`, `cohort.ts`, `docs/architecture/forecast.md`.

**Today:** a rail of five reports, then four tiles, a chart, stage bars, a check and a table. No ringgit value on Signing Outlook. The 44% rate sits third in the rail. `LostReport.tsx` says "No recoverable money or units are forecast from these outcomes."

**Build, top to bottom on the Manager's page:**

1.  **The one number.** 30-day verified SPA rate from `cohortResult`: the rate, the numerator, the denominator and the cohort's dates. Say "recorded" in the label until Legal has audited the signings.
1.  **Booked against expected.** For the bookings already in the estimate: booked value, which is the sum of prices, and expected-to-sign value by each booking's day 30, which is the sum of price times signing chance. Show the unit range the forecast already has. Give no ringgit range.
1.  **What To Change.** One scenario: after a first rejection, the Loan Admin reviews each willing buyer for a second bank.
    - Observed counts from `forecastInsights()`: bookings that went to a different bank after a rejection, and of those how many signed, are resolved, are pending.
    - The eligible count: live bookings rejected once with no later submission to another bank, with links to them.
    - A sensitivity table: for every 20 eligible bookings, 5 points more is 1 more SPA by day 30, 10 points is 2, 20 points is 4. Then the same three rows computed for the live eligible count.
    - One line: the lift is a planning assumption that a pilot measures.
1.  **How This Is Counted** on each of the three, in plain words.
1.  **Copy Weekly Summary,** from the weekly summary function in the contract above.
1.  The five existing reports, behind a control below the lead.
1.  Rewrite the `LostReport.tsx` sentence so it no longer denies what the scenario shows.
1.  Update `docs/architecture/forecast.md`, and add a decision record: the page now shows one scenario, and why.

The desks keep their current Forecast content; only its entry point moves (#253).

**Must not change:** no figure is called cash, revenue, lost value or a recovered amount; the difference between booked and expected value includes bookings that sign after day 30, and the page says so; every figure comes from confirmed events through `forecastInsights()`; nothing past `REFERENCE_DATE` is read; the profile scoping of case rows.

**Do not use `leakage()` unchanged.** It counts a booking with more than one application and a rejection as a retry, which includes parallel applications.

**Tests:** the weekly summary function; the eligible count; the sensitivity rows, including an eligible count of zero; booked and expected value on a fixed fixture.

**Verify:** as `manager` on `/forecast`: the rate matches what Conversion And Turnaround shows; booked value equals the sum of the listed bookings' prices, checked by hand on five rows; the eligible list opens real bookings that were rejected once; Copy Weekly Summary puts the same numbers on the clipboard.

## A5, Remaining Screens (#257)

**Estimate:** half a day. **Builder:** AgentRun, one chunk per page. **Depends on:** #253. Low priority.

**Start at:** `frontend/src/pages/BookingsPage.tsx`, `LegalPage.tsx`, `TeamPage.tsx`, `SettingsPage.tsx`.

**Build:** Bookings leads with search, drops its two tiles, and shows 6 columns at most at 1440 wide, with the rest in the row's quick view. Legal, Team and Settings lose every sentence that sits under a heading or a tile. Settings groups demo controls and layout tools under one collapsed Manager section.

**Must not change:** filters, bulk actions, the closed-bookings export and its columns, the Legal queues' order, who may save Settings.

**Verify:** as `loan-tan-mei-ling` on `/bookings`: search by unit, by buyer and by bank each find a row. As `legal-admin` on `/legal`: reschedule one appointment. As `manager` on `/settings`: save a project setting.

## A6, Walk-In Cover (#258)

**Estimate:** two hours. **Builder:** the orchestrator. **Depends on:** #253. Low priority.

**Start at:** `frontend/src/components/sales-chart/SalesChartBuilding.tsx`, `frontend/src/components/sales-chart/interior/InteriorScene.tsx`.

**Build:** from the click on a unit until the first interior frame is drawn, show a cover over the canvas with a short label. Fade it out when the room is ready. With reduced motion, swap without a fade.

**Must not change:** how the room is prepared, loaded or drawn. Under 150 changed lines. Do not merge, rebase or copy from pull request #246.

**Verify:** as `manager` on `/sales-chart`, Building view: walk into a unit never visited in this session; at no point does the screen show a frozen frame without the cover. Walk into a second unit. Leave and return.

## A7, Drop Simulated-Data Wording (#259)

**Estimate:** one hour. **Builder:** the orchestrator. **Depends on:** #253. Does not wait for Figma.

**Owner decision:** every prototype in the competition runs on simulated data, so the webapp makes no claim about it. No marker, badge, caption or line anywhere says the data is simulated. The demo date still shows where the v2 design puts it (the hero meta line), read from `REFERENCE_DATE`.

**Start at:** `frontend/src/components/settings/DemoDataCard.tsx` (the `Simulated Data` pill), `frontend/src/components/landing/HowItWorks.tsx` (the `Simulated data.` caption endings), `frontend/src/components/landing/Pricing.tsx` (the `Simulated data, resettable in one click` item and the `simulated book` lede), `frontend/src/components/landing/LandingFaq.tsx` and `frontend/src/pages/FaqPage.tsx` (the answers that mention a Simulated Data badge, and the `Simulated Data.` line), `frontend/src/components/forecast/OutlookReport.tsx`. Grep `frontend/src` for `simulated` (case-insensitive) and clear every user-facing string; code comments and variable names may stay.

**Build:** remove the wording. Where a sentence only made the claim, delete it; where it carried something else, keep that part. The Forecast evidence line becomes `Not measured on real bookings.`, because a figure must not read as measured. The sign-in page keeps its demo profiles; add no new line about data.

**Must not change:** the synthetic-data invariant for code, fixtures and logs (`docs/agents/invariants.md`); Delete Demo Data and Add Demo Data in Settings; the date has one source.

**Verify:** `grep -rniE "simulated" frontend/src --include=*.tsx` finds no user-facing string outside tests and comments. Check `/`, `/faq`, `/settings` and `/forecast` in the running app. Tests that asserted the badge or captions change with intent.

## A8, Reconcile (#260)

**Estimate:** half a day. **Builder:** the orchestrator. First ticket to drop.

**Build:** make `docs/DESIGN.md` match the code, token by token. The approved frames stay on the Website v2 page. Retake the screenshots under `docs/assets/screens/` from the live build with the same file names.

## B2, Follow-Up Draft (#262)

**Estimate:** half a day. **Builder:** AgentRun. **Depends on:** #255. Sits in this track because it touches the case page.

**Start at:** `frontend/src/components/case/nextStep.ts`, the stall reasons in `packages/core/src/`, `docs/decisions/0005-existing-outreach-channels.md`.

**Build:** a pure function in `packages/core/src/` that takes a case and a language and returns a follow-up message for the current blocker, from a fixed template per blocker kind, in English and Bahasa Malaysia. It names the unit and the first name of the person addressed, and what is needed. On the next-step card's secondary row, Copy Message opens the draft, lets the person switch language and edit, and copies it.

**Must not change:** no IC or phone number appears in a draft; Mortar sends nothing; no AI call is made for the draft.

**Tests:** every blocker kind Today can show has a template in both languages; no template output matches the IC or phone formats.

**Verify:** as `sales-nurul-aina` on `/bookings/BK-9001`: open Copy Message, switch to Bahasa Malaysia, copy, and paste into a text field.
