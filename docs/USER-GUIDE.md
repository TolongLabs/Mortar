# User Guide

What each persona sees and does in Mortar, in the order a booking travels from intake to signed eSPA. All data in the app is synthetic; identity numbers use `000000-00-XXXX` and phone numbers use `+60 00-000 XXXX` (`packages/core/src/sim/names.ts`).

Contents:

1.  [Signing in and switching profile](#signing-in-and-switching-profile)
1.  [Add Bookings](#add-bookings)
1.  [Today](#today)
1.  [Bookings and the case page](#bookings-and-the-case-page)
1.  [Booking Flow](#booking-flow)
1.  [Mortar Needs](#mortar-needs)
1.  [Upload A Document](#upload-a-document)
1.  [Sales Chart](#sales-chart)
1.  [Legal](#legal)
1.  [Forecast](#forecast)
1.  [What Works](#what-works)
1.  [Team](#team)
1.  [Settings](#settings)
1.  [Ask Mortar AI](#ask-mortar-ai)

## Signing in and switching profile

1. Open `/sign-in` to **Choose A Desk**. Demo profiles use sample data and need no password.
2. Pick **Nurul Aina** or **Farah Izzati** (Sales Admin), **Tan Mei Ling** (Loan Admin), **Arvind Raj** (Legal Admin), or **Robert Khoo** (Manager). The scope line says whether the profile can open assigned cases or all cases.
3. Select **Continue As {Name}**. Every profile opens **Overview** (`/chase`). To work as Manager, pick **Robert Khoo** on **Choose A Desk** and select **Continue As Robert Khoo**.
4. To change desks, open the profile menu in the sidebar and use **Switch Profile**. The chooser preselects the profile you last used on this browser.

**Notes:** The sidebar lists only the pages the active persona can open, and the route guard enforces the same map (`PERSONA_PAGES` in `frontend/src/lib/persona.tsx`). The case page (`/bookings/:id`) is open to every persona.

## Add Bookings

Who can open it: Sales Admin, Manager (`/import` in `frontend/src/App.tsx`).

1. Open `Add Bookings` from the sidebar. The page opens on the `Upload A Sheet` tab; `Demo Entry` types rows in made-up buyer finances by hand instead.
2. In the `Booking Sheet` card, drop a file onto `Drop The Booking Sheet`. The sheet is read in the browser; only the rows you import are sent to Mortar.
3. The `What The Sheet Needs` card lists the required columns: Unit, Buyer Name, IC Number, Phone, Price, Booking Date and Gross Monthly Income, plus optional Monthly Commitments, Properties Owned, Project, Sales Agent and Solicitor. Use `Download The Excel Template` or `Or The CSV Version` for the expected shape. `Use Sample` loads a bundled synthetic sheet into the same review, with an eye button that opens the file in a new tab; nothing is added until `Import` is selected.
4. Each row is shown with what is wrong with it. Rows with problems carry `To Fix` (the file badge shows `N To Review`); when every row is ready the page shows `All Ready`.
5. Select the import action to send the ready rows as one batch to `POST /api/bookings/import`. A unit an open booking already holds is refused here and again on the server (`frontend/src/pages/ImportPage.tsx`).
6. The confirmation card can undo the batch while none of its bookings has moved on (`frontend/src/components/import/ImportedCard.tsx`).

**Notes:** `Demo Entry` fills in made-up buyer finances and never opens first. `Booking Settings` on the `Demo Entry` tab shows the current project, unit range and default law firm with a `View Settings` link.

## Today

Who can open it: every persona (`/chase` in `frontend/src/App.tsx`). Sales Admin and Manager see the whole chase; Loan Admin and Legal Admin open on their own desk.

Sales, Loan and Legal Admin open on Overview with no forecast. `Do This Now` names the most urgent stalled case and its next step; `Open The Case` in the header opens it, and `Not Now` moves to the next case for this visit only. `Next Up` ranks the cases after it, and `View All` opens the full `All Actions` list below (`frontend/src/components/chase/TodayHome.tsx`).

1. Read the figures strip first: stalled counts and `Stalled Booking Value` (full booking prices of stalled bookings, not a loss estimate or collected revenue), plus your tasks due today.
2. Work the `Actions` view (`Recommended Actions`). Each card names the booking, what blocks it, and the next step; `Create Task` raises that step as a task, and the unit and buyer name open the same case panel the ledger uses.
3. Where Mortar AI disagrees with the rule-based step, the card shows the alternative as one muted line starting `Mortar AI Suggests`. Select the ask control (`Ask Mortar AI again`) to re-check one booking; if Mortar AI cannot be reached the card keeps the usual step and warns once.
4. Open `Your Tasks` for tasks assigned to you, with a Mine/Everyone switch, and `Recent Bookings` for bookings created in the last seven days.
5. Managers see a different desk: `Decisions` (overdue cases still waiting on a follow-up, with `Request Follow-Up`) and `Follow-Ups` (open follow-ups and cases with `No Update Yet`), under `Overdue Cases`, `Stalled Booking Value` and the busiest desk (`frontend/src/pages/ChasePage.tsx`).
6. Filter with `Risk` (`All Risk`, `Low Risk`, `Medium Risk`, `High Risk`) and `Desk` (`All Desks`, `Sales`, `Sales Admin`, `Loan Admin`, `Legal Admin`).

**Notes:** The queue ranks overdue eSPA signings first, then updates awaiting review, then longest time without an update, booking value and age. A recommendation with an open task already covering it leaves the queue. Every list is complete; nothing folds behind a Show More.

## Bookings and the case page

Who can open the ledger: every persona (`/bookings`). The case page (`/bookings/:id`) is open to every persona.

1. The ledger opens with `Active` checked inside `Filters`; checking `Closed` shows `disbursed`, `cancelled` and `lapsed` bookings (`spa_signed` stays Active because its legal file is still open). Closed never leaves the database under the 7-year rule; it only leaves the Active list.
2. Narrow the list with search and the filters for stage, holder, risk, `Stalled Only` and the no-recent-update flag. A Team row can open the ledger pre-filtered to one follow-up owner or to stalled cases only.
3. Select a row to open its quick view over the table; `Open Full Case` opens the full case page. Once a booking has an option record, its row shows `Deposit <amount> of <limit>` (or `Deposit Amount Needed` when the amount could not be read).
4. When `Closed` is checked in `Filters`, `Export To Excel` inside that popover downloads the closed rows currently shown (and the bulk selection bar also offers `Export To Excel` for selected rows). The export never includes IC or phone numbers (`frontend/src/components/bookings/closedExport.ts`).
5. On the case page, the header names the booking and carries one coral button: `Review Reading` while a reading waits, otherwise the next step's own action. While a reading is open, the coral button is its `Confirm`. While `Compare Nearby Projects` is on offer, nothing is coral until What Works keeps it. Under it, `Pass To` hands the case to another desk, `Add Update` holds `Record An Update`, `Paste A Message` and `Upload Document`, and `More` holds `Copy Message` and `Close Case`. Beside `More`, `Open Simple View` opens the booking flow, and `Record Option Deposit` (shown to Sales Admin and Manager) opens `/bookings/:id/flow?option=new` with the empty Option card without writing anything until a slip or amount is saved. One summary card names who holds the case, the next step and its owner, marked `Your Step` when it is yours, with the illustrated booking journey beneath. Chips on it show readings to review and a buyer's doubts. When Mortar AI suggests a different step, it has its own box with `Use This Action`.
6. `Usual Papers` lists the six papers a bank loan usually needs (Payslip, EPF Statement, Bank Statement, IC Copy, Employment Letter, Tax Form) as `Needed`, `To Send` to a named bank, or `On File`, with a count such as `4 of 6`. Once every paper is in, the card folds: `Show` opens it. Once a bank has approved, the papers on file drop out. For Sales Admin and Loan Admin, `Ask For All Missing` opens one message to the buyer for every paper needed, in English or Bahasa Malaysia. Read it, then `Copy` it, or choose `Open WhatsApp` to open the chat with the same message typed. The link sends the unedited text, so an edited message shows `Copy Your Edited Message` instead. When the buyer's number cannot be used, the new tab says so in plain words. Mortar sends nothing and records nothing as sent.
7. Four views hold the record: `Overview` (bank applications, the latest message, Case Details), `Messages` (with Mortar AI readings to review), `History` (the evidence log by loan, legal and sales tracks) and `Tasks`.
8. In `Messages`, each reading carries `Confirm`, `Dispute` or `Dismiss`; low-confidence reads carry a `Needs Review` marker, `no_update` reads collapse to one line, and pending proposals are counted in `Readings To Review`. In `Paste A Message`, pick `Sender Role` and `Sender Name`, then `Add Message`; `Use Sample` beside the `Message` label fills in a synthetic banker message for this booking, which is sent only on `Add Message`; Mortar AI posts its reading as a proposal for a person to confirm, never as a confirmed fact, and `Confirm` records it on the case. The page then moves to the next step. A loan update is proposed only for the bank the message names, or the bank whose banker sent it. When Mortar cannot tell which bank, or that bank is no longer deciding, it proposes nothing, says why and offers `Record An Update`.
9. When the buyer has raised a concern that is not about their finances, `Compare Nearby Projects` on the next step (and on the unit card in `Sales Chart`) shows the booking beside three nearby projects and sums up the nearest in one sentence, even when it is the better offer. `Copy Message` copies a message to the buyer in English or Bahasa Malaysia. Mortar sends nothing. The projects are simulated, so the message is an example.

**Notes:** Manual booking entry lives on `Add Bookings` (`/import`) under `Demo Entry`. `DELETE /api/bookings/:id` refuses once a booking has moved past its initial `booked` event, and `POST /api/imports/:id/undo` removes an import batch only while none of its bookings has progressed (`server/db/index.ts`).

## Booking Flow

Who can open it: anyone who can open the booking, at `/bookings/:id/flow`, or with Open Simple View on the case page. Open Full Booking Page goes back.

1. The page opens with the booking's Hero Card. One card says the next thing to do with at most one main button, and the Papers, Banks and Mortar Did This cards sit beside it. A booking with no option record starts at Papers and moves through an eight-step progress line: Papers, Banks, Offer, Buyer Says Yes, eSPA Check, Buyer Ready, Signing, and Signed. When an option record exists (or when opened via `Record Option Deposit`), the progress line starts with Option before Papers (nine steps), the Hero Card adds `Deposit <amount> of <limit>` (or `Deposit Amount Needed`), and an `Option Deposit` panel sits in the side column. A closed booking shows no progress line.
2. In the Option step, Sales Admin or Manager can drop or choose the buyer's bank slip (PDF, JPG, PNG, or `.docx`, up to 15 MB) or choose `Enter Amount By Hand` to type the amount paid in ringgit. Mortar extracts plain text from the slip without AI to propose the amount, slip date, and reference (masking runs of six or more digits before storing) and checks the running total against 5% of the purchase price in whole sen. If an amount cannot be read, Mortar asks staff to `Enter Amount By Hand`; if the total exceeds 5%, Mortar warns that it is over the limit with no confirm button. While unconfirmed and within the 5% limit, Sales Admin and Manager see `Confirm Deposit Received` and confirm the exact amount shown, while other desks see `Waiting For Confirmation`. Sales Admin or Manager type the `Option Ends` date by hand (`Change Date`) once a slip or amount is saved; Mortar never computes it. The card notes that the deposit goes into the developer's Housing Development Account and Mortar never moves or holds money. Once confirmed, the flow moves to Papers while the `Option Deposit` panel stays in the side column with who confirmed and `Option Ends`.
3. Drop the buyer's papers on the page so Mortar reads and files them, while the card names what is missing and who to ask. Copy Message copies a plain list, and a cash buyer needs only the IC copy.
4. Submit opens a screen with the banks on the left and the email on the right, and Save Drafts saves them. Each bank offers Download Draft (an `.eml` file that opens as an unsent draft), Copy Email, and Download Papers; Mortar sends nothing, so you press Send in your mail app. Only papers Mortar has read as one of the six usual papers go in the draft and the download; a paper it could not read stays out.
5. Mark As Sent records one application per bank. Pressing it twice changes nothing.
6. An offer appears from a dropped letter of offer with bank, loan amount, rate, monthly payment, and accept-by date. Fields Mortar could not read say "Not found, type it in" and can be edited.
7. Says Yes records the loan approval, needs the bank and loan amount filled in, and accepts only one yes per booking. Better Rate records a call, while Says No asks a Manager to release the unit or keep trying.
8. Wants To Wait For All Offers sets a reminder 4 days before the first offer ends, moved back past weekends and fixed public holidays. Still Wait takes a date you pick.
9. The eSPA details show only after the yes, though a cash buyer sees them at once. HIMS makes, signs, and stamps the eSPA, and Mortar checks the details before it: Buyer details (name, phone, IC, address, postcode, city, state, country, citizenship, race), Buyer's Witness details (name, IC or passport, mobile, email), Sale details, and Unit details, plus the loan against the price. An unread loan amount gets no tick. The Buyer and Buyer's Witness details are a checklist with an `n Of m` count per group. When staff upload a copy of the buyer's IC, Mortar's script reads the address, postcode, city, state and country from it and ticks them (`Ticked By Mortar`, with the document name); race, citizenship and the witness details are typed by hand (`Hand Entry`, counted as ticked when typed). The eye button opens the value and the document behind it; witness IC and mobile show only the last 4 digits. Untick sends a detail back to the to-do list, with Undo for 24 hours; Check And Tick, Type It In, or Delete And Request A New Document (Sales Admin and Manager) finishes it, and the request gives a ready message to copy and send (Mortar never messages the buyer). Any unticked detail blocks Legal approval (`409`). Once complete, Legal chooses Approve eSPA Details or Send Back with a note, and Send Back returns it to Sales, who choose Resend To Legal.
10. After Legal approves, staff enter the details into HIMS and choose Keyed Into HIMS. Mortar records the Sent For Signing event (`spa_appointment_set`) and adds a Check Who Has Signed task due three working days later.
11. Next, Buyer Ready shows that the buyer must set up the iDsaya app and verify their identity (with Copy Message for the iDsaya reminder text); staff choose Has Set It Up once done.
12. In Signing, staff tick each of the three signers (buyer, buyer's witness, and developer) by hand as they sign in HIMS, and can untick a signer within 24 hours before any signed eSPA event is recorded. Any unsigned signer is nudged after three working days from the keyed date.
13. Once all three signers are ticked, drop the signed eSPA file, then a person chooses Confirm Signed eSPA to mark the booking Signed.

**Notes:** Movable public holidays (Hari Raya, Deepavali, Chinese New Year) are not counted yet. Mortar sends no email or WhatsApp. Race and citizenship are stored for eSPA details only, never sent to any AI and never logged. Bank slip text is read without AI and never stored or logged, and runs of six or more digits in a slip reference are masked before storing. Sales Admin and Manager can upload deposit slips, enter deposit details by hand and set or update `Option Ends`, and only they see the deposit; Legal Admin sees only the offer the buyer said yes to. Sales Admin, Loan Admin, and Manager can save eSPA details, mark Keyed Into HIMS, tick Buyer Ready, and tick or untick signers; Sales Admin and Manager confirm the Option Deposit; Legal Admin and Manager approve eSPA details and confirm the signed eSPA; only a Manager releases a unit.

## Mortar Needs

Who can open it: every persona (`/needs` in `frontend/src/App.tsx`), listed in the `Work` sidebar group directly after `Overview`. `Overview` (`/chase`) stays the home page for every persona. The per-booking needs page (`/bookings/:id/needs`) is open to anyone who can open that booking.

1. Open `Mortar Needs` (`/needs`) to see one row per item a booking needs from your role (`needsFrom` and `filterNeeds` in `packages/core/src/flow/needs.ts`). The header counts the answers and bookings waiting on you.
2. Answer yes prompts (such as `Confirm Deposit Received`, `Keyed Into HIMS`, `Has Set It Up`, or `Confirm Signed eSPA` when a signed eSPA reading is waiting) and the `Option Deposit` amount in ringgit directly in the row.
3. Missing eSPA details (`Add Details`) and missing papers or files (`Add Papers`) link to the booking needs page (`/bookings/:id/needs`), with a booking's missing Buyer and Witness eSPA details grouped into one entry. Items that need a full step screen (such as submitting to banks, recording a buyer decision, reviewing eSPA details, or ticking signers) link to `/bookings/:id/flow` (`Open Booking`).
4. Bookings you can open that need nothing from your role are counted below the list (`N bookings need nothing from you`) instead of taking up rows. When nothing needs your role, the page shows `Mortar Needs Nothing From You`.
5. On `/bookings/:id/needs`, the heading reads `Mortar needs N things` (or `Mortar needs 1 yes` for a single yes prompt), with at most one coral main button on the first need group and every input (yes buttons, deposit amount, file upload, or missing eSPA fields) answered on the page through the same endpoints as the flow page.
6. Select `Do It By Hand` on `/bookings/:id/needs` to open `/bookings/:id/flow`. When a booking needs nothing from your role right now, the card reads `Nothing Needed.` alongside what Mortar is waiting for.
7. Below the card, a folded line (`Mortar Did N Things`) shows the total count of confirmed events and flow records Mortar recorded (`FlowView.didCount`) and expands to show the three most recent items.

**Notes:** `Mortar Needs` adds no second rule engine and no new write path; it reads the same flow card and role actions as `/bookings/:id/flow`, and Mortar sends no email or WhatsApp.

## Upload A Document

Who can open it: every persona (`/documents/upload` in `frontend/src/App.tsx`).

1. Open `Upload Document`. The page states that Mortar reads the file and, when the match is clear, updates the booking for you (a loan approval and a signed eSPA always wait for your check); matching only searches bookings you can open.
2. Drop a file onto `Drop A File Here, Or Pick One` or pick one with the file control. Accepted types are PDF, JPG, PNG or Word (`.docx`), up to 15 MB; anything else is refused in the browser with `Upload a JPG, PNG, PDF or Word file` and nothing is sent. `Use Sample` sends two bundled synthetic scans, a payslip and a letter of offer, through the same upload, and each result row carries an eye button that opens that file in a new tab.
3. If a paper arrives before the step it depends on (a bank's offer before its loan application, a loan agreement before the SPA), Mortar keeps it on the booking and says `Saved for up to 90 days, or 72 hours after the booking closes. Mortar will bring up <file> for your check once <step> is recorded.` When the step is recorded, the paper shows under `Needs Your Check` in the booking's Key Events as a row with the file name, what it would record, `Confirm` and `Dismiss`. It never changes the booking until a person confirms, and a kept paper counts in the readings to review on the header and the Next Step card. `Dismiss` unlinks the file again and restarts its 72-hour purge clock.
4. Read the result card: `Updated Automatically` (clear match, applied with `Undo` available for 24 hours), `Needs Your Check` (matched but uncertain, with `Confirm`, `Pick Another Booking` or `Dismiss`), or `Could Not Match` (with `Choose Another File`, `Attach To A Booking` and `Remove File`).
5. Select `Open Booking` to see the updated case. `Dismiss` on `Needs Your Check` unlinks the file and restarts its 72-hour purge clock; `Remove File` on `Could Not Match` deletes the file bytes at once and leaves a metadata stub.

**Notes:** Files that can never be read (type, size) are refused before upload in plain words. AI-assisted reads only ever stage proposals for a person to confirm (`ai: true` caps at proposal in `packages/core/src/documents/decide.ts`).

## Sales Chart

Who can open it: every persona (`/sales-chart` in `frontend/src/App.tsx`).

1. Open `Sales Chart`. Four figures summarize the project, then the legend, the chart, and a readout of the unit under the pointer.
2. Switch `Building` and `Grid` views. `Building` needs WebGL; when the browser cannot draw 3D the page says so and the grid shows the same units.
3. Filter by `Booking Owner`, case filter (`Needs Action`, `Loan Approved, Not Sent For Signing`, `Release Review`) and unit state (`frontend/src/components/sales-chart/salesChart.ts`).
4. Select a unit to raise its island with its overview; `Open Case` brings up the same case panel Today and Bookings use.

**Notes:** The grid and the building read the same unit answers, so the counts match. The scene renders on demand.

## Legal

Who can open it: Legal Admin and Manager (`/legal` in `frontend/src/App.tsx`). Legal Admin reaches it from the sidebar.

1. Read the figures: `Awaiting eSPA` (approved loan, no signed eSPA), `Past The Threshold` (bookings that tripped a legal stall rule), `Longest Wait` (days since approval on the oldest case) and `Value Held` (full prices, not a loss).
2. Work the two queue tables (`Not Sent For Signing`, sorted longest wait first, and `Sent For Signing, Not Signed`, sorted overdue signings first then longest wait) to see how long each case has sat, which panel firm holds it and what it is holding up.
3. Read `Panel Load` for how the waiting cases split across panel firms (`frontend/src/components/legal/FirmLoadCard.tsx`).

**Notes:** This desk exists because the stretch between `lo_issued` and a signed eSPA had no clock on it; the forecast's 30-day horizon hides the longest-sitting cases.

## Forecast

Who can open it: every persona (`/forecast` in `frontend/src/App.tsx`).

1. As a Sales, Loan or Legal Admin, pick a report in the rail on the left: `Signing Outlook`, `Approved, Awaiting SPA`, `Where Bookings Are Waiting`, `Conversion And Turnaround` or `Lost Bookings`. Each shows its headline figure (`frontend/src/pages/ForecastPage.tsx`). As the Manager, the page opens on the 30-day SPA rate, booked against expected value and What To Change; the five reports sit behind Detailed Reports.
2. Read the chosen report beside it: four figures, its charts and its bookings table. Tabs above the table switch the list, and the controls at its bottom right page through it.
3. Open `How This Is Counted` for the method, the caveats and, on Signing Outlook, the `Expected` versus `Happened` accuracy check. When history is too thin, Signing Outlook says the booking-day-30 estimate is unavailable; the other reports stay available. `Ask Mortar AI` asks about the chosen report.
4. Reach (whose history counts) follows the persona: Manager sees all, Sales Admin keeps their own, Loan and Legal hold a booking only while it is theirs to move (`frontend/src/pages/ForecastPage.tsx`).

**Notes:** Every figure is computed from recorded bookings through `forecastInsights()` in `packages/core`; unconfirmed events, post-cutoff history and placeholder assumptions never feed it.

## What Works

Who can open it: every persona (`/what-works` in `frontend/src/App.tsx`).

1. Choose `Sample 1` or `Sample 2`. Each is 3,000 simulated bookings where the buyer said another project is cheaper. Mortar studies the past ones, tries the best step on new ones, then keeps or drops it, in about 3 seconds.
2. Read the result: `Kept` or `Dropped`, and how many buyers signed when staff were asked to take the step against when they carried on as usual.
3. Open `How Mortar Learned This` for what changed, why, how it was checked, what else was tried and what was hidden in the sample. It opens over the page and, on a desktop screen, shows every part for both samples without scrolling.
4. After `Kept`, follow a buyer's name to a booking the step now leads. The list holds only bookings you may open. The card says “Demo only”, and `Undo` clears the result.
5. `Run Again` tests the same sample on newly made bookings, so the figures change.

**Notes:** While a comparison is `Kept`, the bookings it helps lead with `Compare Nearby Projects` on every screen, in place of `Call The Buyer`, and the case marks it `Learned By Mortar`. A drop or `Undo` puts `Call The Buyer` back. Ask Mortar AI, Slack and connected agents still say Call The Buyer. The result stays in this browser and changes the suggested next step only. It never changes a booking. See [ADR 0043](/docs/decisions/0043-what-works-fair-test.md).

## Team

Who can open it: Manager only (`/team` in `frontend/src/App.tsx`; `/manager` redirects here).

1. Read the four figures: `Open Bookings`, `Overdue Cases`, `Stalled Booking Value` (full prices, never a loss) and `Estimated SPAs By Booking Day` with its horizon. Each figure links into the view behind its number.
2. Read the desks table: one row per staff profile, most overdue first, counting the open bookings whose next move sits with that person (`currentCaseAssignee` in `packages/core/src/profiles.ts`).
3. Columns are `Stalled`, `Overdue`, `Longest Wait`, `Stalled Booking Value` and `Open Tasks`; money beside a name is the full price of the stalled cases that person follows up.
4. Select a row to open Bookings narrowed to that person's bookings (`?waitingOn=<profile id`); the stalled-value figure narrows to `?stalled=1`.

**Notes:** The follow-up owner owns the chase, not the delay; the stalled-value definition sits one hover away wherever the two meet (`STALLED_VALUE_DEFINITION` in `frontend/src/components/chase/TodayRail.tsx`).

## Settings

A Manager can [set up email intake](/docs/operations/connections-runbook.md#set-up-email-intake) under Connections. Ask known senders to copy the inbound address and put one booking ID in the subject. On a visible case, a reading from an email shows under `Needs Your Check` in Key Events within about ten seconds; the message itself is in Case History (`See All Messages And Updates`), marked **Email**. Review the suggested update before confirming it. If the reading fails, use the message's Ask Mortar AI button in Case History to retry.

Under Manage Email Intake, choose **Refresh List** to see held and skipped emails. A Manager has 30 minutes to verify an unknown sender on a matched booking. Check the suggested name and role (banker by default). Choose **Add Sender And Record** to save the sender and send the message to the case and Jev. Choose **Discard** to remove the entry and body immediately.

After 30 minutes, only metadata remains. Emails over 1 MB or without a booking match also keep only metadata. Paste the message into the correct case if needed. Metadata expires after seven days. Delete Demo Data leaves known senders in place. A database reset clears senders and intake history.

Who can open it: every persona (`/settings`). Only a Manager profile can save or run demo data actions; the buttons are disabled for other personas (`frontend/src/components/settings/DemoDataCard.tsx`).

1. In the `Demo Data` card, `Add Demo Data` loads the canonical synthetic dataset (148 bookings plus applications, events, messages, playbooks and precomputed answers) and `Delete Demo Data` removes it after the `Delete Demo Data?` confirmation. The card states `Only A Manager Can Add Or Delete Shared Demo Data`.
2. In `Project Settings`, set the project name, blocks, unit range, numbering (`plain` or `skip-four`, where floors or units containing `4` become `3A`, `13A`, `23A` or `03A`), layouts and the default law firm, then save (`Project Settings Saved`). Only a Manager save persists (`PUT /api/settings` in `server/src/app.ts`).
3. In `Layouts`, upload or replace a DXF floor plan per layout (`Upload DXF` or `Replace`); in the renovation card, name each package, set its price in RM and furniture set, or remove it.
4. In `System Status`, read whether each engine is `Configured` or `Missing`: `Mortar AI Readings` (Jev) and `Ask Mortar AI` (the chat model, with its provider and model named under it) (`frontend/src/components/settings/HealthCard.tsx`).
5. In `Connections`, a Manager can [set up the Slack Assistant](/docs/operations/connections-runbook.md#set-up-the-slack-assistant). Paste the Signing Secret and Bot Token, then choose `Save`. Anyone in the workspace can mention `@Mortar`, send a direct message or use `/mortar`. Mortar reads every booking, hides IC and phone numbers and changes nothing.
6. In `AI Agent (MCP)`, a Manager chooses `Turn On` beside `Sign In From Your AI App` (`Turn Off` asks to confirm and stops every app). Any staff profile then copies the line for its app, or `Copy Setup Prompt`, and [connects it](/docs/operations/connections-runbook.md#connect-an-ai-app). The app reads Mortar with that profile's access and changes nothing.
7. The app opens `Connect An AI App` in the browser (after sign-in, if needed). Check the app name (marked unverified), your profile and the return address, then choose `Allow` or `Deny`.
8. Under `Connected Apps`, choose `Revoke` and confirm to stop an app. Staff see their own apps and the Manager sees all. `Use A Connection Key Instead` holds the shared key for apps that cannot sign in.

**Notes:** Visitor-created bookings and their records survive Delete Demo Data; any visitor work attached directly to a demo booking is deleted with it so the next Add restores the canonical fixtures (`server/db/reset.ts`). Any server holding real data must set `MORTAR_DEMO_RESET=off` (or `false`, `0`, `no`), which turns both demo endpoints to `403` (`server/src/util.ts`).

## Ask Mortar AI

Who can open it: every signed-in persona, from the top bar on any page.

1. Select `Ask Mortar AI` in the top bar (or press its shortcut). The panel opens with the current case as context when opened from a case page.
2. Type into `Ask about your bookings` and send. Suggested questions offer starting points; the conversation is grounded in the signed-in profile's scoped snapshot, so it answers only from bookings that profile can open.
3. Ask to add or complete a task, or to confirm or dismiss a pending update. Review up to three cards per question. Select `Approve` on each change you want or `Cancel` to discard it.
4. Only you can approve your cards. They expire after 10 minutes or when you ask another question in the same chat. After approval, follow the booking link beside `Done`. If the case changed, read the refusal and check the booking before asking again.
5. When no chat model is configured, the endpoint answers `503` `{ fallback: true }`; when the engine fails, `POST /api/assistant` returns `503` `{ error }` and `POST /api/assistant/stream` emits an SSE `error` event. In all of those cases, the panel falls back to scripted `askBrain` answers over the same snapshot (`frontend/src/components/brain/AskPanel.tsx`).

**Notes:** On Gemini's free tier, use it with simulated demo data only; real buyer data needs a paid tier or Vertex AI under a data processing agreement (`.env.example`).
