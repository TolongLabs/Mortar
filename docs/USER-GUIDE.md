# User Guide

What each persona sees and does in Mortar, in the order a booking travels from intake to signed SPA. All data in the app is synthetic; identity numbers use `000000-00-XXXX` and phone numbers use `+60 00-000 XXXX` (`packages/core/src/sim/names.ts`).

Contents:

1.  [Signing in and switching profile](#signing-in-and-switching-profile)
1.  [Add Bookings](#add-bookings)
1.  [Today](#today)
1.  [Bookings and the case page](#bookings-and-the-case-page)
1.  [Upload A Document](#upload-a-document)
1.  [Sales Chart](#sales-chart)
1.  [Legal](#legal)
1.  [Forecast](#forecast)
1.  [What Works](#what-works)
1.  [Team](#team)
1.  [Settings](#settings)
1.  [Ask Mortar AI](#ask-mortar-ai)

## Signing in and switching profile

1. Open `/sign-in` to **Choose A Desk**. No password is needed.
2. Pick **Nurul Aina** or **Farah Izzati** (Sales Admin), **Tan Mei Ling** (Loan Admin), **Arvind Raj** (Legal Admin), or **Robert Khoo** (Manager). The scope line says whether the profile can open assigned cases or all cases.
3. Select **Continue As {Name}**. Every profile opens **Mortar AI** (`/ai`). To work as Manager, pick **Robert Khoo** on **Choose A Desk** and select **Continue As Robert Khoo**.
4. To change desks, open the profile menu in the sidebar and use **Switch Profile**. You stay on the page you are on when the new desk may open it; otherwise its Overview opens. On Mortar AI you stay there, on the new desk's Today. The chooser preselects the profile you last used on this browser.

**Notes:** The sidebar lists only the pages the active persona can open, and the route guard enforces the same map (`PERSONA_PAGES` in `frontend/src/lib/persona.tsx`). The case page (`/bookings/:id`) is open to every persona.

## Add Bookings

Who can open it: Sales Admin, Manager (`/import` in `frontend/src/App.tsx`).

1. Open `Add Bookings` from the sidebar. The page opens on the `Upload A Sheet` tab; `Demo Entry` types rows in made-up buyer finances by hand instead.
2. In the `Booking Sheet` card, drop a file onto `Drop The Booking Sheet`. The sheet is read in the browser; only the rows you import are sent to Mortar.
3. The `What The Sheet Needs` card lists the required columns: Unit, Buyer Name, IC Number, Phone, Price, Booking Date and Gross Monthly Income, plus optional Monthly Commitments, Properties Owned, Project, Sales Agent and Solicitor. Use `Download The Excel Template` or `Or The CSV Version` for the expected shape. `Fill An Example` loads a bundled synthetic sheet into the same review, with an eye button that opens the file in a new tab; nothing is added until `Import` is selected.
4. Each row is shown with what is wrong with it. Rows with problems carry `To Fix` (the file badge shows `N To Review`); when every row is ready the page shows `All Ready`.
5. Select the import action to send the ready rows as one batch to `POST /api/bookings/import`. A unit an open booking already holds is refused here and again on the server (`frontend/src/pages/ImportPage.tsx`).
6. The confirmation card can undo the batch while none of its bookings has moved on (`frontend/src/components/import/ImportedCard.tsx`).

**Notes:** `Demo Entry` fills in made-up buyer finances and never opens first. `Booking Settings` on the `Demo Entry` tab shows the current project, unit range and default law firm with a `View Settings` link.

## Today

Who can open it: every persona (`/chase` in `frontend/src/App.tsx`). Sales Admin and Manager see the whole chase; Loan Admin and Legal Admin open on their own desk.

Sales, Loan and Legal Admin open on Overview with no forecast (`frontend/src/components/chase/TodayHome.tsx`). On every desk:

- `Do This Now` names who to reach first, why, and how. `What To Say` opens a message you can copy, or send on WhatsApp when it goes to the buyer in those words. `Open The Case` in the header opens the case. `Snooze` takes it off the list until the day you pick.
- `Next Up` ranks the cases after it, one line each, as many as fit your window. The number beside Overview in the sidebar counts these and the first case together. `View All` opens the full `All Actions` list below.
- `Mortar AI Suggests` holds one reading or step for you to confirm or dismiss.

The other cards belong to the desk (`frontend/src/components/overview/DeskCards.tsx`):

| Desk        | Cards                                                                                                                                                                                                                                                           |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sales Admin | `Gone Quiet`: buyers with no update for 10 days or more, longest first. The header counts the bookings added in the last seven days.                                                                                                                            |
| Loan Admin  | `With The Banks`: each loan a bank has yet to decide, by working days waited; point at a dot for its unit, buyer and bank. `Papers`: how many papers are missing or still to send. `Financing To Review`: loans every bank rejected, or valued below the price. |
| Legal Admin | `Signings`: the next seven days, then how many signings were missed and how many bookings have no date yet, with the longest wait. `Open Legal` lists them, and shows how many each law firm holds.                                                             |

On `All Actions`:

1. Read the figures strip first: stalled counts and `Stalled Booking Value` (full booking prices of stalled bookings, not a loss estimate or collected revenue), plus your tasks due today.
2. Work the `Actions` view (`Recommended Actions`). Each card names the booking, what blocks it, and the next step; `Create Task` raises that step as a task, and the unit and buyer name open the same case panel the ledger uses.
3. Where Mortar AI disagrees with the rule-based step, the card shows the alternative as one muted line starting `Mortar AI Suggests`. Select the ask control (`Ask Mortar AI again`) to re-check one booking; if Mortar AI cannot be reached the card keeps the usual step and warns once.
4. Open `Your Tasks` for tasks assigned to you, with a Mine/Everyone switch, and `Recent Bookings` for bookings created in the last seven days.
5. Managers see a different desk: `Decisions` (overdue cases still waiting on a follow-up, with `Request Follow-Up`) and `Follow-Ups` (open follow-ups and cases with `No Update Yet`), under `Overdue Cases`, `Stalled Booking Value` and the busiest desk (`frontend/src/pages/ChasePage.tsx`).
6. Filter with `Risk` (`All Risk`, `Low Risk`, `Medium Risk`, `High Risk`) and `Desk` (`All Desks`, `Sales`, `Sales Admin`, `Loan Admin`, `Legal Admin`).

**Notes:** The queue ranks missed SPA appointments first, then updates awaiting review, then longest time without an update, booking value and age. A recommendation with an open task already covering it leaves the queue. Every list is complete; nothing folds behind a Show More.

## Bookings and the case page

Who can open the ledger: every persona (`/bookings`). The case page (`/bookings/:id`) is open to every persona.

1. The ledger opens with `Active` checked inside `Filters`; checking `Closed` shows `disbursed`, `cancelled` and `lapsed` bookings (`spa_signed` stays Active because its legal file is still open). Closed never leaves the database under the 7-year rule, except by a demo reset on simulated data; it only leaves the Active list.
2. Narrow the list with search and the filters for stage, holder, risk, `Stalled Only` and the no-recent-update flag. A Team row can open the ledger pre-filtered to one follow-up owner or to stalled cases only.
3. Select a row to open its quick view over the table; `Open Full Case` opens the full case page.
4. When `Closed` is checked in `Filters`, `Export To Excel` inside that popover downloads the closed rows currently shown (and the bulk selection bar also offers `Export To Excel` for selected rows). The export never includes IC or phone numbers (`frontend/src/components/bookings/closedExport.ts`).
5. The case page has three parts and never scrolls. `Do This Now` says the one thing to do, why, and whose step it is; it reads `Next Step` when the step is somebody else's. `What Happened` is the story so far, newest first. `Details` has one line each for Papers, Banks, Financing Risk, Buyer, Tasks, Booking Facts and Team, and a line opens a side panel. On a phone, tabs switch between the parts.
6. A row in `What Happened` that arrived since you last opened the booking is highlighted and marked `New`. It is plain the next time you open it. Select a row to read the message, the papers or the offer behind it. `See All` opens Case History, with every message and update.
7. When Mortar AI has read a message or a paper, `Do This Now` shows it with the words it was read from. Choose `Confirm` or `Dismiss`, or `Dispute` for a message; nothing is recorded before that. The card then moves to the next step. If something arrives while you have the page open, a strip says so, and `Check It` brings it up. A loan update is proposed only for the bank the message names, or the bank whose banker sent it. When Mortar cannot tell which bank, or that bank is no longer deciding, it proposes nothing, says why and offers `Record An Update`.
8. `Add Update` holds `Record An Update`, `Paste A Message` and `Upload Document`. In `Paste A Message`, pick `Sender Role` and `Sender Name`, then `Add Message`; `Fill An Example` fills in a synthetic banker message. `More` holds `Pass To`, which hands the case to another desk, `Copy Message`, `Add Task` and `Close Case`.
9. The Papers line opens the six papers a bank loan usually needs (Payslip, EPF Statement, Bank Statement, IC Copy, Employment Letter, Tax Form) as `Needed`, `To Send` to a named bank, or `On File`. Once a bank has approved, the papers on file drop out. For Sales Admin and Loan Admin, `Ask For All Missing` opens one message to the buyer for every paper needed, in English or Bahasa Malaysia. Read it, then `Copy` it, or choose `Open WhatsApp` to open the chat with the same message typed. The link sends the unedited text, so an edited message shows `Copy Your Edited Message` instead. When the buyer's number cannot be used, the new tab says so in plain words. Mortar sends nothing and records nothing as sent.
10. When the buyer has raised a concern that is not about their finances, `Compare Nearby Projects` on the unit card in `Sales Chart` shows the booking beside three nearby projects and sums up the nearest in one sentence, even when it is the better offer. `Copy Message` copies a message to the buyer in English or Bahasa Malaysia. Mortar sends nothing. The projects are simulated, so the message is an example.

**Notes:** Manual booking entry lives on `Add Bookings` (`/import`) under `Demo Entry`. `DELETE /api/bookings/:id` refuses once a booking has moved past its initial `booked` event, and `POST /api/imports/:id/undo` removes an import batch only while none of its bookings has progressed (`server/db/index.ts`).

## Booking Flow

The steps from papers to a signed SPA, all in `Do This Now` on the case page. The old address, `/bookings/:id/flow`, opens the same page.

1. The card says the next thing to do with at most one main button. The line under the hero shows the stage: Booked, Documents, Loan Submitted, Loan Approved and SPA Signed.
2. Drop the buyer's papers anywhere on the page so Mortar reads and files them, while the card names what is missing. Copy Message copies a plain list, and a cash buyer needs only the IC copy.
3. Submit opens the emails over the page, with the banks on the left and the email on the right, and Save Drafts saves them. Each bank offers Download Draft (an `.eml` file that opens as an unsent draft), Copy Email, and Download Papers; Mortar sends nothing, so you press Send in your mail app. Only papers Mortar has read as one of the six usual papers go in the draft and the download; a paper it could not read stays out.
4. Mark As Sent records one application per bank. Pressing it twice changes nothing.
5. An offer appears from a dropped letter of offer with bank, loan amount, rate, monthly payment, and accept-by date. Fields Mortar could not read say "Not found, type it in" and can be edited.
6. Says Yes records the loan approval, needs the bank and loan amount filled in, and accepts only one yes per booking. Better Rate records a call, while Says No asks a Manager to release the unit or keep trying.
7. Wants To Wait For All Offers sets a reminder 4 days before the first offer ends, moved back past weekends and fixed public holidays. Still Wait takes a date you pick.
8. The eSPA details show only after the yes, though a cash buyer sees them at once. The ministry's portal makes the eSPA, and Mortar only checks the details before it: the name and unit against the papers, and the loan against the price. An unread loan amount gets no tick. Legal chooses Approve eSPA Details or Send Back with a note, and Send Back returns it to Sales, who press Resend To Legal.
9. After Approve, pick the signing date and Mortar sets a reminder for the working day before. Then drop the signed SPA, and a person confirms it.

**Notes:** Movable public holidays (Hari Raya, Deepavali, Chinese New Year) are not counted yet. Mortar sends no email or WhatsApp. Sales Admin, Loan Admin, and Manager can act, Legal Admin and Manager check the eSPA details, and only a Manager releases a unit.

## Upload A Document

Who can open it: every persona (`/documents/upload` in `frontend/src/App.tsx`).

1. Open `Upload Document`. The page states that Mortar reads the file and, when the match is clear, updates the booking for you (a loan approval and a signed SPA always wait for your check); matching only searches bookings you can open.
2. Drop a file onto `Drop A File Here, Or Pick One` or pick one with the file control. Accepted types are PDF, JPG, PNG or Word (`.docx`), up to 15 MB; anything else is refused in the browser with `Upload a JPG, PNG, PDF or Word file` and nothing is sent. `Fill An Example` sends two bundled synthetic scans, a payslip and a letter of offer, through the same upload, and each result row carries an eye button that opens that file in a new tab.
3. If a paper arrives before the step it depends on (a bank's offer before its loan application, a loan agreement before the SPA), Mortar keeps it on the booking and says `Saved for up to 90 days, or 72 hours after the booking closes. Mortar will bring up <file> for your check once <step> is recorded.` When the step is recorded, the paper shows under `Needs Your Check` in the booking's Key Events as a row with the file name, what it would record, `Confirm` and `Dismiss`. It never changes the booking until a person confirms, and a kept paper counts in the readings to review on the header and the Next Step card. `Dismiss` unlinks the file again and restarts its 72-hour purge clock.
4. Read the result card: `Updated Automatically` (clear match, applied with `Undo` available for 24 hours), `Needs Your Check` (matched but uncertain, with `Confirm`, `Pick Another Booking` or `Dismiss`), or `Could Not Match` (with `Choose Another File`, `Attach To A Booking` and `Remove File`).
5. Select `Open Booking` to see the updated case. `Dismiss` on `Needs Your Check` unlinks the file and restarts its 72-hour purge clock; `Remove File` on `Could Not Match` deletes the file bytes at once and leaves a metadata stub.

**Notes:** Files that can never be read (type, size) are refused before upload in plain words. AI-assisted reads only ever stage proposals for a person to confirm (`ai: true` caps at proposal in `packages/core/src/documents/decide.ts`).

## Sales Chart

Who can open it: every persona (`/sales-chart` in `frontend/src/App.tsx`).

1. Open `Sales Chart`. Four figures summarize the project, then the legend, the chart, and a readout of the unit under the pointer.
2. Switch `Building` and `Grid` views. `Building` needs WebGL; when the browser cannot draw 3D the page says so and the grid shows the same units.
3. Filter by `Booking Owner`, case filter (`Needs Action`, `Loan Approved, No SPA Appointment`, `Release Review`) and unit state (`frontend/src/components/sales-chart/salesChart.ts`).
4. Select a unit to raise its island with its overview; `Open Case` brings up the same case panel Today and Bookings use.

**Notes:** The grid and the building read the same unit answers, so the counts match. The scene renders on demand.

## Legal

Who can open it: Legal Admin and Manager (`/legal` in `frontend/src/App.tsx`). Legal Admin reaches it from the sidebar.

1. Read the figures: `Awaiting SPA` (approved loan, no signed SPA), `Past The Threshold` (bookings that tripped a legal stall rule), `Longest Wait` (days since approval on the oldest case) and `Value Held` (full prices, not a loss).
2. Work the two queue tables (`No Appointment Yet`, sorted longest wait first, and `Appointment Set, Not Signed`, sorted missed appointments first then longest wait) to see how long each case has sat, which panel firm holds it and what it is holding up.
3. Read `Panel Load` for how the waiting cases split across panel firms (`frontend/src/components/legal/FirmLoadCard.tsx`).

**Notes:** This desk exists because the stretch between `lo_issued` and a signed SPA had no clock on it; the forecast's 30-day horizon hides the longest-sitting cases.

## Forecast

Who can open it: every persona (`/forecast` in `frontend/src/App.tsx`).

1. As a Sales, Loan or Legal Admin, pick a report in the rail on the left: `Signing Outlook`, `Approved, Awaiting SPA`, `Where Bookings Are Waiting`, `Conversion And Turnaround` or `Lost Bookings`. Each shows its headline figure (`frontend/src/pages/ForecastPage.tsx`). As the Manager, the page opens on the 30-day SPA rate, booked against expected value and What To Change; the five reports sit behind Detailed Reports. Below them, Nearby Projects shows a map and a table: point at a project, or tap it, for its price, share sold and days to SPA. The map shows distance, not direction. `Ask` on 30-Day SPA Rate, Expected By Day 30 and What To Change opens the Ask Mortar AI panel with that card's question already sent. `Ask` on Nearby Projects sends nothing: it offers two questions to press, on which unit types sell fastest nearby and how many Bumiputera units we have sold against the projects within 5 km.
2. Read the chosen report beside it: four figures, its charts and its bookings table. Tabs above the table switch the list, and the controls at its bottom right page through it.
3. Open `How This Is Counted` for the method, the caveats and, on Signing Outlook, the `Expected` versus `Happened` accuracy check. When history is too thin, Signing Outlook says the booking-day-30 estimate is unavailable; the other reports stay available. `Ask Mortar AI` asks about the chosen report.
4. Reach (whose history counts) follows the persona: Manager sees all, Sales Admin keeps their own, Loan and Legal hold a booking only while it is theirs to move (`frontend/src/pages/ForecastPage.tsx`).

**Notes:** Every figure is computed from recorded bookings through `forecastInsights()` in `packages/core`; unconfirmed events, post-cutoff history and placeholder assumptions never feed it.

## What Works

Who can open it: every persona (`/what-works` in `frontend/src/App.tsx`).

1. `Scenario A` plays as the page opens. Press `Run Scenario B` for the other. In each, buyers have found a cheaper project, and four cards fill from left to right in about 3 seconds.
2. `The Hunch` names the step that looked best in past bookings. `The Fair Test` shows how many buyers signed when staff were asked to take that step, against when they carried on as usual.
3. `The Verdict` says `Kept`, `Dropped` or `Nothing Kept`, and what changes. After `Kept`, it counts the open bookings whose first step changes, and `Undo` clears the result.
4. `What Was Hidden` says what was built into the scenario, and whether Mortar got it right.
5. `Run Again` tests the same scenario on newly made bookings, so the figures change.

**Notes:** While a comparison is `Kept`, the bookings it helps lead with `Compare Nearby Projects` on every screen, in place of `Call The Buyer`, and the case marks it `Learned By Mortar`. A drop or `Undo` puts `Call The Buyer` back. Opening the page changes nothing: the play on arrival keeps no step and drops none. When a step you kept stands, `The Verdict` of that play says so and offers `Undo Kept Step`. Ask Mortar AI, Slack and connected agents still say Call The Buyer. The result stays in this browser and changes the suggested next step only. It never changes a booking. See [ADR 0043](/docs/decisions/0043-what-works-fair-test.md).

## Team

Who can open it: Manager only (`/team` in `frontend/src/App.tsx`; `/manager` redirects here).

1. Read the four figures: `Open Bookings`, `Overdue Cases`, `Stalled Booking Value` (full prices, never a loss) and `Estimated SPAs By Booking Day` with its horizon. Each figure links into the view behind its number.
2. Read the desks table: one row per staff profile, most overdue first, counting the open bookings whose next move sits with that person (`currentCaseAssignee` in `packages/core/src/profiles.ts`).
3. Columns are `Stalled`, `Overdue`, `Longest Wait`, `Stalled Booking Value` and `Open Tasks`; money beside a name is the full price of the stalled cases that person follows up.
4. Select a row to open Bookings narrowed to that person's bookings (`?waitingOn=<profile id`); the stalled-value figure narrows to `?stalled=1`.

**Notes:** The follow-up owner owns the chase, not the delay; the stalled-value definition sits one hover away wherever the two meet (`STALLED_VALUE_DEFINITION` in `frontend/src/components/chase/TodayRail.tsx`).

## Settings

A Manager can [set up email intake](/docs/operations/connections-runbook.md#set-up-email-intake) under Connections. Ask known senders to copy the inbound address and put one booking ID in the subject. On a visible case, a reading from an email shows in `Do This Now` within about ten seconds; the message itself is in Case History (`See All`), marked **Email**. Review the suggested update before confirming it. If the reading fails, use the message's Ask Mortar AI button in Case History to retry.

Under Manage Email Intake, choose **Refresh List** to see held and skipped emails. A Manager has 30 minutes to verify an unknown sender on a matched booking. Check the suggested name and role (banker by default). Choose **Add Sender And Record** to save the sender and send the message to the case and Jev. Choose **Discard** to remove the entry and body immediately.

After 30 minutes, only metadata remains. Emails over 1 MB or without a booking match also keep only metadata. Paste the message into the correct case if needed. Metadata expires after seven days. Delete Demo Data leaves known senders in place. A database reset clears senders and intake history.

Who can open it: every persona (`/settings`). Only a Manager profile can save or run demo data actions; the buttons are disabled for other personas (`frontend/src/components/settings/DemoDataCard.tsx`).

1. In the `Demo Data` card, `Add Demo Data` loads the canonical synthetic dataset (149 bookings plus applications, events, messages, playbooks and precomputed answers) and `Delete Demo Data` removes it after the `Delete Demo Data?` confirmation. The card states `Only A Manager Can Add Or Delete Shared Demo Data`.
2. In `Project Settings`, set the project name, blocks, unit range, numbering (`plain` or `skip-four`, where floors or units containing `4` become `3A`, `13A`, `23A` or `03A`), layouts and the default law firm, then save (`Project Settings Saved`). Only a Manager save persists (`PUT /api/settings` in `server/src/app.ts`).
3. In `Layouts`, upload or replace a DXF floor plan per layout (`Upload DXF` or `Replace`); in the renovation card, name each package, set its price in RM and furniture set, or remove it.
4. In `System Status`, read whether each engine is `Configured` or `Missing`: `Mortar AI Readings` (Jev) and `Ask Mortar AI` (the chat model, with its provider and model named under it) (`frontend/src/components/settings/HealthCard.tsx`).
5. In `Connections`, a Manager can [set up the Slack Assistant](/docs/operations/connections-runbook.md#set-up-the-slack-assistant). Paste the Signing Secret and Bot Token, then choose `Save`. Anyone in the workspace can mention `@Mortar`, send a direct message or use `/mortar`. Mortar reads every booking, hides IC and phone numbers and changes nothing.
6. In `AI Agent (MCP)`, a Manager chooses `Turn On` beside `Sign In From Your AI App` (`Turn Off` asks to confirm and stops every app). Any staff profile then copies the line for its app, or `Copy Setup Prompt`, and [connects it](/docs/operations/connections-runbook.md#connect-an-ai-app). The app reads Mortar with that profile's access and changes nothing.
7. The app opens `Connect An AI App` in the browser (after sign-in, if needed). Check the app name (marked unverified), your profile and the return address, then choose `Allow` or `Deny`.
8. Under `Connected Apps`, choose `Revoke` and confirm to stop an app. Staff see their own apps and the Manager sees all. `Use A Connection Key Instead` holds the shared key for apps that cannot sign in.

**Notes:** Visitor-created bookings and their records survive Delete Demo Data, unless the Manager ticks `Also Remove Bookings People Added` in the confirmation, which cannot be undone; any visitor work attached directly to a demo booking is deleted with it so the next Add restores the canonical fixtures (`server/db/reset.ts`). Any server holding real data must set `MORTAR_DEMO_RESET=off` (or `false`, `0`, `no`), which turns both demo endpoints to `403` (`server/src/util.ts`).

## Ask Mortar AI

Who can open it: every signed-in persona.

Mortar AI has two places: the **Mortar AI** page, where you land after sign-in, and the `Ask Mortar AI` panel on every dashboard page. The switch `Mortar AI` / `Dashboard` moves between the two views and keeps your thread. The sidebar stays in place, and only the part under `Search` changes: your threads on Mortar AI, or `Add`, `Ask` and the page links on the dashboard. With the sidebar collapsed, one button goes to the other view.

**Create one booking from chat.** As Sales Admin or Manager, open **Today → ⋮ → Add Booking** for a blank form. You can also ask `What do I need to create a booking?` or say `Create a booking for Gin` in either chat. You can also start with details alone.

1. Paste labelled lines like the ones below, or a table with a header and one row. Press Send. To use a file, drop it on the chat or select **+** on the Mortar AI page or the paperclip in the Ask panel. Use CSV, XLSX, TSV or TXT up to 10 MB. For XLSX, put the booking in the first worksheet. Use **Add Bookings** for multiple rows.
2. When Mortar recognises booking details without a direct request, select **Review Booking** or **Not Now**. The file and recognised booking details stay out of the assistant and saved chat.
3. Check the five fields and fill any gaps. Open **Buyer And Assignment Details** to match the sample IC and phone to the buyer's documents. Blank contact and background fields use the sample values shown.
4. Select **Create Booking** to save and open the new case from its link. **Cancel** discards edits to the form and keeps the original typed message.

```text
Unit A-18-06
Buyer Gin
Price RM 480,000
Booked 24/12/2026
Income RM 8,200
```

The page opens on **Today**, your one thread: a question box, three suggested questions as cards, then `Waiting For Your Check` and `Needs You Today`, your queue, with their first three rows. It fits any window without scrolling: in a small one it shows fewer rows or none. Select a card's title to open every row. After your first question the box moves to the bottom, and the cards become lists in a side pane at the right: `Bookings` the answers named, each opening its booking, today's `Threads`, `Waiting For Your Check` and `Needs You Today`. Select a heading to fold its list. The button at the top right, with the count of what needs you, opens and closes the pane, and this device remembers your choice. On a phone or in a narrow window the pane opens over the chat, and a question you were typing is still there when you close it. A booking's thread and an earlier day list only `Bookings`. An approved task joins the queue. Select **Today** in the sidebar at any time to go back to the question box and the end of your newest answer.

Select a row to start a chat about it in that booking's own thread. A row in `Needs You Today` answers with the next step: whom to reach, why it comes first, where the booking stands, how long it has waited, and what to say with a `Copy` button.

When Mortar matches an incoming buyer message or banker email to a booking, `Waiting For Your Check` shows it. Its row answers with the message, what Mortar AI read in it, and what the booking would wait for if you confirm. A row you select while its thread is still answering is asked next, and the page says so. `Confirm`, `Dispute` and `Dismiss` work there as on the booking page. Nothing changes until you confirm it. If a confirmed update moves the booking to another desk, its thread closes and Today opens.

When a booking's last usual paper is filed, `Waiting For Your Check` lists `Bank Email Ready` first, for Sales Admin, Loan Admin and the Manager. Its row answers with the finished email: To, Subject, the message and the papers attached. `Check And Send` opens the booking's flow page on its email screen, where you check, send and record it. Nothing is sent or recorded from the chat. The email goes away once a paper is undone or removed, drafts are saved or the booking is submitted to a bank.

At the end of the pane, `Since You Last Looked` (`Since Yesterday` on your first visit) lists what changed on your bookings, one row each, the most urgent first. A Manager's covers every booking. Opening the page again within 30 minutes shows the same list, and opening the pane does not count as looking. With no change, nothing shows.

In Today you can also ask about your booking threads: `What did we say about Lim?`, `Catch me up on my threads`, or `Ask each stalled booking's thread what is missing`. Mortar AI asks up to three threads for one question. Each shows a card with the booking, what was asked and what it answered, and the question and answer stay in that booking's thread. Select `Open Thread` on a card to go on there. A thread asked this way only answers: a change you ask for is proposed in Today, for you to approve.

On the page, the bookings an answer names are in the side pane; in `Ask Mortar AI` they are listed under it. Each opens its case. Under the newest answer, Mortar AI can offer up to three short questions to ask next. Select one to ask it. The same thread shows the same questions on the Mortar AI page and in `Ask Mortar AI`.

When you come to Mortar AI from a dashboard page, that page's name shows over the question box, such as `Forecast`, and goes with your question, so you can ask about it without naming it. Select the × beside it to leave it out of the next question.

Your threads stay after a refresh or a new sign-in as the same profile, on both the Mortar AI page and the `Ask Mortar AI` panel. On a booking page, `Ask Mortar AI` opens that booking's thread; anywhere else, it opens Today. Nobody else's profile shows them, and Delete Demo Data clears them for everyone. A thread not used for 90 days is deleted. A question the server could not save shows `Not Saved` on that turn. The Guided Tour starts on Mortar AI with 27 steps across Today, Lim's booking thread, Lim's booking, Upload Document, Legal, Forecast, and What Works. Its practice copy saves nothing, calls no `/api` route, and shows no real thread.

Today starts again each day. Under **Today** are the booking threads you asked in today, then `Earlier`: your older booking threads and the earlier days, such as `22 Dec`. It shows ten, then `Show All`. An earlier day is for reading: it has no question box, and `Today` in the line at the top goes back. A card still waiting can be approved after a refresh until it expires. An answer about a booking you can no longer open shows only a line saying so. If a thread does not load, select `Try Again`.

For a thread about one booking, select the three dots beside **Today**, then `Find My Bookings`, and pick the booking. Those that need you today come first, and the search finds any booking you may open. The thread sits under Today, and Today's side pane shows a row for it with its number of questions. A new thread opens on where the booking stands, such as `With The Bank, 6 Days`, and up to three things to select: a message for the missing papers, a follow-up for tomorrow, and what changed recently. Each shows only when it fits that booking, and a follow-up waits for you to approve it. In a thread, ask without naming the booking. The line at the top, `Today > buyer and unit`, goes back. The three dots on a thread give `Open Booking` and `Delete Thread`; delete asks first, removes the saved thread, and keeps the booking and its approved tasks. `Delete Thread` under Today's three dots removes today's conversation and keeps your booking threads. A thread closes when you may no longer open its booking. A collapsed sidebar shows only Today.

1. On a dashboard page, select `Ask Mortar AI` in the top bar (or press its shortcut). The panel opens at the end of the newest answer in Today, or in that booking's thread on a case page. Select `Open In Mortar AI` to continue in that same thread on the Mortar AI page.
2. Type into `Ask about your bookings` and send. Suggested questions offer starting points; the conversation is grounded in the signed-in profile's scoped snapshot, so it answers only from bookings that profile can open.
3. The answer appears as it is written. `Stop` takes the place of the send button until it ends, and keeps the words already shown, marked `Stopped`. Scroll up to read while it writes, then select `Jump To Latest` to follow again.
   Under a finished or stopped answer, the copy icon takes its words and, on the last answer, the arrows icon asks the same question again.
4. Ask to add or complete a task, or to confirm or dismiss a pending update. Review up to three cards per question. Select `Approve` on each change you want or `Dismiss` to discard it.
5. Asked which papers a booking still needs or for a message to the buyer, Mortar AI shows the finished request inside the answer in English or Bahasa Malaysia with a `Copy` button. Choosing `Copy` checks the latest records first so a paper that just arrived is left out, or shows `All Papers Are In` and copies nothing. Mortar sends nothing. Asked where a booking stands or what is holding it up, Mortar AI shows the booking's step line and usual papers. Asked how many bookings will sign or for the forecast, it shows the expected signings, likely range and weekly bars (or the history note when there is not enough resolved history). Asked how the project compares with the nearby ones, how many Bumiputera units we and the nearby projects have sold, which unit types sell fastest nearby, or about rejected bookings and a second bank, it shows an analysis: the takeaway, a table, bars and what it is based on. The figures are the Forecast page's, counted from the bookings you can open, and one Mortar does not have reads `No Data`. A desk that sees only part of the project gets no share of units sold. Each drawing keeps its figures from the time it was drawn (`As Of ...`) and links to the live booking or Forecast page. Asked about the coming months, such as `Can you extrapolate the data for next 6 months?`, it shows a projection: the past pace of SPA signings, new bookings or their value carried on, with a low to high range, beside the months it rests on. `Month By Month` opens the figures. It is not the forecast, and Loans and Legal get the day-30 forecast instead, because bookings leave their desks as they move on. For other comparisons and lists it can set out figures it looked up as headline numbers, bars, a line or a table, and Mortar checks each number against your records first. Ask it to draw how something works, who does what, what led to a delay, a plan for the week or what to do first, and it draws a flowchart, a swimlane, a timeline, a mind map or a two-by-two; the line under it says whether it rests on your records, the playbooks, general knowledge or is a suggested plan. Ask for an email, memo, handover note, report, checklist, agenda, minutes or procedure, and it writes it on a card you can edit and copy. Your edits stay on the page and are not saved. Ask what happens if signings or bookings go faster or slower, and it shows a what-if with a slider, which is an assumption and not the forecast. To change a diagram or a document, say so in the same thread, such as `Make that a swimlane by desk`. An answer shows at most three drawings, and never pairs a booking's progress drawing with a buyer message for that same booking.
6. Only you can approve your cards. They expire after 10 minutes or when you ask another question in the same chat. A card shows what the change is, who it is for, the booking with its unit and the due date. On a waiting card for a new task, select the due date to change it before you approve; the date must be today or later in Malaysia, and `Approve` waits until it saves. It then reads `Approved`, `Dismissed`, `Expired` or `Failed`. On `Failed`, read the reason and check the booking before asking again.
7. When no chat model is configured, the endpoint answers `503` `{ fallback: true }`; when the engine fails, `POST /api/assistant` returns `503` `{ error }` and `POST /api/assistant/stream` emits an SSE `error` event. In all of those cases, the panel falls back to scripted `askBrain` answers over the same snapshot (`frontend/src/components/brain/AskPanel.tsx`).

**Notes:** On Gemini's free tier, use it with simulated demo data only; real buyer data needs a paid tier or Vertex AI under a data processing agreement (`.env.example`).
